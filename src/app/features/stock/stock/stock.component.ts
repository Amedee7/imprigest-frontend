import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil, debounceTime, distinctUntilChanged, finalize } from 'rxjs';
import {environment} from '../../../../environments/environment';

type Niveau = 'ok' | 'alerte' | 'critique';

interface ProduitStock {
  id: number;
  designation: string;
  categorie: string;
  categorie_label: string;
  reference: string | null;
  unite: string;
  quantite: number;
  seuil_alerte: number;
  seuil_critique: number;
  niveau: Niveau;
  prix_unitaire: number;
  valeur_stock: number;
  actif: boolean;
  notes: string | null;
  mouvements?: any[];
}

interface StockMeta {
  current_page: number; last_page: number; total: number;
  nb_critique: number; nb_alerte: number; valeur_totale: number;
}

@Component({
  selector: 'app-stock',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './stock.component.html',
  styleUrl: './stock.component.scss',
})
export class StockComponent implements OnInit, OnDestroy {
  private readonly http    = inject(HttpClient);
  private readonly fb      = inject(FormBuilder);
  private readonly api     = `${environment.apiUrl}/stock`;
  private readonly destroy$ = new Subject<void>();

  produits       = signal<ProduitStock[]>([]);
  meta           = signal<StockMeta | null>(null);
  loading        = signal(false);
  niveauFilter   = signal('');
  mouvementModal = signal(false);
  produitModal   = signal(false);
  mouvementType  = signal<'entree' | 'sortie'>('entree');
  selectedProduit= signal<ProduitStock | null>(null);
  editingProduit = signal<ProduitStock | null>(null);
  savingMvt      = signal(false);
  savingProd     = signal(false);
  mouvementError = signal('');

  searchCtrl    = new FormControl('');
  categorieCtrl = new FormControl('');

  mouvementForm = this.fb.group({
    produit_id:    [''],
    quantite:      [null as number | null, [Validators.required, Validators.min(0.01)]],
    prix_unitaire: [null as number | null],
    motif:         ['', Validators.required],
  });

  produitForm = this.fb.group({
    designation:    ['', Validators.required],
    categorie:      ['', Validators.required],
    unite:          ['', Validators.required],
    reference:      [''],
    quantite:       [0, Validators.min(0)],
    prix_unitaire:  [0, Validators.min(0)],
    seuil_alerte:   [0, Validators.min(0)],
    seuil_critique: [0, Validators.min(0)],
    notes:          [''],
  });

  ngOnInit(): void {
    this.searchCtrl.valueChanges.pipe(debounceTime(350), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(() => this.load());
    this.categorieCtrl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => this.load());
    this.load();
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  load(): void {
    this.loading.set(true);
    let params: any = {};
    if (this.searchCtrl.value)    params['search']    = this.searchCtrl.value;
    if (this.categorieCtrl.value) params['categorie'] = this.categorieCtrl.value;
    if (this.niveauFilter())      params['niveau']    = this.niveauFilter();

    this.http.get<any>(this.api, { params }).pipe(
      finalize(() => this.loading.set(false)),
      takeUntil(this.destroy$),
    ).subscribe({
      next: res => { this.produits.set(res.data); this.meta.set(res.meta); },
      error: () => {},
    });
  }

  niveauLabel(n: Niveau): string {
    return { ok: 'OK', alerte: 'Alerte', critique: 'Critique' }[n];
  }

  openMouvement(type: 'entree' | 'sortie', produit?: ProduitStock): void {
    this.mouvementType.set(type);
    this.selectedProduit.set(produit ?? null);
    this.mouvementError.set('');
    this.mouvementForm.reset({ produit_id: produit ? String(produit.id) : '' });
    this.mouvementModal.set(true);
  }

  closeMouvement(): void { this.mouvementModal.set(false); }

  saveMouvement(): void {
    const f = this.mouvementForm.value;
    const produitId = this.selectedProduit()?.id ?? f.produit_id;
    if (!produitId) return;

    this.savingMvt.set(true);
    this.mouvementError.set('');

    const url = `${this.api}/${produitId}/${this.mouvementType()}`;
    this.http.post<any>(url, { quantite: f.quantite, motif: f.motif, prix_unitaire: f.prix_unitaire }).pipe(
      finalize(() => this.savingMvt.set(false)),
    ).subscribe({
      next: () => { this.closeMouvement(); this.load(); },
      error: err => this.mouvementError.set(err.error?.message ?? 'Erreur lors de l\'enregistrement.'),
    });
  }

  openForm(produit?: ProduitStock): void {
    this.editingProduit.set(produit ?? null);
    this.produitForm.reset(produit ?? {});
    this.produitModal.set(true);
  }

  closeForm(): void { this.produitModal.set(false); }

  saveProduit(): void {
    if (this.produitForm.invalid) return;
    this.savingProd.set(true);

    const editing = this.editingProduit();
    const req$ = editing
      ? this.http.put<any>(`${this.api}/${editing.id}`, this.produitForm.value)
      : this.http.post<any>(this.api, this.produitForm.value);

    req$.pipe(finalize(() => this.savingProd.set(false))).subscribe({
      next: () => { this.closeForm(); this.load(); },
      error: () => {},
    });
  }
}

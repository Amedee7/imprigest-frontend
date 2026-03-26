import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ReactiveFormsModule, FormControl, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil, debounceTime, distinctUntilChanged, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

interface Facture {
  id: number; numero: string; type: string; statut: string; statut_label: string;
  est_payee: boolean; est_en_retard: boolean;
  client: { id: number; nom_complet: string; telephone: string } | null;
  commande_id: number | null; commande_numero: string | null;
  montant_ht: number; montant_remise: number; montant_ttc: number;
  montant_paye: number; solde: number;
  date_emission: string; date_echeance: string | null; created_at: string;
  paiements?: PaiementFacture[];
}

interface PaiementFacture {
  id: number; montant: number; mode_paiement: string; reference: string | null;
  user: string | null; paye_le: string;
}

interface FactureMeta {
  current_page: number; last_page: number; total: number;
  total_impaye: number; nb_en_retard: number;
}

@Component({
  selector: 'app-factures',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule, DatePipe],
  templateUrl: './factures.component.html',
  styleUrl: './factures.component.scss',
})
export class FacturesComponent implements OnInit, OnDestroy {
  private readonly http     = inject(HttpClient);
  private readonly fb       = inject(FormBuilder);
  private readonly api      = `${environment.apiUrl}/factures`;
  private readonly destroy$ = new Subject<void>();

  factures        = signal<Facture[]>([]);
  meta            = signal<FactureMeta | null>(null);
  loading         = signal(false);
  page            = signal(1);
  detailFacture   = signal<Facture | null>(null);
  paiementFacture = signal<Facture | null>(null);
  savingPay       = signal(false);
  payError        = signal('');

  searchCtrl = new FormControl('');
  statutCtrl = new FormControl('');
  retardCtrl = new FormControl(false);

  payForm = this.fb.group({
    montant:       [null as number | null, [Validators.required, Validators.min(1)]],
    mode_paiement: ['especes', Validators.required],
    reference:     [''],
  });

  ngOnInit(): void {
    this.searchCtrl.valueChanges.pipe(debounceTime(350), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(() => { this.page.set(1); this.load(); });
    this.statutCtrl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => { this.page.set(1); this.load(); });
    this.retardCtrl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => { this.page.set(1); this.load(); });
    this.load();
  }

  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  load(): void {
    this.loading.set(true);
    const params: any = { page: this.page(), per_page: 20 };
    if (this.searchCtrl.value) params['search']    = this.searchCtrl.value;
    if (this.statutCtrl.value) params['statut']    = this.statutCtrl.value;
    if (this.retardCtrl.value) params['en_retard'] = true;

    this.http.get<any>(this.api, { params }).pipe(
      finalize(() => this.loading.set(false)),
      takeUntil(this.destroy$),
    ).subscribe({
      next: res => { this.factures.set(res.data); this.meta.set(res.meta); },
    });
  }

  goPage(p: number): void { this.page.set(p); this.load(); }

  openDetail(f: Facture): void {
    this.http.get<any>(`${this.api}/${f.id}`).subscribe({
      next: res => this.detailFacture.set(res.facture),
    });
  }

  openPaiement(f: Facture): void {
    this.paiementFacture.set(f);
    this.payError.set('');
    this.payForm.reset({ mode_paiement: 'especes' });
  }

  savePaiement(): void {
    const f = this.paiementFacture();
    if (!f || this.payForm.invalid) return;
    this.savingPay.set(true);
    this.payError.set('');

    this.http.post<any>(`${this.api}/${f.id}/paiement`, this.payForm.value).pipe(
      finalize(() => this.savingPay.set(false)),
    ).subscribe({
      next: res => {
        this.paiementFacture.set(null);
        this.factures.update(list => list.map(x => x.id === res.facture.id ? res.facture : x));
        this.meta.update(m => m ? { ...m, total_impaye: Math.max(0, m.total_impaye - Number(this.payForm.value.montant)) } : m);
      },
      error: err => this.payError.set(err.error?.message ?? 'Erreur.'),
    });
  }
}

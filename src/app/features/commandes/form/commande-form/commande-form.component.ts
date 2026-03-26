import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  Validators,
  ReactiveFormsModule,
  FormControl,
  FormsModule,
} from '@angular/forms';
import {
  Subject,
  takeUntil,
  debounceTime,
  distinctUntilChanged,
  switchMap,
  of,
  finalize,
} from 'rxjs';


import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import {
  CalculPrixResult,
  CommandeLigne,
  CommandeLignePayload,
  FORMAT_LABELS,
  ServiceImpression,
} from '../../../../core/models/commande.model';
import { CommandeService } from '../../../../core/services/commande.service';
import { ClientService } from '../../../../core/services/client.service';
import { ClientSearchResult } from '../../../../core/models/client.model';

// ── Interface UI : une ligne avec son état d'affichage ─────────────────────────
interface LigneUI extends CommandeLigne {
  _categorie: string;
  _servicesFiltres: ServiceImpression[];
  _calcul: CalculPrixResult | null;
  _calcLoading: boolean;
}

@Component({
  selector: 'app-commande-form',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule, FormsModule, ToastModule],
  providers: [MessageService],
  templateUrl: './commande-form.component.html',
  styleUrls: ['./commande-form.component.scss'],
})
export class CommandeFormComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly commandeService = inject(CommandeService);
  private readonly clientService = inject(ClientService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy$ = new Subject<void>();

  // ── Formulaire global ──────────────────────────────────────────────────────
  form!: FormGroup;
  avanceCtrl = new FormControl<number>(0);
  brouillonCtrl = new FormControl(false);
  clientSearchCtrl = new FormControl('');

  // ── Signals ────────────────────────────────────────────────────────────────
  selectedClient = signal<ClientSearchResult | null>(null);
  clientSuggestions = signal<ClientSearchResult[]>([]);
  services = signal<ServiceImpression[]>([]);
  calculResult = signal<CalculPrixResult | null>(null);
  saving = signal(false);
  errorMessage = signal('');
  selectedFile = signal<File | null>(null);

  // ── Lignes ─────────────────────────────────────────────────────────────────
  lignes = signal<LigneUI[]>([this._nouvelleLigne()]);
  ligneActive = signal(0);

  // ── Constantes ─────────────────────────────────────────────────────────────
  readonly categories = [
    { value: 'impression', label: 'Impression', icon: '🖨' },
    { value: 'photocopie', label: 'Photocopie', icon: '📄' },
    { value: 'saisie', label: 'Saisie', icon: '⌨' },
    { value: 'calligraphie', label: 'Calligraphie', icon: '✍' },
    { value: 'recus_carnets', label: 'Reçus', icon: '📒' },
    { value: 'reliure', label: 'Reliure', icon: '📚' },
    { value: 'plastification', label: 'Plastif.', icon: '🗂' },
    { value: 'autre', label: 'Autre', icon: '➕' },
  ];

  readonly formats = Object.entries(FORMAT_LABELS).map(([v, l]) => ({ value: v, label: l }));
  readonly priorites = [
    { value: 'normale', label: 'Normale', supplement: 0 },
    { value: 'urgente', label: 'Urgente', supplement: 20 },
    { value: 'express', label: 'Express', supplement: 50 },
  ];

  // ── Totaux globaux ─────────────────────────────────────────────────────────
  get totalHt(): number {
    return this.lignes().reduce((s, l) => {
      if (l._calcul) return s + l._calcul.calcul.montant_ht;
      if (l.prix_unitaire_libre) return s + l.prix_unitaire_libre * l.quantite;
      return s;
    }, 0);
  }

  // ── Init ───────────────────────────────────────────────────────────────────
  ngOnInit(): void {
    this.form = this.fb.group({
      client_id: [null, Validators.required],
      priorite: ['normale', Validators.required],
      date_livraison_souhaitee: [''],
      notes_internes: [''],
      nb_pages: [1],
    });

    // Pré-sélection client via ?client_id=
    const clientId = this.route.snapshot.queryParamMap.get('client_id');
    if (clientId) {
      this.clientService
        .getById(Number(clientId))
        .pipe(takeUntil(this.destroy$))
        .subscribe(({ client }) => {
          this.selectedClient.set({
            id: client.id,
            nom_complet: client.nom_complet,
            initiales: client.initiales,
            type: client.type,
            telephone: client.telephone!,
            remise: client.remise,
          });
          this.form.patchValue({ client_id: client.id });
        });
    }

    // Chargement des services
    this.commandeService
      .getServices()
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ services }) => this.services.set(services));

    // Autocomplete client
    this.clientSearchCtrl.valueChanges
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => (q && q.length >= 2 ? this.clientService.search(q) : of({ clients: [] }))),
        takeUntil(this.destroy$),
      )
      .subscribe(({ clients }) => this.clientSuggestions.set(clients));

    // Recalcul global quand priorité change
    this.form
      .get('priorite')
      ?.valueChanges.pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        // Recalculer toutes les lignes avec service configuré
        this.lignes().forEach((l, i) => {
          if (l.service_id) this._calculerPrixLigne(i);
          else if (l.prix_unitaire_libre) this._recalculerLibre(i);
        });
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Helpers lignes ─────────────────────────────────────────────────────────

  private _nouvelleLigne(): LigneUI {
    return {
      service_id: null,
      format: 'A4',
      couleur: 'nb',
      recto_verso: 'recto',
      quantite: 1,
      instructions: null,
      libelle_libre: null,
      prix_unitaire_libre: null,
      _categorie: '',
      _servicesFiltres: [],
      _calcul: null,
      _calcLoading: false,
    };
  }

  private _patchLigne(i: number, patch: Partial<LigneUI>): void {
    this.lignes.update((arr) => {
      const next = [...arr];
      next[i] = { ...next[i], ...patch };
      return next;
    });
  }

  ajouterLigne(): void {
    this.lignes.update((arr) => [...arr, this._nouvelleLigne()]);
    this.ligneActive.set(this.lignes().length - 1);
  }

  supprimerLigne(i: number): void {
    if (this.lignes().length <= 1) return;
    this.lignes.update((arr) => arr.filter((_, idx) => idx !== i));
    this.ligneActive.set(Math.max(0, Math.min(this.ligneActive(), this.lignes().length - 1)));
    this._recalculerTotal();
  }

  setLigneActive(i: number): void {
    this.ligneActive.set(i);
  }

  // ── Catégorie ──────────────────────────────────────────────────────────────

  setCategorie(i: number, cat: string): void {
    const filtres = this.services().filter((s) => s.categorie === cat);
    this._patchLigne(i, {
      _categorie: cat,
      _servicesFiltres: filtres,
      service_id: null,
      libelle_libre: null,
      prix_unitaire_libre: null,
      _calcul: null,
    });
    this._recalculerTotal();
  }

  showFormatOptions(i: number): boolean {
    const cat = this.lignes()[i]?._categorie ?? '';
    return cat === 'impression' || cat === 'photocopie';
  }

  showNbPages(i: number): boolean {
    const cat = this.lignes()[i]?._categorie ?? '';
    return cat === 'saisie' || cat === 'calligraphie';
  }

  // ── Service normal ─────────────────────────────────────────────────────────

  selectService(i: number, s: ServiceImpression): void {
    this._patchLigne(i, {
      service_id: s.id,
      libelle_libre: null,
      prix_unitaire_libre: null,
      _calcul: null,
    });
    this._calculerPrixLigne(i);
  }

  private _calculerPrixLigne(i: number): void {
    const l = this.lignes()[i];
    if (!l.service_id || !this.selectedClient()?.id || !l.quantite) return;

    this._patchLigne(i, { _calcLoading: true });
    this.commandeService
      .calculerPrix(
        l.service_id!,
        this.selectedClient()!.id,
        l.quantite,
        this.form.value.priorite ?? 'normale',
      )
      .pipe(
        finalize(() => this._patchLigne(i, { _calcLoading: false })),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this._patchLigne(i, { _calcul: res });
          this._recalculerTotal();
        },
      });
  }

  // ── Service libre ──────────────────────────────────────────────────────────

  private _recalculerLibre(i: number): void {
    const l = this.lignes()[i];
    if (!l.prix_unitaire_libre || !l.libelle_libre?.trim()) return;

    const remise = this.selectedClient()?.remise ?? 0;
    const priorite = this.form.value.priorite ?? 'normale';
    const suppPct = ({ normale: 0, urgente: 20, express: 50 } as any)[priorite] ?? 0;
    const ht = l.prix_unitaire_libre * l.quantite;
    const remiseM = Math.round((ht * remise) / 100);
    const apres = ht - remiseM;
    const supp = Math.round((apres * suppPct) / 100);

    this._patchLigne(i, {
      _calcul: {
        calcul: {
          prix_unitaire: l.prix_unitaire_libre,
          supplement_priorite: suppPct,
          montant_ht: ht,
          montant_remise: remiseM,
          montant_total: apres + supp,
        },
        remise,
        service: { unite: 'unité', nom: l.libelle_libre! },
      },
    });
    this._recalculerTotal();
  }

  // appelé depuis le template ([(ngModel)] + blur)
  onLibreChange(i: number): void {
    this._recalculerLibre(i);
  }
  onQuantiteChange(i: number): void {
    const l = this.lignes()[i];
    if (l.service_id) this._calculerPrixLigne(i);
    else if (l.prix_unitaire_libre) this._recalculerLibre(i);
  }

  // ── Total global ───────────────────────────────────────────────────────────

  private _recalculerTotal(): void {
    const ht = this.totalHt;
    const remise = this.selectedClient()?.remise ?? 0;
    const priorite = this.form.value.priorite ?? 'normale';
    const suppPct = ({ normale: 0, urgente: 20, express: 50 } as any)[priorite] ?? 0;

    const remiseM = Math.round((ht * remise) / 100);
    const apres = ht - remiseM;
    const supp = Math.round((apres * suppPct) / 100);

    this.calculResult.set({
      calcul: {
        prix_unitaire: 0,
        supplement_priorite: suppPct,
        montant_ht: ht,
        montant_remise: remiseM,
        montant_total: apres + supp,
      },
      remise,
      service: { unite: 'lignes', nom: `${this.lignes().length} prestation(s)` },
    });
  }

  // ── Client ─────────────────────────────────────────────────────────────────

  selectClient(c: ClientSearchResult): void {
    this.selectedClient.set(c);
    this.clientSuggestions.set([]);
    this.clientSearchCtrl.setValue('', { emitEvent: false });
    this.form.patchValue({ client_id: c.id });
    // Recalculer toutes les lignes avec le nouveau client
    this.lignes().forEach((l, i) => {
      if (l.service_id) this._calculerPrixLigne(i);
      else if (l.prix_unitaire_libre) this._recalculerLibre(i);
    });
  }

  clearClient(): void {
    this.selectedClient.set(null);
    this.form.patchValue({ client_id: null });
    this.calculResult.set(null);
  }

  // ── Fichier ────────────────────────────────────────────────────────────────

  onFileChange(e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.selectedFile.set(f);
  }
  clearFile(): void {
    this.selectedFile.set(null);
  }

  // ── Validation ─────────────────────────────────────────────────────────────

  canSubmit(): boolean {
    if (!this.selectedClient()) return false;
    const hasValidLigne = this.lignes().some(
      (l) =>
        l.service_id != null ||
        (l.prix_unitaire_libre != null && l.prix_unitaire_libre > 0 && !!l.libelle_libre?.trim()),
    );
    return hasValidLigne && (this.calculResult()?.calcul.montant_total ?? 0) > 0;
  }

  ligneLabel(l: LigneUI): string {
    if (l._calcul) return l._calcul.service.nom;
    if (l.libelle_libre) return l.libelle_libre;
    if (l._categorie) return l._categorie;
    return 'Nouvelle prestation';
  }

  ligneTotal(l: LigneUI): number {
    if (l._calcul) return l._calcul.calcul.montant_ht;
    if (l.prix_unitaire_libre) return l.prix_unitaire_libre * l.quantite;
    return 0;
  }

  // ── Soumission ─────────────────────────────────────────────────────────────

  submit(): void {
    if (!this.canSubmit()) {
      this.errorMessage.set('Veuillez sélectionner un client et au moins une prestation valide.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set('');

    const montantTotal = this.calculResult()!.calcul.montant_total;
    const avance = Math.min(Number(this.avanceCtrl.value ?? 0), montantTotal);

    // Construire lignes[] propres
    const lignesPayload: CommandeLignePayload[] = this.lignes()
      .filter((l) => l.service_id != null || (l.prix_unitaire_libre && l.libelle_libre?.trim()))
      .map((l) => {
        const p: CommandeLignePayload = { quantite: l.quantite };
        if (l.service_id) {
          p.service_id = l.service_id;
          p.format = l.format ?? 'A4';
          p.couleur = l.couleur ?? 'nb';
          p.recto_verso = l.recto_verso ?? 'recto';
          if (l.format_custom) p.format_custom = l.format_custom;
        } else {
          p.prix_unitaire_libre = l.prix_unitaire_libre!;
          p.libelle_libre = l.libelle_libre!.trim();
        }
        if (l.instructions) p.instructions = l.instructions;
        return p;
      });

    // Fix: Properly type the statut as the union type
    const statut: 'brouillon' | 'en_attente' = this.brouillonCtrl.value
      ? 'brouillon'
      : 'en_attente';

    const payload = {
      client_id: this.form.value.client_id,
      priorite: this.form.value.priorite,
      date_livraison_souhaitee: this.form.value.date_livraison_souhaitee || undefined,
      notes_internes: this.form.value.notes_internes || undefined,
      nb_pages: this.form.value.nb_pages,
      avance,
      statut, // Now properly typed
      lignes: lignesPayload,
    };

    this.commandeService
      .create(payload)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: ({ commande }) => {
          if (this.selectedFile()) {
            this.commandeService
              .uploadFichier(commande.id, this.selectedFile()!)
              .pipe(takeUntil(this.destroy$))
              .subscribe();
          }
          this.router.navigate(['/commandes', commande.id]);
        },
        error: (err) => {
          const errors = err.error?.errors;
          if (errors) {
            const msgs = Object.values(errors).flat().join(' ');
            this.errorMessage.set(msgs);
          } else {
            this.errorMessage.set(err.error?.message ?? 'Une erreur est survenue.');
          }
        },
      });
  }

}

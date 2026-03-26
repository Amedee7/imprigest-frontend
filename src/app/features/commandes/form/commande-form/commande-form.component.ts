import {
  Component, OnInit, OnDestroy, inject, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import {
  FormBuilder, FormGroup, Validators,
  ReactiveFormsModule, FormControl, FormsModule
} from '@angular/forms';
import {
  Subject, takeUntil, debounceTime,
  distinctUntilChanged, switchMap, of, finalize
} from 'rxjs';
import { CommandeService } from '../../../../core/services/commande.service';
import { ClientService } from '../../../../core/services/client.service';
import { ClientSearchResult } from '../../../../core/models/client.model';
import {
  CalculPrixResult,
  CommandeLigne,
  FORMAT_LABELS,
  ServiceImpression
} from '../../../../core/models/commande.model';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { Dialog } from 'primeng/dialog';

@Component({
  selector: 'app-commande-form',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule, ToastModule, FormsModule],
  providers: [ConfirmationService, MessageService],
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

  form!: FormGroup;
  avanceCtrl = new FormControl<number>(0);
  brouillonCtrl = new FormControl(false);
  clientSearchCtrl = new FormControl('');

  selectedClient = signal<ClientSearchResult | null>(null);
  clientSuggestions = signal<ClientSearchResult[]>([]);
  services = signal<ServiceImpression[]>([]);
  calculResult = signal<CalculPrixResult | null>(null);
  calcLoading = signal(false);
  saving = signal(false);
  errorMessage = signal('');
  selectedFile = signal<File | null>(null);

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

  readonly formats = Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }));
  readonly priorites = [
    { value: 'normale', label: 'Normale', supplement: 0 },
    { value: 'urgente', label: 'Urgente', supplement: 20 },
    { value: 'express', label: 'Express', supplement: 50 },
  ];

  // Gestion des lignes
  lignes = signal<CommandeLigne[]>([
    {
      service_id: null,
      format: 'A4',
      couleur: 'nb',
      recto_verso: 'recto',
      quantite: 1,
      instructions: null,
      // Propriétés manquantes ajoutées
      libelle: '',           // Sera rempli quand un service est sélectionné
      prix_unitaire: 0,      // Sera calculé
      montant_ht: 0,         // Sera calculé
      unite: 'unité',        // Valeur par défaut
    },
  ]);

  ligneActive = signal<number>(0);
  ligneCategories = signal<Map<number, string>>(new Map());
  ligneServicesFiltres = signal<Map<number, ServiceImpression[]>>(new Map());
  ligneCalculs = signal<Map<number, CalculPrixResult | null>>(new Map());

  private readonly suppPrioriteMap: Record<string, number> = {
    normale: 0,
    urgente: 20,
    express: 50,
  };

  ngOnInit(): void {
    this.form = this.fb.group({
      client_id: [null, Validators.required],
      priorite: ['normale', Validators.required],
      date_livraison_souhaitee: [''],
      notes_internes: [''],
      nb_pages: [1],
    });

    // Pré-sélection client via queryParam ?client_id=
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
      .subscribe(({ services }) => {
        this.services.set(services);
        this.initialiserPremiereLigne();
      });

    // Autocomplete client
    this.clientSearchCtrl.valueChanges
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => (q && q.length >= 2 ? this.clientService.search(q) : of({ clients: [] }))),
        takeUntil(this.destroy$),
      )
      .subscribe(({ clients }) => this.clientSuggestions.set(clients));

    // Recalcul du total quand la priorité change
    this.form.get('priorite')?.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.recalculerTotalGlobal());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  initialiserPremiereLigne(): void {
    this.ligneCategories.update(map => {
      const newMap = new Map(map);
      newMap.set(0, '');
      return newMap;
    });
    this.ligneServicesFiltres.update(map => {
      const newMap = new Map(map);
      newMap.set(0, []);
      return newMap;
    });
  }

  selectClient(c: ClientSearchResult): void {
    this.selectedClient.set(c);
    this.clientSuggestions.set([]);
    this.clientSearchCtrl.setValue('', { emitEvent: false });
    this.form.patchValue({ client_id: c.id });
    this.recalculerTotalGlobal();
  }

  clearClient(): void {
    this.selectedClient.set(null);
    this.form.patchValue({ client_id: null });
    this.calculResult.set(null);
  }

  // Gestion des lignes
  ajouterLigne(): void {
    const newIndex = this.lignes().length;

    this.lignes.update((lignes) => [
      ...lignes,
      {
        service_id: null,
        format: 'A4',
        couleur: 'nb',
        recto_verso: 'recto',
        quantite: 1,
        instructions: null,
        // Propriétés requises
        libelle: '',
        prix_unitaire: 0,
        montant_ht: 0,
        unite: 'unité',
      },
    ]);

    this.ligneCategories.update(map => {
      const newMap = new Map(map);
      newMap.set(newIndex, '');
      return newMap;
    });

    this.ligneServicesFiltres.update(map => {
      const newMap = new Map(map);
      newMap.set(newIndex, []);
      return newMap;
    });

    this.ligneActive.set(newIndex);
  }

  supprimerLigne(index: number): void {
    if (this.lignes().length > 1) {
      this.lignes.update((lignes) => lignes.filter((_, i) => i !== index));

      this.ligneCategories.update(map => {
        const newMap = new Map<number, string>();
        map.forEach((value, key) => {
          if (key !== index) {
            const newKey = key > index ? key - 1 : key;
            newMap.set(newKey, value);
          }
        });
        return newMap;
      });

      this.ligneServicesFiltres.update(map => {
        const newMap = new Map<number, ServiceImpression[]>();
        map.forEach((value, key) => {
          if (key !== index) {
            const newKey = key > index ? key - 1 : key;
            newMap.set(newKey, value);
          }
        });
        return newMap;
      });

      this.ligneCalculs.update(calculs => {
        const newMap = new Map<number, CalculPrixResult | null>();
        calculs.forEach((value, key) => {
          if (key !== index) {
            const newKey = key > index ? key - 1 : key;
            newMap.set(newKey, value);
          }
        });
        return newMap;
      });

      if (this.ligneActive() >= index) {
        this.ligneActive.set(Math.max(0, this.ligneActive() - 1));
      }

      this.recalculerTotalGlobal();
    }
  }

  updateLigne(index: number, updates: Partial<CommandeLigne>): void {
    this.lignes.update((lignes) => {
      const newLignes = [...lignes];
      newLignes[index] = { ...newLignes[index], ...updates };
      return newLignes;
    });

    if (updates.service_id || updates.quantite) {
      this.calculerPrixLigne(index);
    }

    this.recalculerTotalGlobal();
  }

  // Méthodes pour les catégories et services
  selectedCategorie(index: number): string {
    return this.ligneCategories().get(index) ?? '';
  }

  setCategorie(index: number, categorie: string): void {
    this.ligneCategories.update(map => {
      const newMap = new Map(map);
      newMap.set(index, categorie);
      return newMap;
    });

    const filtered = this.services().filter(s => s.categorie === categorie);
    this.ligneServicesFiltres.update(map => {
      const newMap = new Map(map);
      newMap.set(index, filtered);
      return newMap;
    });

    this.updateLigne(index, { service_id: null, prix_unitaire_libre: null, libelle_libre: null });
  }

  filteredServices(index: number): ServiceImpression[] {
    return this.ligneServicesFiltres().get(index) ?? [];
  }

  selectService(index: number, service: ServiceImpression): void {
    this.updateLigne(index, {
      service_id: service.id,
      prix_unitaire_libre: null,
      libelle_libre: null
    });
  }

  showFormatOptions(index: number): boolean {
    const cat = this.selectedCategorie(index);
    return cat === 'impression' || cat === 'photocopie';
  }

  showNbPages(index: number): boolean {
    const cat = this.selectedCategorie(index);
    return cat === 'saisie' || cat === 'calligraphie';
  }

  calculerPrixLigne(index: number): void {
    const ligne = this.lignes()[index];

    if (!ligne.service_id || !this.selectedClient()?.id || !ligne.quantite) {
      return;
    }

    const priorite = this.form.get('priorite')?.value ?? 'normale';

    this.commandeService
      .calculerPrix(ligne.service_id, this.selectedClient()!.id, ligne.quantite, priorite)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.ligneCalculs.update((calculs) => {
            const newCalculs = new Map(calculs);
            newCalculs.set(index, res);
            return newCalculs;
          });
          this.recalculerTotalGlobal();
        },
        error: () => {},
      });
  }

  recalculerTotalGlobal(): void {
    const lignes = this.lignes();
    let montantTotalGlobal = 0;

    for (let i = 0; i < lignes.length; i++) {
      const ligne = lignes[i];
      const calcul = this.ligneCalculs().get(i);

      if (calcul) {
        montantTotalGlobal += calcul.calcul.montant_ht;
      } else if (ligne.prix_unitaire_libre && ligne.quantite) {
        montantTotalGlobal += ligne.prix_unitaire_libre * ligne.quantite;
      }
    }

    const priorite = this.form.get('priorite')?.value as string;
    const remise = this.selectedClient()?.remise ?? 0;
    const suppPct = this.suppPrioriteMap[priorite] ?? 0;

    const montantRemise = Math.round((montantTotalGlobal * remise) / 100);
    const apresRemise = montantTotalGlobal - montantRemise;
    const supplement = Math.round((apresRemise * suppPct) / 100);
    const montantTotal = apresRemise + supplement;

    this.calculResult.set({
      calcul: {
        prix_unitaire: 0,
        supplement_priorite: suppPct,
        montant_ht: montantTotalGlobal,
        montant_remise: montantRemise,
        montant_total: montantTotal,
      },
      remise,
      service: { unite: 'total', nom: 'Total' },
    });
  }

  canSubmit(): boolean {
    const hasClient = !!this.selectedClient();
    const hasLignes = this.lignes().length > 0;
    const hasValidLigne = this.lignes().some(ligne =>
      ligne.service_id || (ligne.prix_unitaire_libre && ligne.libelle_libre)
    );

    return hasClient && hasLignes && hasValidLigne && !!this.calculResult();
  }

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) this.selectedFile.set(input.files[0]);
  }

  clearFile(): void {
    this.selectedFile.set(null);
  }

  submit(): void {
    if (!this.canSubmit()) {
      this.errorMessage.set('Veuillez remplir tous les champs obligatoires.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set('');

    const avance = Number(this.avanceCtrl.value ?? 0);
    const montantTotal = this.calculResult()?.calcul.montant_total ?? 0;

    const lignesPayload = this.lignes().map((ligne, index) => {
      const cat = this.selectedCategorie(index);
      const isImpression = cat === 'impression' || cat === 'photocopie';

      const ligneData: any = {
        quantite: ligne.quantite,
        instructions: ligne.instructions,
      };

      // N'ajouter ces champs que pour les services d'impression/photocopie
      if (isImpression) {
        ligneData.format = ligne.format;
        ligneData.format_custom = ligne.format_custom;
        ligneData.couleur = ligne.couleur;
        ligneData.recto_verso = ligne.recto_verso;
      }

      if (ligne.service_id) {
        ligneData.service_id = ligne.service_id;
      } else if (ligne.prix_unitaire_libre && ligne.libelle_libre) {
        ligneData.prix_unitaire_libre = ligne.prix_unitaire_libre;
        ligneData.libelle_libre = ligne.libelle_libre;
      }

      return ligneData;
    });

    const payload: any = {
      client_id: this.form.value.client_id,
      priorite: this.form.value.priorite,
      date_livraison_souhaitee: this.form.value.date_livraison_souhaitee || undefined,
      notes_internes: this.form.value.notes_internes,
      nb_pages: this.form.value.nb_pages,
      avance: Math.min(avance, montantTotal),
      statut: this.brouillonCtrl.value ? 'brouillon' : 'en_attente',
      lignes: lignesPayload,
    };

    console.log('Payload envoyé:', JSON.stringify(payload, null, 2));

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
          console.error('Erreur complète:', err);
          console.error('Erreur réponse:', err.error);
          this.errorMessage.set(err.error?.message ?? 'Une erreur est survenue.');
        },
      });
  }


}

import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil, finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ActivatedRoute } from '@angular/router';

interface SessionCaisse {
  id: number;
  date: string;
  statut: 'ouverte' | 'cloturee';
  est_ouverte: boolean;
  solde_ouverture: number;
  solde_actuel: number;
  solde_cloture: number | null;
  ouvert_a: string | null;
  cloture_a: string | null;
  ouvert_par: string | null;
  cloture_par: string | null;
}

interface Transaction {
  id: number;
  type: 'encaissement' | 'depense' | 'ajustement';
  montant: number;
  mode_paiement: string;
  mode_label: string;
  libelle: string;
  reference: string | null;
  commande: string | null;
  commande_id: number | null;
  user: string | null;
  created_at: string;
}

interface Totaux {
  encaissements: number;
  depenses: number;
  solde_ouvert: number;
  solde_actuel: number;
  solde_cloture: number | null;
}

@Component({
  selector: 'app-caisse',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DatePipe],
  templateUrl: './caisse.component.html',
  styleUrl: './caisse.component.scss',
})
export class CaisseComponent implements OnInit, OnDestroy {

  session = signal<SessionCaisse | null>(null);
  transactions = signal<Transaction[]>([]);
  totaux = signal<Totaux | null>(null);
  loading = signal(false);
  saving = signal(false);
  ouvrirModal = signal(false);
  peutReforcer = signal(false);
  encModal = signal(false);
  depModal = signal(false);
  formError = signal('');
  today = new Date();
  viewDate = new Date().toISOString().split('T')[0]; // date affichée (permet de voir l'historique)

  // === AJOUTER CES VARIABLES ===
  commandesAPayer = signal<any[]>([]); // liste des commandes avec solde > 0
  montantMax = signal<number>(0);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);

  ouvrirForm = this.fb.group({
    solde_ouverture: [0],
  });

  encForm = this.fb.group({
    libelle: ['', Validators.required],
    montant: [null as number | null, [Validators.required, Validators.min(1)]],
    mode_paiement: ['especes', Validators.required],
    reference: [''],
    commande_id: [null as number | null],
  });

  depForm = this.fb.group({
    libelle: ['', Validators.required],
    montant: [null as number | null, [Validators.required, Validators.min(1)]],
    mode_paiement: ['especes'],
    notes: [''],
  });

  private readonly api = `${environment.apiUrl}/caisse`;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
  ) { }

  ngOnInit(): void {
    const cmdId = this.route.snapshot.queryParamMap.get('commande_id');
    if (cmdId) {
      this.encModal.set(true);

      setTimeout(() => {
        this.encForm.patchValue({
          commande_id: Number(cmdId),
        });

        this.onCommandeSelected({ target: { value: cmdId } });
      }, 300);
    }

    this.loadJournal();
    this.loadCommandesAPayer();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadJournal(): void {
    this.loading.set(true);
    const date = this.viewDate || this.today.toISOString().split('T')[0];
    this.http
      .get<any>(`${this.api}/journal`, { params: { date } })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this.session.set(res.session);
          this.transactions.set(res.transactions ?? []);
          this.totaux.set(res.totaux);
        },
      });
  }

  ouvrirCaisse(): void {
    this.peutReforcer.set(false);
    this.formError.set('');
    this.ouvrirForm.reset({ solde_ouverture: 0 });
    this.ouvrirModal.set(true);
  }

  confirmerOuverture(forcer = false): void {
    this.saving.set(true);
    this.formError.set('');
    const solde = Number(this.ouvrirForm.value.solde_ouverture ?? 0);
    this.http
      .post<any>(`${this.api}/ouvrir`, { solde_ouverture: solde, forcer })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.ouvrirModal.set(false);
          this.loadJournal();
        },
        error: (err) => {
          if (err.status === 409) {
            // Caisse clôturée aujourd'hui → proposer la réouverture forcée
            this.peutReforcer.set(err.error?.peut_reforcer ?? false);
            this.formError.set(
              this.peutReforcer()
                ? "La caisse a été clôturée aujourd'hui. Voulez-vous la réouvrir ?"
                : "La caisse a été clôturée aujourd'hui. Contactez l'administrateur.",
            );
          } else {
            this.formError.set(err.error?.message ?? 'Erreur.');
          }
        },
      });
  }

  // saveEncaissement(): void {
  //   if (this.encForm.invalid) return;
  //   this.saving.set(true);
  //   this.formError.set('');
  //   this.http
  //     .post<any>(`${this.api}/encaissement`, this.encForm.value)
  //     .pipe(finalize(() => this.saving.set(false)))
  //     .subscribe({
  //       next: () => {
  //         this.encModal.set(false);
  //         this.loadJournal();
  //       },
  //       error: (err) => this.formError.set(err.error?.message ?? 'Erreur.'),
  //     });
  // }

  openEncaissement(): void {
    this.formError.set('');
    this.encForm.reset({ mode_paiement: 'especes' });
    this.encModal.set(true);
  }

  openDepense(): void {
    this.formError.set('');
    this.depForm.reset({ mode_paiement: 'especes' });
    this.depModal.set(true);
  }

  saveDepense(): void {
    if (this.depForm.invalid) return;
    this.saving.set(true);
    this.formError.set('');
    this.http
      .post<any>(`${this.api}/depense`, this.depForm.value)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.depModal.set(false);
          this.loadJournal();
        },
        error: (err) => this.formError.set(err.error?.message ?? 'Erreur.'),
      });
  }

  cloturer(): void {
    if (!confirm('Confirmer la clôture de la caisse ?')) return;
    this.http.post<any>(`${this.api}/cloture`, {}).subscribe({
      next: (res) => {
        // Le backend retourne session + transactions + totaux directement
        this.session.set(res.session);
        if (res.transactions) this.transactions.set(res.transactions);
        if (res.totaux) this.totaux.set(res.totaux);
      },
    });
  }

  // === Dans ngOnInit() ou après loadJournal() ===
  loadCommandesAPayer(): void {
    this.http
      .get<any>(`${this.api}/commandes-a-payer`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => this.commandesAPayer.set(res.data || []),
      });
  }

  // === Nouvelle méthode ===
  onCommandeSelected(event: any): void {
    const commandeId = Number(event.target.value);

    if (!commandeId) {
      this.montantMax.set(0);
      this.encForm.patchValue({ libelle: '' });
      return;
    }

    const commande = this.commandesAPayer().find((c) => c.id === commandeId);
    if (commande) {
      this.montantMax.set(commande.solde);

      // Libellé automatique
      this.encForm.patchValue({
        libelle: `Paiement commande ${commande.numero}`,
        montant: commande.solde, // on propose par défaut le solde complet
      });
    }
  }

  printTicket(id: number): void {
    console.log('Impression pour ID:', id);

    if (!id || id <= 0) {
      console.error('ID de transaction invalide');
      return;
    }

    const url = `${this.api}/ticket/${id}`;
    console.log('URL:', url);

    // Ouvrir la fenêtre
    const printWindow = window.open(url, '_blank', 'width=400,height=600,menubar=yes,toolbar=yes');

    if (printWindow) {
      console.log('Fenêtre ouverte avec succès');

      // Gérer le chargement
      printWindow.onload = () => {
        console.log('Contenu chargé, préparation de l\'impression...');

        // Délai pour que le contenu soit bien rendu
        setTimeout(() => {
          try {
            printWindow.focus();
            printWindow.print();
            console.log('Impression déclenchée');

            // Fermer après impression (optionnel)
            printWindow.onafterprint = () => {
              console.log('Impression terminée, fermeture...');
              printWindow.close();
            };
          } catch (error) {
            console.error('Erreur lors de l\'impression:', error);
          }
        }, 800);
      };

      // Gestionnaire d'erreur
      printWindow.onerror = (error) => {
        console.error('Erreur dans la fenêtre d\'impression:', error);
      };

    } else {
      console.error('Impossible d\'ouvrir la fenêtre d\'impression');
      // Alternative: utiliser iframe
      this.printWithIframe(id);
    }
  }

// Fallback avec iframe
  printWithIframe(id: number): void {
    const url = `${this.api}/ticket/${id}`;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    iframe.onload = () => {
      setTimeout(() => {
        if (iframe.contentWindow) {
          iframe.contentWindow.print();
          setTimeout(() => {
            document.body.removeChild(iframe);
          }, 1000);
        }
      }, 500);
    };

    iframe.src = url;
  }

  // === Mettre à jour saveEncaissement() pour gérer le montantMax ===
  saveEncaissement(): void {
    if (this.encForm.invalid) return;

    const montantSaisi = Number(this.encForm.value.montant);
    if (this.montantMax() > 0 && montantSaisi > this.montantMax()) {
      this.formError.set(`Le montant ne peut pas dépasser ${this.montantMax()} F`);
      return;
    }

    this.saving.set(true);
    this.formError.set('');

    this.http
      .post<any>(`${this.api}/encaissement`, this.encForm.value)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (res) => {
          this.encModal.set(false);
          this.loadJournal();
          this.loadCommandesAPayer();

          // Vérifier que la transaction existe avant d'imprimer
          if (res.transaction && res.transaction.id) {
            console.log('Transaction créée avec ID:', res.transaction.id);

            // Petit délai pour s'assurer que la transaction est bien en base
            setTimeout(() => {
              this.printTicket(res.transaction.id);
            }, 500);
          } else {
            console.error('Pas d\'ID de transaction retourné');
          }
        },
        error: (err) => {
          console.error('Erreur encaissement:', err);
          this.formError.set(err.error?.message ?? 'Erreur.');
        }
      });
  }

}

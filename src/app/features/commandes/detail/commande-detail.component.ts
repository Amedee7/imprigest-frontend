import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, takeUntil, finalize } from 'rxjs';
import { CommandeService } from '../../../core/services/commande.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  Commande,
  CommandeStatut,
  CommandeLigne,
  STATUT_LABELS,
  FORMAT_LABELS,
} from '../../../core/models/commande.model';
import { environment } from '../../../../environments/environment';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-commande-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule, DatePipe],
  templateUrl: './commande-detail.component.html',
  styleUrls: ['./commande-detail.component.scss'],
})
export class CommandeDetailComponent implements OnInit, OnDestroy {
  private readonly commandeService = inject(CommandeService);
  private readonly http = inject(HttpClient);
  protected readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();

  commande = signal<Commande | null>(null);
  commandeLignes = signal<CommandeLigne[]>([]);
  loading = signal(true);
  savingPaiement = signal(false);
  pendingStatut = signal<CommandeStatut | null>(null);
  generatingFacture = signal(false);
  factureId = signal<number | null>(null);
  factureGeneree = signal<any | null>(null);

  paiementCtrl = new FormControl<number>(0, [Validators.required, Validators.min(1)]);
  modePaiementCtrl = new FormControl('especes');
  commentaireCtrl = new FormControl('');
  dernierPaiement = signal<{ montant: number; facture_id?: number } | null>(null);

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) {
      this.router.navigate(['/commandes']);
      return;
    }

    this.commandeService
      .getById(id)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: ({ commande }) => {
          console.log('Commande reçue:', commande);
          console.log('Lignes:', commande.lignes);
          console.log('Nombre de lignes:', commande.lignes?.length);

          this.commande.set(commande);
          if (commande.lignes) {
            this.commandeLignes.set(commande.lignes);
          }
        },
        error: (err) => {
          console.error('Erreur chargement:', err);
          this.router.navigate(['/commandes']);
        },
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  statutLabel(s: string): string {
    return STATUT_LABELS[s as CommandeStatut] ?? s;
  }

  formatLabel(format: string): string {
    return FORMAT_LABELS[format as keyof typeof FORMAT_LABELS] ?? format;
  }

  changerStatut(statut: CommandeStatut): void {
    this.pendingStatut.set(statut);
    this.commentaireCtrl.reset();
  }

  confirmerStatut(): void {
    const c = this.commande();
    const s = this.pendingStatut();
    if (!c || !s) return;

    this.commandeService
      .changerStatut(c.id, s, this.commentaireCtrl.value ?? undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ({ commande }) => {
          this.commande.set(commande);
          if (commande.lignes) {
            this.commandeLignes.set(commande.lignes);
          }
          this.pendingStatut.set(null);
        },
      });
  }

  telechargerFacture(): void {
    const f = this.factureGeneree();
    if (!f) return;
    window.open(`${environment.apiUrl}/factures/${f.id}/pdf`, '_blank');
  }

  peutGenererFacture(): boolean {
    const c = this.commande();
    return (
      !!c && ['termine', 'livre'].includes(c.statut) && !this.factureId() && !this.factureGeneree()
    );
  }

  genererFacture(): void {
    const c = this.commande();
    if (!c) return;

    this.generatingFacture.set(true);

    this.http
      .post<any>(`${environment.apiUrl}/factures/from-commande/${c.id}`, {})
      .pipe(
        finalize(() => this.generatingFacture.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this.factureGeneree.set(res.facture);
          this.factureId.set(res.facture.id);
        },
        error: (err) => {
          if (err.status === 409 && err.error?.facture) {
            this.factureId.set(err.error.facture.id);
            this.factureGeneree.set(err.error.facture);
          }
        },
      });
  }

  enregistrerPaiement(): void {
    const c = this.commande();
    const montant = Number(this.paiementCtrl.value ?? 0);
    if (!c || montant <= 0 || montant > c.solde) return;

    this.savingPaiement.set(true);
    this.http
      .post<any>(`${environment.apiUrl}/commandes/${c.id}/paiement`, {
        montant,
        mode_paiement: this.modePaiementCtrl.value,
      })
      .pipe(
        finalize(() => this.savingPaiement.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this.dernierPaiement.set({ montant });
          this.commande.update((cmd) =>
            cmd ? { ...cmd, montant_paye: res.montant_paye, solde: res.solde } : cmd,
          );
          this.paiementCtrl.reset(0);
        },
      });
  }

  imprimerRecu(): void {
    const c = this.commande();
    if (!c) return;
    this.http
      .get<any>(`${environment.apiUrl}/factures?commande_id=${c.id}&per_page=1`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          const facture = res.data?.[0];
          if (facture) {
            window.open(`${environment.apiUrl}/factures/${facture.id}/pdf`, '_blank');
          } else {
            this.http
              .post<any>(`${environment.apiUrl}/factures/from-commande/${c.id}`, {})
              .subscribe({
                next: (r) =>
                  window.open(`${environment.apiUrl}/factures/${r.facture.id}/pdf`, '_blank'),
              });
          }
        },
      });
  }

  // Calcul du total des lignes
  getTotalLignes(): number {
    return this.commandeLignes().length;
  }

  // Calcul du sous-total des lignes
  getLignesSousTotal(): number {
    return this.commandeLignes().reduce((sum, ligne) => sum + (ligne.montant_ht || 0), 0);
  }
}

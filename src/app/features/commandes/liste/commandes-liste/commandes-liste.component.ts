import {
  Component, OnInit, OnDestroy, inject, signal
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  Subject, takeUntil, debounceTime,
  distinctUntilChanged, finalize
} from 'rxjs';
import {CommandeService} from '../../../../core/services/commande.service';
import {AuthService} from '../../../../core/services/auth.service';
import {
  Commande,
  CommandeFilters,
  CommandeStats,
  CommandeStatut,
  STATUT_LABELS
} from '../../../../core/models/commande.model';
import {PaginatedResponse} from '../../../../core/models/user.model';

@Component({
  selector: 'app-commandes-liste',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule, DatePipe],
  templateUrl: './commandes-liste.component.html',
  styleUrls: ['./commandes-liste.component.scss']
})
export class CommandesListeComponent implements OnInit, OnDestroy {
  private readonly commandeService = inject(CommandeService);
  protected readonly authService   = inject(AuthService);
  private readonly destroy$        = new Subject<void>();

  commandes    = signal<Commande[]>([]);
  pagination   = signal<PaginatedResponse<Commande>['meta'] | null>(null);
  loading      = signal(false);
  stats        = signal<CommandeStats | null>(null);
  vue          = signal<'liste' | 'kanban'>('liste');
  activeStatut = signal<string>('');
  currentPage  = signal(1);
  selectedCommande = signal<Commande | null>(null);

  searchCtrl    = new FormControl('');
  serviceCtrl   = new FormControl('');
  prioriteCtrl  = new FormControl('');
  retardCtrl    = new FormControl(false);
  commentaireCtrl = new FormControl('');

  readonly periodeLabel = 'Ce mois';
  readonly statutsList: CommandeStatut[] = [
    'en_attente', 'en_cours', 'termine', 'livre', 'annule'
  ];
  readonly kanbanCols = [
    { statut: 'en_attente' as CommandeStatut, label: 'En attente' },
    { statut: 'en_cours'   as CommandeStatut, label: 'En cours'   },
    { statut: 'termine'    as CommandeStatut, label: 'Terminé'    },
    { statut: 'livre'      as CommandeStatut, label: 'Livré'      },
    { statut: 'annule'     as CommandeStatut, label: 'Annulé'     },
  ];

  ngOnInit(): void {
    // Réactivité recherche
    this.searchCtrl.valueChanges.pipe(
      debounceTime(350), distinctUntilChanged(), takeUntil(this.destroy$)
    ).subscribe(() => { this.currentPage.set(1); this.load(); });

    this.serviceCtrl.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => { this.currentPage.set(1); this.load(); });

    this.prioriteCtrl.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => { this.currentPage.set(1); this.load(); });

    this.retardCtrl.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => { this.currentPage.set(1); this.load(); });

    this.load();
    this.loadStats();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  load(): void {
    this.loading.set(true);

    const filters: CommandeFilters = {
      page:    this.currentPage(),
      per_page: this.vue() === 'kanban' ? 100 : 20,
    };

    if (this.searchCtrl.value)   filters.search   = this.searchCtrl.value;
    if (this.serviceCtrl.value)  filters.service_id = undefined; // filtré côté serveur par catégorie
    if (this.prioriteCtrl.value) filters.priorite = this.prioriteCtrl.value as any;
    if (this.retardCtrl.value)   filters.en_retard = true;
    if (this.activeStatut())     filters.statut    = this.activeStatut();

    this.commandeService.getAll(filters).pipe(
      finalize(() => this.loading.set(false)),
      takeUntil(this.destroy$),
    ).subscribe({
      next: (res) => {
        this.commandes.set(res.data);
        this.pagination.set(res.meta);
      },
      error: () => this.commandes.set([]),
    });
  }

  loadStats(): void {
    this.commandeService.getStats('mois')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: { stats: CommandeStats; periode: string }) =>
          this.stats.set(res.stats),
      });
  }

  setStatut(s: string): void {
    this.activeStatut.set(s);
    this.currentPage.set(1);
    this.load();
  }

  toggleVue(): void {
    this.vue.update(v => v === 'liste' ? 'kanban' : 'liste');
    this.currentPage.set(1);
    this.load();
  }

  getKanbanCommandes(statut: CommandeStatut): Commande[] {
    return this.commandes().filter(c => c.statut === statut);
  }

  goToPage(p: number): void {
    this.currentPage.set(p);
    this.load();
  }

  getPages(): number[] {
    const last = this.pagination()?.last_page ?? 1;
    const cur  = this.currentPage();
    const pages: number[] = [];
    for (let i = Math.max(1, cur - 2); i <= Math.min(last, cur + 2); i++) pages.push(i);
    return pages;
  }

  statutLabel(s: string): string {
    return STATUT_LABELS[s as CommandeStatut] ?? s;
  }

  ouvrirStatut(c: Commande): void {
    this.selectedCommande.set(c);
    this.commentaireCtrl.reset();
  }

  fermerStatut(): void {
    this.selectedCommande.set(null);
  }

  changerStatut(nouveauStatut: CommandeStatut): void {
    const c = this.selectedCommande();
    if (!c) return;

    this.commandeService.changerStatut(c.id, nouveauStatut, this.commentaireCtrl.value ?? undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: { message: string; commande: Commande }) => {
          this.commandes.update(list =>
            list.map(x => x.id === res.commande.id ? res.commande : x)
          );
          this.fermerStatut();
          this.loadStats();
        },
      });
  }
}

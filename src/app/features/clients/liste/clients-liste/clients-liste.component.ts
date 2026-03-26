import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, distinctUntilChanged, Subject, takeUntil, finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { PaginatedResponse } from '../../../../core/models/user.model';
import { ClientService } from '../../../../core/services/client.service';
import {
  Client,
  CLIENT_TYPE_LABELS,
  ClientFilters,
  ClientType,
} from '../../../../core/models/client.model';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { TagModule } from 'primeng/tag';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';

@Component({
  selector: 'app-form-liste',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    TableModule,
    TagModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    SkeletonModule,
    TooltipModule,
  ],
  templateUrl: './clients-liste.component.html',
  styleUrl: './clients-liste.component.scss',
})
export class ClientsListeComponent implements OnInit, OnDestroy {
  // ── État ──────────────────────────────────────────────────────────────────
  clients = signal<Client[]>([]);
  totalRecords = signal(0);
  loading = signal(false);
  activeFilter = signal<'all' | 'actif' | 'inactif'>('all');
  // Pagination & tri — gérés par p-table via onLazyLoad
  rows = 10;
  sortField = 'nom';
  sortOrder = 1; // 1 = asc, -1 = desc
  searchCtrl = new FormControl('');
  typeCtrl = new FormControl('');
  protected readonly authService = inject(AuthService);
  private readonly clientService = inject(ClientService);
  private readonly destroy$ = new Subject<void>();
  // Gardé pour construire les filtres lors des événements p-table
  private _lastEvent: TableLazyLoadEvent = { first: 0, rows: this.rows };

  // Totaux calculés sur la page courante
  totalCommandes = () => this.clients().reduce((s, c) => s + c.nb_commandes, 0);

  totalCa = () => this.clients().reduce((s, c) => s + c.ca_total, 0);

  ngOnInit(): void {
    // Recherche avec debounce
    this.searchCtrl.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(() => this._reload());

    // Changement de type
    this.typeCtrl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => this._reload());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Événement p-table (pagination + tri) ─────────────────────────────────
  onLazyLoad(event: TableLazyLoadEvent): void {
    this._lastEvent = event;
    this._fetch(event);
  }

  // ── Filtres actifs/inactifs ───────────────────────────────────────────────
  setFilter(f: 'all' | 'actif' | 'inactif'): void {
    this.activeFilter.set(f);
    this._reload();
  }

  // ── Actions ───────────────────────────────────────────────────────────────
  typeLabel(type: ClientType): string {
    return CLIENT_TYPE_LABELS[type] ?? type;
  }

  toggleActif(client: Client): void {
    this.clientService.toggleActif(client.id).subscribe({
      next: ({ actif }) => {
        this.clients.update((list) => list.map((c) => (c.id === client.id ? { ...c, actif } : c)));
      },
    });
  }

  exportCsv(): void {
    const rows = this.clients().map((c) =>
      [
        c.nom_complet,
        c.type,
        c.telephone,
        c.email ?? '',
        c.nb_commandes,
        c.ca_total,
        c.actif ? 'Actif' : 'Inactif',
      ].join(';'),
    );
    const csv = ['Nom;Type;Téléphone;Email;Commandes;CA;Statut', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clients.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── Privé ─────────────────────────────────────────────────────────────────

  /** Remet à la page 1 et recharge (changement de filtre/recherche). */
  private _reload(): void {
    this._fetch({ ...this._lastEvent, first: 0 });
  }

  private _fetch(event: TableLazyLoadEvent): void {
    this._lastEvent = event;
    this.loading.set(true);

    const page = Math.floor((event.first ?? 0) / (event.rows ?? this.rows)) + 1;
    const perPage = event.rows ?? this.rows;

    // Mapping sort PrimeNG → API
    const sortBy = (event.sortField as ClientFilters['sort_by']) ?? 'nom';
    const sortDir = (event.sortOrder ?? 1) === 1 ? 'asc' : 'desc';

    const filters: ClientFilters = {
      page,
      per_page: perPage,
      sort_by: sortBy,
      sort_dir: sortDir,
    };

    if (this.searchCtrl.value) filters.search = this.searchCtrl.value;
    if (this.typeCtrl.value) filters.type = this.typeCtrl.value as ClientType;
    if (this.activeFilter() === 'actif') filters.actif = true;
    if (this.activeFilter() === 'inactif') filters.actif = false;

    this.clientService
      .getAll(filters)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: (res) => {
          this.clients.set(res.data);
          this.totalRecords.set(res.meta.total);
        },
        error: () => this.clients.set([]),
      });
  }
}

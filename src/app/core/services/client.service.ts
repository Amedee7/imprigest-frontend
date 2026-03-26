import {Injectable, inject, signal, computed} from '@angular/core';
import {HttpClient, HttpParams, HttpErrorResponse} from '@angular/common/http';
import {
  Observable, throwError, of, BehaviorSubject,
  catchError, tap, map, shareReplay, finalize,
} from 'rxjs';
import {
  Client, ClientFilters, ClientSearchResult,
  CreateClientRequest, NoteClient, UpdateClientRequest,
} from '../models/client.model';
import {PaginatedResponse} from '../models/user.model';
import {environment} from '../../../environments/environment';

// ── Types internes ─────────────────────────────────────────────────────────────
export interface ClientState {
  items: Client[];
  total: number;
  page: number;
  lastPage: number;
  loading: boolean;
  error: string | null;
}

// ── Réponse API paginée ────────────────────────────────────────────────────────
interface ApiListResponse {
  data: Client[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number;
    to: number;
  };
}

@Injectable({providedIn: 'root'})
export class ClientService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/clients`;

  // ── État interne (signals) ─────────────────────────────────────────────────
  private readonly _state = signal<ClientState>({
    items: [],
    total: 0,
    page: 1,
    lastPage: 1,
    loading: false,
    error: null,
  });

  // ── Lecture publique (readonly) ────────────────────────────────────────────
  readonly state = this._state.asReadonly();
  readonly clients = computed(() => this._state().items);
  readonly total = computed(() => this._state().total);
  readonly loading = computed(() => this._state().loading);
  readonly error = computed(() => this._state().error);
  readonly hasMore = computed(() => this._state().page < this._state().lastPage);

  // ── Cache fiche détail (clé = id) ──────────────────────────────────────────
  private readonly _detailCache = new Map<number, Client>();

  // ── Filters actifs ─────────────────────────────────────────────────────────
  private _currentFilters: ClientFilters = {};

  // ── Liste paginée ──────────────────────────────────────────────────────────

  /**
   * Charge la liste avec les filtres donnés et met à jour le state.
   * Toujours préférer cette méthode depuis les composants (état + cache).
   */
  load(filters: ClientFilters = {}): void {
    this._currentFilters = filters;
    this._patchState({loading: true, error: null});

    this._buildRequest(filters).subscribe({
      next: res => {
        this._patchState({
          items: res.data,
          total: res.meta.total,
          page: res.meta.current_page,
          lastPage: res.meta.last_page,
          loading: false,
        });
      },
      error: err => {
        this._patchState({loading: false, error: this._extractMessage(err)});
      },
    });
  }

  /** Recharge avec les derniers filtres (après create/update/delete). */
  reload(): void {
    this.load(this._currentFilters);
  }

  /**
   * Version Observable (pour les composants qui gèrent leur propre state local).
   * N'affecte pas le state global du service.
   */
  getAll(filters: ClientFilters = {}): Observable<PaginatedResponse<Client>> {
    return this._buildRequest(filters).pipe(
      map(res => ({
        data: res.data,
        meta: res.meta,
        links: {first: '', last: '', prev: null, next: null},
      }))
    );
  }

  // ── Détail ────────────────────────────────────────────────────────────────

  getById(id: number, forceRefresh = false): Observable<{ client: Client }> {
    if (!forceRefresh && this._detailCache.has(id)) {
      return of({client: this._detailCache.get(id)!});
    }
    return this.http.get<{ client: Client }>(`${this.apiUrl}/${id}`).pipe(
      tap(({client}) => this._detailCache.set(id, client)),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  getStats(id: number): Observable<{ stats: ClientStatsDetail }> {
    return this.http.get<{ stats: ClientStatsDetail }>(`${this.apiUrl}/${id}/stats`).pipe(
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ── Création ─────────────────────────────────────────────────────────────

  create(payload: CreateClientRequest): Observable<{ message: string; client: Client }> {
    return this.http.post<{ message: string; client: Client }>(this.apiUrl, payload).pipe(
      tap(({client}) => {
        this._detailCache.set(client.id, client);
        // Insérer en tête de liste si filtre compatible
        this._patchState({items: [client, ...this._state().items], total: this._state().total + 1});
      }),
      catchError(err => throwError(() => err))   // remonter l'erreur brute (pour les FormErrors)
    );
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  update(id: number, payload: UpdateClientRequest): Observable<{ message: string; client: Client }> {
    return this.http.put<{ message: string; client: Client }>(`${this.apiUrl}/${id}`, payload).pipe(
      tap(({client}) => {
        this._detailCache.set(id, client);
        this._patchState({
          items: this._state().items.map(c => c.id === id ? client : c),
        });
      }),
      catchError(err => throwError(() => err))
    );
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  delete(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${id}`).pipe(
      tap(() => {
        this._detailCache.delete(id);
        this._patchState({
          items: this._state().items.filter(c => c.id !== id),
          total: Math.max(0, this._state().total - 1),
        });
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ── Toggle actif ──────────────────────────────────────────────────────────

  toggleActif(id: number): Observable<{ message: string; actif: boolean }> {
    return this.http.patch<{ message: string; actif: boolean }>(
      `${this.apiUrl}/${id}/toggle-actif`, {}
    ).pipe(
      tap(({actif}) => {
        // Mettre à jour la liste et le cache
        this._patchState({
          items: this._state().items.map(c => c.id === id ? {...c, actif} : c),
        });
        const cached = this._detailCache.get(id);
        if (cached) this._detailCache.set(id, {...cached, actif});
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ── Recherche rapide (autocomplete) ───────────────────────────────────────

  /**
   * Autocomplete pour le formulaire de commande.
   * Retourne max 10 résultats, form actifs uniquement.
   */
  search(q: string): Observable<{ clients: ClientSearchResult[] }> {
    if (!q || q.trim().length < 2) {
      return of({clients: []});
    }
    return this.http.get<{ clients: ClientSearchResult[] }>(
      `${this.apiUrl}/search`,
      {params: new HttpParams().set('q', q.trim())}
    ).pipe(
      catchError(() => of({clients: []}))  // autocomplete — silencieux en cas d'erreur
    );
  }

  // ── Notes internes ────────────────────────────────────────────────────────

  addNote(clientId: number, contenu: string): Observable<{ message: string; note: NoteClient }> {
    return this.http.post<{ message: string; note: NoteClient }>(
      `${this.apiUrl}/${clientId}/notes`, {contenu}
    ).pipe(
      tap(({note}) => {
        const cached = this._detailCache.get(clientId);
        if (cached) {
          this._detailCache.set(clientId, {
            ...cached,
            notes_clients: [note, ...(cached.notes_clients ?? [])],
          });
        }
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  deleteNote(clientId: number, noteId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.apiUrl}/${clientId}/notes/${noteId}`
    ).pipe(
      tap(() => {
        const cached = this._detailCache.get(clientId);
        if (cached) {
          this._detailCache.set(clientId, {
            ...cached,
            notes_clients: (cached.notes_clients ?? []).filter(n => n.id !== noteId),
          });
        }
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ── Utilitaires ───────────────────────────────────────────────────────────

  /** Vide le cache (utile après un logout). */
  clearCache(): void {
    this._detailCache.clear();
    this._patchState({items: [], total: 0, page: 1, lastPage: 1, error: null});
  }

  // ── Privé ─────────────────────────────────────────────────────────────────

  private _buildRequest(filters: ClientFilters): Observable<ApiListResponse> {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.type) params = params.set('type', filters.type);
    if (filters.actif !== undefined) params = params.set('actif', String(filters.actif));
    if (filters.sort_by) params = params.set('sort_by', filters.sort_by);
    if (filters.sort_dir) params = params.set('sort_dir', filters.sort_dir);
    if (filters.page) params = params.set('page', String(filters.page));
    if (filters.per_page) params = params.set('per_page', String(filters.per_page));

    return this.http.get<ApiListResponse>(this.apiUrl, {params});
  }

  private _patchState(partial: Partial<ClientState>): void {
    this._state.update(s => ({...s, ...partial}));
  }

  private _extractMessage(err: HttpErrorResponse | string): string {
    if (typeof err === 'string') return err;
    return err?.error?.message ?? err?.message ?? 'Une erreur est survenue.';
  }
}

// ── Types annexes ──────────────────────────────────────────────────────────────
export interface ClientStatsDetail {
  nb_commandes: number;
  ca_total: number;
  derniere_commande_at: string | null;
  remise: number;
  delai_paiement: number;
}

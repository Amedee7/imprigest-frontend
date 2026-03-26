import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpParams, HttpErrorResponse } from '@angular/common/http';
import {
  Observable, throwError, of, Subject,
  catchError, tap, map, finalize, shareReplay,
} from 'rxjs';
import {
  Commande, CommandeFilters, CommandeStats,
  CreateCommandeRequest, UpdateCommandeRequest,
  CalculPrixResult, ServiceImpression, CommandeStatut,
} from '../models/commande.model';
import { PaginatedResponse } from '../models/user.model';
import { environment } from '../../../environments/environment';

// ── Types internes ────────────────────────────────────────────────────────────
export interface CommandeState {
  items:    Commande[];
  total:    number;
  page:     number;
  lastPage: number;
  loading:  boolean;
  error:    string | null;
}

interface ApiListResponse {
  data: Commande[];
  meta: {
    current_page: number;
    last_page:    number;
    per_page:     number;
    total:        number;
    from:         number;
    to:           number;
  };
}

@Injectable({ providedIn: 'root' })
export class CommandeService {
  private readonly http        = inject(HttpClient);
  private readonly apiUrl      = `${environment.apiUrl}/commandes`;
  private readonly servicesUrl = `${environment.apiUrl}/services`;

  // ── État (signals) ─────────────────────────────────────────────────────────
  private readonly _state = signal<CommandeState>({
    items:    [],
    total:    0,
    page:     1,
    lastPage: 1,
    loading:  false,
    error:    null,
  });

  // ── Lecture publique ───────────────────────────────────────────────────────
  readonly state     = this._state.asReadonly();
  readonly commandes = computed(() => this._state().items);
  readonly total     = computed(() => this._state().total);
  readonly loading   = computed(() => this._state().loading);
  readonly error     = computed(() => this._state().error);

  // Compteurs utiles pour le dashboard / badge sidebar
  readonly nbEnAttente = computed(
    () => this._state().items.filter(c => c.statut === 'en_attente').length
  );
  readonly nbEnCours = computed(
    () => this._state().items.filter(c => c.statut === 'en_cours').length
  );
  readonly nbEnRetard = computed(
    () => this._state().items.filter(c => c.est_en_retard).length
  );

  // ── Événement : commande modifiée (subscribe dans d'autres services) ───────
  private readonly _changed$ = new Subject<Commande>();
  readonly changed$ = this._changed$.asObservable();

  // ── Cache détail (clé = id) ────────────────────────────────────────────────
  private readonly _detailCache = new Map<number, Commande>();

  // ── Cache services tarifaires (rare changement) ────────────────────────────
  private _servicesCache: ServiceImpression[] | null = null;
  private _servicesCacheTime = 0;
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 min

  // ── Filtres actifs ─────────────────────────────────────────────────────────
  private _currentFilters: CommandeFilters = {};

  // ──────────────────────────────────────────────────────────────────────────
  // SERVICES / GRILLE TARIFAIRE
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Retourne les services actifs.
   * Cache côté client 5 minutes pour éviter les appels répétitifs.
   */
  getServices(categorieFilter?: string): Observable<{ services: ServiceImpression[] }> {
    const now = Date.now();
    if (this._servicesCache && now - this._servicesCacheTime < this.CACHE_TTL) {
      const filtered = categorieFilter
        ? this._servicesCache.filter(s => s.categorie === categorieFilter)
        : this._servicesCache;
      return of({ services: filtered });
    }

    let params = new HttpParams().set('actif', 'true');
    return this.http.get<{ services: ServiceImpression[] }>(this.servicesUrl, { params }).pipe(
      tap(({ services }) => {
        this._servicesCache   = services;
        this._servicesCacheTime = Date.now();
      }),
      map(({ services }) => ({
        services: categorieFilter
          ? services.filter(s => s.categorie === categorieFilter)
          : services,
      })),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  /** Retourne un service par son id (depuis le cache si disponible). */
  getServiceById(id: number): ServiceImpression | undefined {
    return this._servicesCache?.find(s => s.id === id);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // CALCUL PRIX EN TEMPS RÉEL
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Calcul côté serveur du prix selon service, client, quantité et priorité.
   * Appelé depuis le formulaire de commande avec un debounce.
   */
  calculerPrix(
    serviceId: number,
    clientId:  number,
    quantite:  number,
    priorite:  string
  ): Observable<CalculPrixResult> {
    if (!serviceId || !clientId || quantite < 1) {
      return throwError(() => 'Paramètres insuffisants pour le calcul.');
    }

    const params = new HttpParams()
      .set('service_id', String(serviceId))
      .set('client_id',  String(clientId))
      .set('quantite',   String(quantite))
      .set('priorite',   priorite);

    return this.http.get<CalculPrixResult>(`${this.apiUrl}/calcul-prix`, { params }).pipe(
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // STATISTIQUES
  // ──────────────────────────────────────────────────────────────────────────

  getStats(
    periode: 'jour' | 'semaine' | 'mois' | 'annee' = 'mois'
  ): Observable<{ stats: CommandeStats; periode: string }> {
    return this.http.get<{ stats: CommandeStats; periode: string }>(
      `${this.apiUrl}/stats`,
      { params: new HttpParams().set('periode', periode) }
    ).pipe(
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // LISTE
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Charge la liste et met à jour le state global.
   * À utiliser depuis commandes-liste.component.
   */
  load(filters: CommandeFilters = {}): void {
    this._currentFilters = filters;
    this._patchState({ loading: true, error: null });

    this._buildRequest(filters).subscribe({
      next: res => {
        this._patchState({
          items:    res.data,
          total:    res.meta.total,
          page:     res.meta.current_page,
          lastPage: res.meta.last_page,
          loading:  false,
        });
      },
      error: err => {
        this._patchState({ loading: false, error: this._extractMessage(err) });
      },
    });
  }

  reload(): void {
    this.load(this._currentFilters);
  }

  /**
   * Version Observable pure (sans toucher au state global).
   * Utile pour les vues kanban ou la fiche client.
   */
  getAll(filters: CommandeFilters = {}): Observable<PaginatedResponse<Commande>> {
    return this._buildRequest(filters).pipe(
      map(res => ({
        data:  res.data,
        meta:  res.meta,
        links: { first: '', last: '', prev: null, next: null },
      }))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // DÉTAIL
  // ──────────────────────────────────────────────────────────────────────────

  getById(id: number, forceRefresh = false): Observable<{ commande: Commande }> {
    if (!forceRefresh && this._detailCache.has(id)) {
      return of({ commande: this._detailCache.get(id)! });
    }
    return this.http.get<{ commande: Commande }>(`${this.apiUrl}/${id}`).pipe(
      tap(({ commande }) => this._detailCache.set(id, commande)),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // CRÉATION
  // ──────────────────────────────────────────────────────────────────────────

  create(payload: CreateCommandeRequest): Observable<{ message: string; commande: Commande }> {
    return this.http.post<{ message: string; commande: Commande }>(this.apiUrl, payload).pipe(
      tap(({ commande }) => {
        this._detailCache.set(commande.id, commande);
        // Insérer en tête (tri par date DESC)
        this._patchState({
          items: [commande, ...this._state().items],
          total: this._state().total + 1,
        });
        this._changed$.next(commande);
      }),
      catchError(err => throwError(() => err))  // remonter brut pour les erreurs de validation
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // MISE À JOUR
  // ──────────────────────────────────────────────────────────────────────────

  update(
    id:      number,
    payload: UpdateCommandeRequest
  ): Observable<{ message: string; commande: Commande }> {
    return this.http.put<{ message: string; commande: Commande }>(
      `${this.apiUrl}/${id}`, payload
    ).pipe(
      tap(({ commande }) => {
        this._detailCache.set(id, commande);
        this._replaceInList(commande);
        this._changed$.next(commande);
      }),
      catchError(err => throwError(() => err))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // SUPPRESSION
  // ──────────────────────────────────────────────────────────────────────────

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

  // ──────────────────────────────────────────────────────────────────────────
  // CHANGEMENT DE STATUT
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Change le statut d'une commande en vérifiant côté client que
   * la transition est autorisée avant d'envoyer la requête.
   */
  changerStatut(
    id:          number,
    statut:      CommandeStatut,
    commentaire?: string
  ): Observable<{ message: string; commande: Commande }> {
    // Vérification locale de la transition (évite un aller-retour inutile)
    const cached = this._detailCache.get(id);
    if (cached && !cached.peut_transitionner_vers.includes(statut)) {
      return throwError(() =>
        `Transition vers "${statut}" non autorisée depuis "${cached.statut}".`
      );
    }

    return this.http.patch<{ message: string; commande: Commande }>(
      `${this.apiUrl}/${id}/statut`, { statut, commentaire }
    ).pipe(
      tap(({ commande }) => {
        this._detailCache.set(id, commande);
        this._replaceInList(commande);
        this._changed$.next(commande);
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PAIEMENT PARTIEL
  // ──────────────────────────────────────────────────────────────────────────

  enregistrerPaiement(
    id:     number,
    montant: number
  ): Observable<{ message: string; montant_paye: number; solde: number }> {
    if (montant <= 0) {
      return throwError(() => 'Le montant doit être supérieur à 0.');
    }

    return this.http.post<{ message: string; montant_paye: number; solde: number }>(
      `${this.apiUrl}/${id}/paiement`, { montant }
    ).pipe(
      tap(res => {
        // Mise à jour locale du cache
        const cached = this._detailCache.get(id);
        if (cached) {
          const updated = { ...cached, montant_paye: res.montant_paye, solde: res.solde };
          this._detailCache.set(id, updated);
          this._replaceInList(updated);
        }
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // UPLOAD FICHIER
  // ──────────────────────────────────────────────────────────────────────────

  uploadFichier(
    id:     number,
    fichier: File
  ): Observable<{ message: string; fichier_url: string }> {
    const form = new FormData();
    form.append('fichier', fichier);

    // Pour l'upload multipart, on ne met PAS Content-Type application/json
    // L'intercepteur injecte Authorization mais il ne faut pas écraser Content-Type
    return this.http.post<{ message: string; fichier_url: string }>(
      `${this.apiUrl}/${id}/fichier`, form
    ).pipe(
      tap(({ fichier_url }) => {
        const cached = this._detailCache.get(id);
        if (cached) {
          this._detailCache.set(id, { ...cached, fichier_path: fichier_url });
        }
      }),
      catchError(err => throwError(() => this._extractMessage(err)))
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // UTILITAIRES PUBLICS
  // ──────────────────────────────────────────────────────────────────────────

  /** Retourne une commande depuis le cache sans appel réseau (ou undefined). */
  getFromCache(id: number): Commande | undefined {
    return this._detailCache.get(id);
  }

  /** Vide tout le cache (après logout). */
  clearCache(): void {
    this._detailCache.clear();
    this._servicesCache = null;
    this._patchState({ items: [], total: 0, page: 1, lastPage: 1, error: null });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PRIVÉ
  // ──────────────────────────────────────────────────────────────────────────

  private _buildRequest(filters: CommandeFilters): Observable<ApiListResponse> {
    let params = new HttpParams();
    const entries = Object.entries(filters) as [string, any][];
    for (const [k, v] of entries) {
      if (v !== undefined && v !== null && v !== '') {
        params = params.set(k, String(v));
      }
    }
    return this.http.get<ApiListResponse>(this.apiUrl, { params });
  }

  private _replaceInList(commande: Commande): void {
    this._patchState({
      items: this._state().items.map(c => c.id === commande.id ? commande : c),
    });
  }

  private _patchState(partial: Partial<CommandeState>): void {
    this._state.update(s => ({ ...s, ...partial }));
  }

  private _extractMessage(err: HttpErrorResponse | string | any): string {
    if (typeof err === 'string') return err;
    return err?.error?.message ?? err?.message ?? 'Une erreur est survenue.';
  }
}

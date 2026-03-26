import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  BehaviorSubject, Observable,
  tap, catchError, throwError, timer, Subscription, of,
} from 'rxjs';
import {
  AuthResponse, ChangePasswordRequest,
  LoginRequest, User, UserRole,
} from '../models/user.model';
import { environment } from '../../../environments/environment';

// ── Clés localStorage ─────────────────────────────────────────────────────────
const TOKEN_KEY   = 'imprigest_token';
const USER_KEY    = 'imprigest_user';
const EXPIRES_KEY = 'imprigest_expires';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http   = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  // ── Source de vérité : signal (réactif dans les templates) ───────────────
  private readonly _user = signal<User | null>(this._loadFromStorage());

  // ── Computed publics (appelables avec () dans les templates) ─────────────
  readonly currentUser = this._user.asReadonly();

  readonly isAuthenticated = computed(
    () => !!this._user() && !!this.getToken() && !this.isTokenExpired()
  );

  /** Rôle de l'utilisateur courant — ex: auth.role() dans les templates */
  readonly role = computed<UserRole | ''>(() => this._user()?.role ?? '');

  /** Nom complet — auth.fullName() */
  readonly fullName = computed<string>(() => {
    const u = this._user();
    if (!u) return '';
    return `${u.prenom ?? ''} ${u.nom ?? ''}`.trim();
  });

  /** Initiales — auth.initiales() */
  readonly initiales = computed<string>(() =>
    this.fullName()
      .split(' ')
      .map(n => n[0] ?? '')
      .join('')
      .toUpperCase()
      .slice(0, 2)
  );

  /** Libellé du rôle en français — auth.displayRole() */
  readonly displayRole = computed<string>(() => {
    const labels: Record<string, string> = {
      administrateur: 'Administrateur',
      superviseur:    'Superviseur',
      operateur:      'Opérateur',
      caissier:       'Caissier',
      consultant:     'Consultant',
    };
    return labels[this._user()?.role ?? ''] ?? '';
  });

  // ── Compatibilité BehaviorSubject (pour le code existant) ────────────────
  private readonly _userSubject = new BehaviorSubject<User | null>(this._loadFromStorage());
  readonly currentUser$         = this._userSubject.asObservable();

  private readonly _loadingSubject = new BehaviorSubject<boolean>(false);
  readonly isLoading$              = this._loadingSubject.asObservable();

  private _refreshTimer?: Subscription;

  // ── Getter compatible ancien code ─────────────────────────────────────────
  get token(): string | null { return this.getToken(); }

  // ── Login ──────────────────────────────────────────────────────────────────
  login(credentials: LoginRequest): Observable<AuthResponse> {
    this._loadingSubject.next(true);

    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, credentials).pipe(
      tap(response => {
        this._saveSession(response);
        this._scheduleRefresh(response.expires_at);
        this._loadingSubject.next(false);
      }),
      catchError(error => {
        this._loadingSubject.next(false);
        return throwError(() => error);
      })
    );
  }

  // ── Logout ─────────────────────────────────────────────────────────────────
  logout(): Observable<void> {
    // On vide la session immédiatement (optimistic) pour que le guard
    // redirige vers login sans attendre la réponse réseau.
    this._clearSession();

    // On tente la révocation côté serveur — silencieux si ça échoue
    // (token déjà expiré, pas de réseau…)
    return this.http.post<void>(`${this.apiUrl}/logout`, {}).pipe(
      catchError(() => of(undefined as void))
    );
  }

  logoutLocal(): void {
    this._clearSession();
    this.router.navigate(['/auth/login']);
  }

  // ── Profil ─────────────────────────────────────────────────────────────────
  getMe(): Observable<{ user: User }> {
    return this.http.get<{ user: User }>(`${this.apiUrl}/me`).pipe(
      tap(({ user }) => this._applyUser(user))
    );
  }

  // ── Refresh token ──────────────────────────────────────────────────────────
  refreshToken(): Observable<any> {
    return this.http
      .post<{ access_token: string; expires_at: string }>(`${this.apiUrl}/refresh`, {})
      .pipe(
        tap(res => {
          localStorage.setItem(TOKEN_KEY,   res.access_token);
          localStorage.setItem(EXPIRES_KEY, res.expires_at);
          this._scheduleRefresh(res.expires_at);
        }),
        catchError(error => {
          this._clearSession();
          return throwError(() => error);
        })
      );
  }

  // ── Changement de mot de passe ─────────────────────────────────────────────
  changePassword(payload: ChangePasswordRequest): Observable<any> {
    return this.http.post(`${this.apiUrl}/change-password`, payload);
  }

  // ── Vérifications des droits ───────────────────────────────────────────────

  /**
   * Vérifie si l'utilisateur possède l'un des rôles donnés.
   * Compatible signature tableau ou string unique.
   *   auth.hasRole('administrateur')
   *   auth.hasRole(['administrateur', 'superviseur'])
   */
  hasRole(role: string | string[]): boolean {
    const u = this._user();
    if (!u) return false;
    const roles = Array.isArray(role) ? role : [role];
    return roles.includes(u.role);
  }

  isAdmin(): boolean {
    return this.hasRole('administrateur');
  }

  /**
   * Vérifie si le token Sanctum de l'utilisateur possède une ability.
   * Supporte le wildcard '*' (admin).
   *   auth.can('commandes:create')
   *   auth.can('orders.view')         ← notation point aussi supportée
   */
  can(ability: string): boolean {
    const u = this._user();
    if (!u) return false;
    const abilities = u.abilities ?? [];
    if (abilities.includes('*')) return true;

    // Correspondance directe
    if (abilities.includes(ability)) return true;

    // Correspondance notation point ↔ deux-points (ex: 'orders.view' ~ 'orders:view')
    const normalized = ability.replace('.', ':');
    return abilities.includes(normalized);
  }

  // ── Helpers stockage ───────────────────────────────────────────────────────

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  isTokenExpired(): boolean {
    const expiresAt = localStorage.getItem(EXPIRES_KEY);
    if (!expiresAt) return true;
    return new Date(expiresAt) <= new Date();
  }

  // ── Méthodes privées ───────────────────────────────────────────────────────

  private _saveSession(response: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY,   response.access_token);
    localStorage.setItem(USER_KEY,    JSON.stringify(response.user));
    localStorage.setItem(EXPIRES_KEY, response.expires_at);
    this._applyUser(response.user);
  }

  private _applyUser(user: User): void {
    this._user.set(user);
    this._userSubject.next(user);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  private _clearSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    this._user.set(null);
    this._userSubject.next(null);
    this._refreshTimer?.unsubscribe();
    this.router.navigate(['/auth/login']);
  }

  private _loadFromStorage(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }

  private _scheduleRefresh(expiresAt: string): void {
    this._refreshTimer?.unsubscribe();
    const delayMs = new Date(expiresAt).getTime() - Date.now() - 5 * 60 * 1000;
    if (delayMs > 0) {
      this._refreshTimer = timer(delayMs).subscribe(() => {
        this.refreshToken().subscribe();
      });
    }
  }
}

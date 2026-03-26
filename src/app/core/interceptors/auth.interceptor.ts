import {
  HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpErrorResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import {
  catchError, switchMap, throwError,
  BehaviorSubject, filter, take,
} from 'rxjs';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';

// Verrou pour éviter plusieurs refresh simultanés
let isRefreshing = false;
const refreshTokenSubject = new BehaviorSubject<string | null>(null);

export const authInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
) => {
  const auth   = inject(AuthService);
  const router = inject(Router);

  // ── Pas de token sur /auth/login ───────────────────────────────────────────
  if (req.url.includes('/auth/login')) {
    return next(req);
  }

  const token = auth.token;
  const authReq = token ? _addToken(req, token) : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {

      // ── 401 → essayer le refresh ───────────────────────────────────────────
      if (error.status === 401 && !req.url.includes('/auth/refresh')) {

        if (!isRefreshing) {
          isRefreshing = true;
          refreshTokenSubject.next(null);

          return auth.refreshToken().pipe(
            switchMap(res => {
              isRefreshing = false;
              refreshTokenSubject.next(res.access_token);
              return next(_addToken(req, res.access_token));
            }),
            catchError(refreshErr => {
              isRefreshing = false;
              auth.logoutLocal();
              return throwError(() => refreshErr);
            })
          );
        }

        // Attendre que le refresh en cours se termine
        return refreshTokenSubject.pipe(
          filter(t => t !== null),
          take(1),
          switchMap(t => next(_addToken(req, t!)))
        );
      }

      // ── 403 → page accès refusé ────────────────────────────────────────────
      if (error.status === 403) {
        router.navigate(['/403']);
      }

      return throwError(() => error);
    })
  );
};

/**
 * Ajoute le token Bearer et les headers JSON.
 * Pour les requêtes FormData (upload), on n'injecte PAS Content-Type
 * afin que le navigateur pose lui-même boundary=... sur le multipart.
 */
function _addToken(req: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  const isFormData = req.body instanceof FormData;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };

  // Ne pas forcer Content-Type sur FormData
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  return req.clone({ setHeaders: headers });
}

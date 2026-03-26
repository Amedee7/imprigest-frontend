// src/app/core/services/user.service.ts

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  User,
  CreateUserRequest,
  UpdateUserRequest,
  PaginatedResponse,
  UserRole,
} from '../models/user.model';
import { environment } from '../../../environments/environment';

export interface UserFilters {
  search?: string;
  role?: UserRole;
  actif?: boolean;
  page?: number;
  per_page?: number;
}

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http   = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/users`;

  // ─── Liste paginée ────────────────────────────────────────────────────────

  getAll(filters: UserFilters = {}): Observable<PaginatedResponse<User>> {
    let params = new HttpParams();
    if (filters.search)   params = params.set('search',   filters.search);
    if (filters.role)     params = params.set('role',     filters.role);
    if (filters.actif !== undefined) params = params.set('actif', String(filters.actif));
    if (filters.page)     params = params.set('page',     String(filters.page));
    if (filters.per_page) params = params.set('per_page', String(filters.per_page));

    return this.http.get<PaginatedResponse<User>>(this.apiUrl, { params });
  }

  // ─── Détail ───────────────────────────────────────────────────────────────

  getById(id: number): Observable<{ user: User }> {
    return this.http.get<{ user: User }>(`${this.apiUrl}/${id}`);
  }

  // ─── Création ─────────────────────────────────────────────────────────────

  create(payload: CreateUserRequest): Observable<{ message: string; user: User }> {
    return this.http.post<{ message: string; user: User }>(this.apiUrl, payload);
  }

  // ─── Mise à jour ──────────────────────────────────────────────────────────

  update(id: number, payload: UpdateUserRequest): Observable<{ message: string; user: User }> {
    return this.http.put<{ message: string; user: User }>(
      `${this.apiUrl}/${id}`,
      payload
    );
  }

  // ─── Suppression ─────────────────────────────────────────────────────────

  delete(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/${id}`);
  }

  // ─── Activation / Désactivation ──────────────────────────────────────────

  toggleActif(id: number): Observable<{ message: string; actif: boolean }> {
    return this.http.patch<{ message: string; actif: boolean }>(
      `${this.apiUrl}/${id}/toggle-actif`,
      {}
    );
  }

  // ─── Réinitialisation du mot de passe ────────────────────────────────────

  resetPassword(
    id: number,
    payload: { nouveau_password: string; nouveau_password_confirmation: string }
  ): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.apiUrl}/${id}/reset-password`,
      payload
    );
  }
}

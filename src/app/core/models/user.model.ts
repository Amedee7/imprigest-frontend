// src/app/core/models/user.model.ts

export type UserRole =
  | 'administrateur'
  | 'superviseur'
  | 'operateur'
  | 'caissier'
  | 'consultant';

export interface User {
  id: number;
  nom: string;
  prenom: string;
  nom_complet: string;
  initiales: string;
  login: string;
  email: string | null;
  telephone: string | null;
  role: UserRole;
  actif: boolean;
  derniere_connexion: string | null;
  created_at?: string;
  abilities?: string[];
}

export interface LoginRequest {
  login: string;
  password: string;
}

export interface AuthResponse {
  message: string;
  access_token: string;
  token_type: string;
  expires_at: string;
  user: User;
}

export interface ChangePasswordRequest {
  ancien_password: string;
  nouveau_password: string;
  nouveau_password_confirmation: string;
}

export interface CreateUserRequest {
  nom: string;
  prenom: string;
  login: string;
  email?: string;
  telephone?: string;
  password: string;
  password_confirmation: string;
  role: UserRole;
  actif?: boolean;
}

export interface UpdateUserRequest extends Partial<CreateUserRequest> {}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number;
    to: number;
  };
  links: {
    first: string;
    last: string;
    prev: string | null;
    next: string | null;
  };
}

// Permissions par rôle (miroir du backend)
export const ROLE_ABILITIES: Record<UserRole, string[]> = {
  administrateur: ['*'],
  superviseur: [
    'commandes:read', 'commandes:update',
    'form:read',
    'stock:read', 'stock:update',
    'rapports:read',
    'factures:read',
  ],
  operateur: [
    'commandes:read', 'commandes:create', 'commandes:update',
    'form:read', 'form:create',
    'factures:read',
  ],
  caissier: [
    'commandes:read',
    'form:read',
    'caisse:read', 'caisse:create',
    'factures:read', 'factures:create',
  ],
  consultant: [
    'rapports:read',
    'commandes:read',
    'form:read',
  ],
};

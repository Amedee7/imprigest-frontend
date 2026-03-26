import { Routes } from '@angular/router';
import { guestGuard } from './core/guards/guest.guard';
import { authGuard } from './core/guards/guards';
import { roleGuard } from './core/guards/role.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },

  // ── Publiques ─────────────────────────────────────────────────────────────
  {
    path: 'auth',
    canActivate: [guestGuard],
    children: [
      {
        path: 'login',
        loadComponent: () =>
          import('./features/auth/login/login.component').then(m => m.LoginComponent),
        title: 'Connexion — ImpriGest',
      },
      { path: '', redirectTo: 'login', pathMatch: 'full' },
    ],
  },

  // ── Protégées ─────────────────────────────────────────────────────────────
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layout/main-layout/main-layout.component').then(m => m.MainLayoutComponent),
    children: [

      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard/dashboard.component').then(m => m.DashboardComponent),
        title: 'Tableau de bord — ImpriGest',
      },

      {
        path: 'commandes',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'superviseur', 'operateur', 'caissier'] },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/commandes/liste/commandes-liste/commandes-liste.component').then(m => m.CommandesListeComponent),
          },
          {
            path: 'nouvelle',
            canActivate: [roleGuard],
            data: { roles: ['administrateur', 'operateur', 'caissier'] },
            loadComponent: () =>
              import('./features/commandes/form/commande-form/commande-form.component').then(m => m.CommandeFormComponent),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./features/commandes/detail/commande-detail.component').then(m => m.CommandeDetailComponent),
          },
          {
            path: ':id/modifier',
            loadComponent: () =>
              import('./features/commandes/form/commande-form/commande-form.component').then(m => m.CommandeFormComponent),
          },
        ],
      },

      {
        path: 'clients',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'superviseur', 'operateur', 'caissier'] },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/clients/liste/clients-liste/clients-liste.component').then(m => m.ClientsListeComponent),
          },
          {
            path: 'nouveau',
            loadComponent: () =>
              import('./features/clients/form/client-form.component').then(m => m.ClientFormComponent),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./features/clients/fiche/client-fiche/client-fiche.component').then(m => m.ClientFicheComponent),
          },
          {
            path: ':id/modifier',
            loadComponent: () =>
              import('./features/clients/form/client-form.component').then(m => m.ClientFormComponent),
          },
        ],
      },

      {
        path: 'caisse',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'caissier'] },
        loadComponent: () =>
          import('./features/caisse/caisse/caisse.component').then(m => m.CaisseComponent),
        title: 'Caisse — ImpriGest',
      },

      {
        path: 'factures',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'caissier', 'superviseur'] },
        loadComponent: () =>
          import('./features/factures/factures.component').then(m => m.FacturesComponent),
        title: 'Factures — ImpriGest',
      },

      {
        path: 'stock',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'superviseur'] },
        loadComponent: () =>
          import('./features/stock/stock/stock.component').then(m => m.StockComponent),
        title: 'Stock — ImpriGest',
      },

      {
        path: 'fournisseurs',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'superviseur'] },
        loadComponent: () =>
          import('./features/fournisseurs/fournisseurs.component').then(m => m.FournisseursComponent),
        title: 'Fournisseurs — ImpriGest',
      },

      {
        path: 'rapports',
        canActivate: [roleGuard],
        data: { roles: ['administrateur', 'superviseur', 'consultant'] },
        loadComponent: () =>
          import('./features/rapports/rapports/rapports.component').then(m => m.RapportsComponent),
        title: 'Rapports — ImpriGest',
      },

      {
        path: 'tarifs',
        canActivate: [roleGuard],
        data: { roles: ['administrateur'] },
        loadComponent: () =>
          import('./features/tarifs/tarifs/tarifs.component').then(m => m.TarifsComponent),
        title: 'Grille tarifaire — ImpriGest',
      },

      {
        path: 'users',
        canActivate: [roleGuard],
        data: { roles: ['administrateur'] },
        loadComponent: () =>
          import('./features/users/users/users.component').then(m => m.UsersComponent),
        title: 'Utilisateurs — ImpriGest',
      },

      {
        path: 'profil',
        loadComponent: () =>
          import('./features/profil/profil.component').then(m => m.ProfilComponent),
        title: 'Mon profil — ImpriGest',
      },

    ],
  },

  // ── Erreurs ───────────────────────────────────────────────────────────────
  {
    path: '403',
    loadComponent: () =>
      import('./shared/pages/forbidden/forbidden/forbidden.component').then(m => m.ForbiddenComponent),
    title: 'Accès refusé',
  },
  {
    path: '**',
    loadComponent: () =>
      import('./shared/pages/not-found/not-found/not-found.component').then(m => m.NotFoundComponent),
    title: 'Page introuvable',
  },
];

import { Component, computed, signal, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DatePipe, NgForOf, NgIf } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';

interface NavItem  {
  route: string;
  icon: string;
  label: string;
  permission?: string;
  roles?: string[];
  badge?: () => number;  // badge dynamique (ex: nb commandes en attente)
}
interface NavLabel { type: 'label'; label: string; }
type NavEntry = NavItem | NavLabel;

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, NgIf, NgForOf, DatePipe],
  templateUrl: './main-layout.component.html',
  styleUrl:    './main-layout.component.scss',
})
export class MainLayoutComponent {
  protected readonly auth = inject(AuthService);

  sidebarCollapsed = signal(false);
  today = new Date();

  // ── Navigation complète ImpriGest ─────────────────────────────────────────
  private readonly ALL_NAV: NavEntry[] = [
    { type: 'label', label: 'Principal' },
    {
      route: '/dashboard', icon: '📊', label: 'Tableau de bord',
    },
    {
      route: '/commandes', icon: '🖨', label: 'Commandes',
      permission: 'commandes:read',
    },
    {
      route: '/commandes/nouvelle', icon: '➕', label: 'Nouvelle commande',
      permission: 'commandes:create',
    },
    {
      route: '/clients', icon: '👥', label: 'Clients',
      permission: 'form:read',
    },
    {
      route: '/fournisseurs', icon: '👥', label: 'Fournisseurs',
      permission: 'form:read',
    },

    { type: 'label', label: 'Finance' },
    {
      route: '/caisse', icon: '💰', label: 'Caisse du jour',
      permission: 'caisse:read',
    },
    {
      route: '/factures', icon: '🧾', label: 'Factures',
      permission: 'factures:read',
    },

    { type: 'label', label: 'Gestion' },
    {
      route: '/stock', icon: '📦', label: 'Stock',
      permission: 'stock:read',
    },
    {
      route: '/tarifs', icon: '🏷', label: 'Grille tarifaire',
      roles: ['administrateur'],
    },
    {
      route: '/rapports', icon: '📈', label: 'Rapports',
      permission: 'rapports:read',
    },

    { type: 'label', label: 'Administration' },
    {
      route: '/users', icon: '🔑', label: 'Utilisateurs',
      roles: ['administrateur'],
    },
    {
      route: '/profil', icon: '👤', label: 'Mon profil',
    },
  ];

  // computed() — filtré selon les droits de l'utilisateur connecté
  navItems = computed((): NavEntry[] => {
    const result: NavEntry[] = [];
    let pendingLabel: NavLabel | null = null;

    for (const entry of this.ALL_NAV) {
      if ('type' in entry) {
        pendingLabel = entry;
        continue;
      }

      // Filtre par rôle
      if (entry.roles?.length && !entry.roles.includes(this.auth.role())) {
        continue;
      }
      // Filtre par permission (ability)
      if (entry.permission && !this.auth.can(entry.permission)) {
        continue;
      }

      // Ajouter le label section seulement si au moins un item suit
      if (pendingLabel) {
        result.push(pendingLabel);
        pendingLabel = null;
      }
      result.push(entry);
    }
    return result;
  });

  isLabel(e: NavEntry): e is NavLabel {
    return 'type' in e;
  }

  displayRole(): string {
    return this.auth.displayRole();
  }

  initials(): string {
    return this.auth.initiales();
  }

  displayName(): string {
    return this.auth.fullName();
  }

  onLogout(): void {
    // logout() vide la session immédiatement et tente la révocation serveur
    this.auth.logout().subscribe();
  }
}

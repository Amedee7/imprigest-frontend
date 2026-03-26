// ── Types primitifs ────────────────────────────────────────────────────────────

export type ClientType    = 'particulier' | 'entreprise' | 'institution';
export type ModePaiement  = 'especes' | 'orange_money' | 'moov_money' | 'virement' | 'cheque';

// ── Entités ────────────────────────────────────────────────────────────────────

export interface NoteClient {
  id:         number;
  contenu:    string;
  created_at: string;
  auteur:     string | null;
}

export interface Client {
  id:                    number;
  type:                  ClientType;
  nom:                   string;
  prenom:                string | null;
  denomination:          string | null;
  /** Calculé par le backend : "Koné Ibrahima" ou "Mairie de Ouagadougou" */
  nom_complet:           string;
  /** Deux lettres majuscules pour l'avatar */
  initiales:             string;
  telephone:             string;
  telephone2:            string | null;
  email:                 string | null;
  adresse:               string | null;
  ville:                 string | null;
  pays:                  string | null;
  nif:                   string | null;
  rccm:                  string | null;
  /** Pourcentage de remise (0–100) */
  remise:                number;
  mode_paiement_prefere: ModePaiement;
  /** Délai de paiement en jours (0 = paiement immédiat) */
  delai_paiement:        number;
  /** Dénormalisé — mis à jour par l'observer Laravel après chaque commande */
  nb_commandes:          number;
  ca_total:              number;
  derniere_commande_at:  string | null;
  actif:                 boolean;
  notes:                 string | null;
  created_at:            string;
  updated_at:            string;
  /** Chargé conditionnellement (whenLoaded dans la resource) */
  created_by?:           { id: number; nom_complet: string };
  notes_clients?:        NoteClient[];
}

// ── Requêtes ───────────────────────────────────────────────────────────────────

export interface CreateClientRequest {
  type:                   ClientType;
  nom:                    string;
  prenom?:                string;
  denomination?:          string;
  telephone:              string;
  telephone2?:            string;
  email?:                 string;
  adresse?:               string;
  ville?:                 string;
  pays?:                  string;
  nif?:                   string;
  rccm?:                  string;
  remise?:                number;
  mode_paiement_prefere?: ModePaiement;
  delai_paiement?:        number;
  notes?:                 string;
  actif?:                 boolean;
}

export type UpdateClientRequest = Partial<CreateClientRequest>;

// ── Filtres ────────────────────────────────────────────────────────────────────

export interface ClientFilters {
  search?:   string;
  type?:     ClientType;
  actif?:    boolean;
  sort_by?:  'nom' | 'created_at' | 'nb_commandes' | 'ca_total' | 'derniere_commande_at';
  sort_dir?: 'asc' | 'desc';
  page?:     number;
  per_page?: number;
}

// ── Résultat autocomplete ──────────────────────────────────────────────────────

export interface ClientSearchResult {
  id:          number;
  nom_complet: string;
  initiales:   string;
  type:        ClientType;
  telephone:   string;
  remise:      number;
}

// ── Résumé embarqué dans Commande ─────────────────────────────────────────────
// (sous-ensemble retourné par CommandeResource côté Laravel)

export interface ClientResume {
  id:          number;
  nom_complet: string;
  initiales:   string;
  type:        ClientType;
  telephone:   string;
  remise:      number;
}

// ── Labels ─────────────────────────────────────────────────────────────────────

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  particulier: 'Particulier',
  entreprise:  'Entreprise',
  institution: 'Institution',
};

export const CLIENT_TYPE_COLORS: Record<ClientType, { bg: string; text: string }> = {
  particulier: { bg: '#E6F1FB', text: '#0C447C' },
  entreprise:  { bg: '#EAF3DE', text: '#27500A' },
  institution: { bg: '#FAEEDA', text: '#633806' },
};

export const MODE_PAIEMENT_LABELS: Record<ModePaiement, string> = {
  especes:      'Espèces',
  orange_money: 'Orange Money',
  moov_money:   'Moov Money',
  virement:     'Virement bancaire',
  cheque:       'Chèque',
};

export const MODE_PAIEMENT_ICONS: Record<ModePaiement, string> = {
  especes:      '💵',
  orange_money: '📱',
  moov_money:   '📱',
  virement:     '🏦',
  cheque:       '📝',
};

// ── Type guards ────────────────────────────────────────────────────────────────

export function isEntreprise(c: Client | ClientResume): boolean {
  return c.type === 'entreprise';
}

export function isInstitution(c: Client | ClientResume): boolean {
  return c.type === 'institution';
}

export function isParticulier(c: Client | ClientResume): boolean {
  return c.type === 'particulier';
}

// ── Helpers de formatage ───────────────────────────────────────────────────────

/**
 * Retourne le label du type avec icône.
 *   clientTypeIcon('entreprise') → '🏢 Entreprise'
 */
export function clientTypeIcon(type: ClientType): string {
  const icons: Record<ClientType, string> = {
    particulier: '👤',
    entreprise:  '🏢',
    institution: '🏛',
  };
  return `${icons[type]} ${CLIENT_TYPE_LABELS[type]}`;
}

/**
 * Formate le CA total pour l'affichage.
 *   formatCa(892000) → '892 000 F'
 *   formatCa(1500000) → '1,5 M F'
 */
export function formatCa(montant: number): string {
  if (montant >= 1_000_000) {
    return `${(montant / 1_000_000).toFixed(1).replace('.', ',')} M F`;
  }
  if (montant >= 1_000) {
    return `${Math.round(montant).toLocaleString('fr-FR')} F`;
  }
  return `${montant} F`;
}

/**
 * Retourne les initiales depuis un nom complet.
 * Fallback si le backend ne les renvoie pas.
 */
export function computeInitiales(nomComplet: string): string {
  return nomComplet
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(n => n[0].toUpperCase())
    .join('');
}

/**
 * Retourne true si le client a un solde impayé potentiel.
 * (Approximation — le solde exact est dans les factures.)
 */
export function clientHasCredit(client: Client): boolean {
  return client.delai_paiement > 0;
}

// ── Valeurs par défaut ─────────────────────────────────────────────────────────

export const DEFAULT_CREATE_CLIENT: CreateClientRequest = {
  type:                   'particulier',
  nom:                    '',
  telephone:              '',
  remise:                 0,
  mode_paiement_prefere: 'especes',
  delai_paiement:         0,
  ville:                  'Ouagadougou',
  pays:                   'Burkina Faso',
  actif:                  true,
};

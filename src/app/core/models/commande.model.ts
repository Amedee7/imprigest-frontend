// isolatedModules exige "export type" pour les ré-exports de types.
export type { ClientResume } from './client.model';
import type { ClientResume } from './client.model';

// ── Types primitifs ────────────────────────────────────────────────────────────

export type CommandeStatut =
  | 'brouillon'
  | 'en_attente'
  | 'en_cours'
  | 'termine'
  | 'livre'
  | 'annule';

export type CommandePriorite  = 'normale' | 'urgente' | 'express';
export type CommandeFormat    = 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'personnalise';
export type CommandeCouleur   = 'nb' | 'couleur';
export type CommandeRectoVerso = 'recto' | 'recto_verso';

export type ServiceCategorie =
  | 'impression'
  | 'photocopie'
  | 'saisie'
  | 'calligraphie'
  | 'recus_carnets'
  | 'reliure'
  | 'plastification'
  | 'autre';

// ── Service / Tarif ────────────────────────────────────────────────────────────

export interface TarifDegressif {
  id:            number;
  qte_min:       number;
  qte_max:       number | null;
  prix_unitaire: number;
}

export interface ServiceImpression {
  id:                number;
  nom:               string;
  categorie:         ServiceCategorie;
  unite:             string;
  prix_unitaire:     number;
  actif:             boolean;
  description:       string | null;
  tarifs_degressifs: TarifDegressif[];
}

/**
 * Interface représentant une ligne de commande
 */
export interface CommandeLigne {
  // Identifiants
  id?: number;
  commande_id?: number;
  ordre?: number;

  // Service configuré
  service_id?: number | null;
  service?: {
    id: number;
    nom: string;
    unite: string;
    categorie: string;
  };

  // Service libre
  prix_unitaire_libre?: number | null;
  libelle_libre?: string | null;

  // Informations affichées
  libelle: string;
  unite?: string;

  // Options d'impression
  format: string;
  format_custom?: string | null;
  couleur: 'nb' | 'couleur';
  recto_verso: 'recto' | 'recto_verso';

  // Quantités et prix
  quantite: number;
  nb_pages?: number;
  prix_unitaire: number;
  montant_ht: number;

  // Instructions
  instructions?: string | null;

  // Timestamps
  created_at?: string;
  updated_at?: string;
}

// ── Sous-modèles embarqués ─────────────────────────────────────────────────────

// ClientResume est ré-exporté depuis client.model (voir l'export en haut du fichier)

/** Résumé service retourné dans CommandeResource */
export interface ServiceResume {
  id:        number;
  nom:       string;
  categorie: ServiceCategorie;
  unite:     string;
}

/** Résumé opérateur retourné dans CommandeResource */
export interface OperateurResume {
  id:          number;
  nom_complet: string;
  initiales:   string;
}

/** Entrée d'historique de statut */
export interface StatutLog {
  id:            number;
  statut_avant:  CommandeStatut | null;
  statut_apres:  CommandeStatut;
  commentaire:   string | null;
  user:          string | null;
  created_at:    string;
}

// ── Entité principale ──────────────────────────────────────────────────────────

export interface Commande {
  id:                      number;
  numero:                  string;
  statut:                  CommandeStatut;
  /** Calculé par le backend via $append */
  statut_label:            string;
  est_en_retard:           boolean;
  peut_transitionner_vers: CommandeStatut[];

  client:    ClientResume;
  service?:  ServiceResume;
  operateur?: OperateurResume;

  format:        CommandeFormat;
  format_custom: string | null;
  couleur:       CommandeCouleur;
  recto_verso:   CommandeRectoVerso;
  quantite:      number;
  nb_pages:      number;
  instructions:  string | null;
  fichier_path:  string | null;

  prix_unitaire:       number;
  remise:              number;
  priorite:            CommandePriorite;
  supplement_priorite: number;
  montant_ht:          number;
  montant_remise:      number;
  montant_total:       number;
  montant_paye:        number;
  solde:               number;

  date_livraison_souhaitee: string | null;
  date_livraison_reelle:    string | null;
  /** Visible uniquement par admin/superviseur */
  notes_internes?:          string | null;
  created_at:               string;
  updated_at:               string;

  statut_logs?: StatutLog[];
  lignes:     CommandeLigne[];
}

// ── Requêtes ───────────────────────────────────────────────────────────────────

export interface CreateCommandeRequest {
  client_id:                 number;
  service_id:                number;
  format:                    CommandeFormat;
  format_custom?:            string;
  couleur:                   CommandeCouleur;
  recto_verso:               CommandeRectoVerso;
  quantite:                  number;
  nb_pages?:                 number;
  instructions?:             string;
  priorite:                  CommandePriorite;
  date_livraison_souhaitee?: string;
  avance?:                   number;
  notes_internes?:           string;
  statut?:                   'brouillon' | 'en_attente';
}

export interface UpdateCommandeRequest
  extends Partial<Omit<CreateCommandeRequest, 'client_id' | 'avance' | 'statut'>> {}

// ── Filtres ────────────────────────────────────────────────────────────────────

export interface CommandeFilters {
  search?:     string;
  /** Un statut ou plusieurs séparés par virgule : "en_attente,en_cours" */
  statut?:     string;
  client_id?:  number;
  service_id?: number;
  priorite?:   CommandePriorite;
  en_retard?:  boolean;
  date_debut?: string;
  date_fin?:   string;
  sort_by?:    'created_at' | 'date_livraison_souhaitee' | 'montant_total' | 'numero' | 'statut';
  sort_dir?:   'asc' | 'desc';
  page?:       number;
  per_page?:   number;
}

// ── Résultats de calcul ────────────────────────────────────────────────────────

export interface CalculPrix {
  prix_unitaire:       number;
  supplement_priorite: number;
  montant_ht:          number;
  montant_remise:      number;
  montant_total:       number;
}

export interface CalculPrixResult {
  calcul:  CalculPrix;
  remise:  number;
  service: { unite: string; nom: string };
}

// ── Statistiques ───────────────────────────────────────────────────────────────

export interface CommandeStats {
  ca_total:       number;
  nb_commandes:   number;
  nb_en_attente:  number;
  nb_en_cours:    number;
  nb_en_retard:   number;
  montant_impaye: number;
  par_statut:     Partial<Record<CommandeStatut, number>>;
  par_service:    { service: string; nb: number; ca: number }[];
}

// ── Labels ─────────────────────────────────────────────────────────────────────

export const STATUT_LABELS: Record<CommandeStatut, string> = {
  brouillon:  'Brouillon',
  en_attente: 'En attente',
  en_cours:   'En cours',
  termine:    'Terminé',
  livre:      'Livré',
  annule:     'Annulé',
};

export const STATUT_BADGE: Record<CommandeStatut, { bg: string; text: string }> = {
  brouillon:  { bg: '#F4F7FA', text: '#555'    },
  en_attente: { bg: '#FAEEDA', text: '#633806' },
  en_cours:   { bg: '#E6F1FB', text: '#0C447C' },
  termine:    { bg: '#EAF3DE', text: '#27500A' },
  livre:      { bg: '#E1F5EE', text: '#085041' },
  annule:     { bg: '#FCEBEB', text: '#791F1F' },
};

export const PRIORITE_LABELS: Record<CommandePriorite, string> = {
  normale: 'Normale',
  urgente: 'Urgente (+20%)',
  express: 'Express (+50%)',
};

export const PRIORITE_SUPPLEMENT: Record<CommandePriorite, number> = {
  normale: 0,
  urgente: 20,
  express: 50,
};

export const PRIORITE_BADGE: Record<CommandePriorite, { bg: string; text: string }> = {
  normale: { bg: '#F4F7FA', text: '#555'    },
  urgente: { bg: '#FAEEDA', text: '#633806' },
  express: { bg: '#FCEBEB', text: '#791F1F' },
};

export const FORMAT_LABELS: Record<CommandeFormat, string> = {
  A0:          'A0 (84 × 119 cm)',
  A1:          'A1 (59 × 84 cm)',
  A2:          'A2 (42 × 59 cm)',
  A3:          'A3 (29,7 × 42 cm)',
  A4:          'A4 (21 × 29,7 cm)',
  A5:          'A5 (14,8 × 21 cm)',
  personnalise: 'Format personnalisé',
};

export const SERVICE_CATEGORIE_LABELS: Record<ServiceCategorie, string> = {
  impression:     'Impression',
  photocopie:     'Photocopie',
  saisie:         'Saisie / Traitement',
  calligraphie:   'Calligraphie',
  recus_carnets:  'Reçus / Carnets',
  reliure:        'Reliure',
  plastification: 'Plastification',
  autre:          'Autre',
};

export const SERVICE_CATEGORIE_ICONS: Record<ServiceCategorie, string> = {
  impression:     '🖨',
  photocopie:     '📄',
  saisie:         '⌨',
  calligraphie:   '✍',
  recus_carnets:  '📒',
  reliure:        '📚',
  plastification: '🗂',
  autre:          '➕',
};

// ── Transitions de statut autorisées (miroir du backend) ──────────────────────

export const STATUT_TRANSITIONS: Record<CommandeStatut, CommandeStatut[]> = {
  brouillon:  ['en_attente', 'annule'],
  en_attente: ['en_cours',   'annule'],
  en_cours:   ['termine',    'en_attente', 'annule'],
  termine:    ['livre',      'en_cours'],
  livre:      [],
  annule:     ['en_attente'],
};

// ── Type guards ────────────────────────────────────────────────────────────────

export function estSoldee(c: Commande): boolean {
  return c.solde === 0;
}

export function estTerminee(c: Commande): boolean {
  return c.statut === 'livre' || c.statut === 'termine';
}

export function estModifiable(c: Commande): boolean {
  return !['livre', 'annule'].includes(c.statut);
}

export function peutTransitionner(c: Commande, vers: CommandeStatut): boolean {
  return c.peut_transitionner_vers.includes(vers);
}

// ── Helpers de formatage ───────────────────────────────────────────────────────

/**
 * Formate un montant FCFA.
 *   formatMontant(15000)  → '15 000 F'
 *   formatMontant(892500) → '892 500 F'
 */
export function formatMontant(montant: number): string {
  return `${Math.round(montant).toLocaleString('fr-FR')} F`;
}

/**
 * Retourne le détail de la prestation sur une ligne.
 *   prestationDetail(cmd) → 'A4 · N&B · Recto · ×500'
 */
export function prestationDetail(c: Commande): string {
  const format   = c.format === 'personnalise' ? (c.format_custom ?? 'Perso') : c.format;
  const couleur  = c.couleur === 'nb' ? 'N&B' : 'Couleur';
  const rv       = c.recto_verso === 'recto_verso' ? 'Recto-verso' : 'Recto';
  return `${format} · ${couleur} · ${rv} · ×${c.quantite.toLocaleString('fr-FR')}`;
}

/**
 * Calcule le supplément de priorité côté client (pour le récapitulatif).
 *   supplementAmount(10000, 'urgente') → 2000
 */
export function supplementAmount(base: number, priorite: CommandePriorite): number {
  return Math.round(base * PRIORITE_SUPPLEMENT[priorite] / 100);
}

// ── Valeurs par défaut formulaire ──────────────────────────────────────────────

export const DEFAULT_CREATE_COMMANDE: Partial<CreateCommandeRequest> = {
  format:     'A4',
  couleur:    'nb',
  recto_verso: 'recto',
  quantite:   1,
  nb_pages:   1,
  priorite:   'normale',
  statut:     'en_attente',
};

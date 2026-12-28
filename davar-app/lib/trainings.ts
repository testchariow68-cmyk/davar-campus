/**
 * Catalogue de référence : il est importé dans la table `trainings` de Turso
 * (voir `scripts/production-ops.mjs catalog`), qui reste la source de vérité.
 *
 * Décision du propriétaire (6 octobre 2026) : les formations publiées sont
 * vendues par la page DAVAR `/achat/<identifiant>`, avec FedaPay comme voie
 * active. Le prix, la devise et l'identifiant de formation sont relus côté
 * serveur ; la page externe n'a besoin d'aucun secret.
 *
 * Les champs Chariow ci-dessous restent uniquement pour relire l'historique et
 * migrer d'anciennes ventes. Chariow n'est pas requis pour publier une nouvelle
 * formation et aucun chemin de paiement actif ne dépend de lui.
 *
 * PRIX (propriétaire, 6 octobre 2026) : 39 900 FCFA. La page publique DAVAR
 * affiche le prix relu par le serveur ; le navigateur ne peut pas le choisir.
 */
export interface Training {
  id: string;
  code: string;
  abbr: string; // abréviation officielle (figure sur les certificats)
  title: string;
  desc: string;
  mono: string;
  hue: number;
  hours: number;
  price: number; // FCFA net
  level: string;
  /** Ancien lien Chariow, conservé pour les reprises historiques uniquement. */
  chariowUrl?: string;
}

export const TRAININGS: Training[] = [
  {
    id: "t-orateur",
    code: "OR-101",
    abbr: "ORA",
    title: "Devenir un excellent orateur",
    desc: "La formation signature DAVAR : vaincre le trac, structurer un discours, captiver n'importe quel auditoire.",
    mono: "OR",
    hue: 268,
    hours: 12,
    price: 39900,
    level: "Tous niveaux",
    chariowUrl: "https://d-ueo.mychariow.co/prd_6wx1czzp/checkout",
  },
];

/** Coaching personnel — réservation externe séparée des ventes FedaPay de formations. */
export const COACHING_BOOKING_URL = "https://d-ueo.mychariow.co/prd_ma8xximn/booking";

/** Intégrations Google Apps Script (modifiables dans le dashboard admin). */
export const APPS_SCRIPT = {
  mailUrl:
    "https://script.google.com/macros/s/AKfycbzCZv3WlIplI_QDlvNEDnQ4t5K7bVIdnFMcXhQb6KWQlNbImfOb1-fgQ1cuJFHHOb_G3Q/exec",
  certUrl:
    "https://script.google.com/macros/s/AKfycbyQ3KuAXQHjPliEMCWjq_seH1enje5G3Jv1P2Y3wUVLSwhTvLhH1RslpZGqwRYigfBX/exec",
};

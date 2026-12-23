/**
 * Pays utilisés par le sélecteur du campus.
 *
 * Cette liste est partagée par le navigateur et le serveur : l'écran peut
 * afficher exactement le même indicatif que celui utilisé pour contrôler un
 * numéro et le serveur n'enregistre pas un pays que le sélecteur ne connaît
 * pas. Le nom reste la valeur historique stockée dans `users.country`.
 */
export type Pays = Readonly<{
  code: string;
  nom: string;
  indicatif: string;
  drapeau: string;
  minimum: number;
  maximum: number;
  /** Le fournisseur peut proposer du mobile money en plus de la carte. */
  mobileMoney: boolean;
}>;

/** Pays et formats repris de `reference/prototype-campus/js/data.js`. */
export const PAYS: readonly Pays[] = [
  { code: 'CI', nom: 'Côte d’Ivoire', indicatif: '+225', drapeau: '🇨🇮', minimum: 10, maximum: 10, mobileMoney: true },
  { code: 'SN', nom: 'Sénégal', indicatif: '+221', drapeau: '🇸🇳', minimum: 9, maximum: 9, mobileMoney: true },
  { code: 'ML', nom: 'Mali', indicatif: '+223', drapeau: '🇲🇱', minimum: 8, maximum: 8, mobileMoney: true },
  { code: 'BF', nom: 'Burkina Faso', indicatif: '+226', drapeau: '🇧🇫', minimum: 8, maximum: 8, mobileMoney: true },
  { code: 'BJ', nom: 'Bénin', indicatif: '+229', drapeau: '🇧🇯', minimum: 8, maximum: 8, mobileMoney: true },
  { code: 'TG', nom: 'Togo', indicatif: '+228', drapeau: '🇹🇬', minimum: 8, maximum: 8, mobileMoney: true },
  { code: 'NE', nom: 'Niger', indicatif: '+227', drapeau: '🇳🇪', minimum: 8, maximum: 8, mobileMoney: true },
  { code: 'GW', nom: 'Guinée-Bissau', indicatif: '+245', drapeau: '🇬🇼', minimum: 7, maximum: 9, mobileMoney: true },
  { code: 'GN', nom: 'Guinée', indicatif: '+224', drapeau: '🇬🇳', minimum: 8, maximum: 9, mobileMoney: true },
  { code: 'GH', nom: 'Ghana', indicatif: '+233', drapeau: '🇬🇭', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'CM', nom: 'Cameroun', indicatif: '+237', drapeau: '🇨🇲', minimum: 8, maximum: 9, mobileMoney: true },
  { code: 'GA', nom: 'Gabon', indicatif: '+241', drapeau: '🇬🇦', minimum: 7, maximum: 8, mobileMoney: true },
  { code: 'CG', nom: 'Congo-Brazzaville', indicatif: '+242', drapeau: '🇨🇬', minimum: 9, maximum: 9, mobileMoney: true },
  { code: 'CD', nom: 'RDC', indicatif: '+243', drapeau: '🇨🇩', minimum: 7, maximum: 9, mobileMoney: false },
  { code: 'TD', nom: 'Tchad', indicatif: '+235', drapeau: '🇹🇩', minimum: 8, maximum: 8, mobileMoney: false },
  { code: 'CF', nom: 'Centrafrique', indicatif: '+236', drapeau: '🇨🇫', minimum: 8, maximum: 8, mobileMoney: false },
  { code: 'MR', nom: 'Mauritanie', indicatif: '+222', drapeau: '🇲🇷', minimum: 8, maximum: 8, mobileMoney: false },
  { code: 'MA', nom: 'Maroc', indicatif: '+212', drapeau: '🇲🇦', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'DZ', nom: 'Algérie', indicatif: '+213', drapeau: '🇩🇿', minimum: 8, maximum: 9, mobileMoney: false },
  { code: 'TN', nom: 'Tunisie', indicatif: '+216', drapeau: '🇹🇳', minimum: 8, maximum: 8, mobileMoney: false },
  { code: 'EG', nom: 'Égypte', indicatif: '+20', drapeau: '🇪🇬', minimum: 9, maximum: 10, mobileMoney: false },
  { code: 'NG', nom: 'Nigéria', indicatif: '+234', drapeau: '🇳🇬', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'ZA', nom: 'Afrique du Sud', indicatif: '+27', drapeau: '🇿🇦', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'RW', nom: 'Rwanda', indicatif: '+250', drapeau: '🇷🇼', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'KE', nom: 'Kenya', indicatif: '+254', drapeau: '🇰🇪', minimum: 9, maximum: 10, mobileMoney: false },
  { code: 'FR', nom: 'France', indicatif: '+33', drapeau: '🇫🇷', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'BE', nom: 'Belgique', indicatif: '+32', drapeau: '🇧🇪', minimum: 8, maximum: 9, mobileMoney: false },
  { code: 'CH', nom: 'Suisse', indicatif: '+41', drapeau: '🇨🇭', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'LU', nom: 'Luxembourg', indicatif: '+352', drapeau: '🇱🇺', minimum: 6, maximum: 9, mobileMoney: false },
  { code: 'CA', nom: 'Canada', indicatif: '+1', drapeau: '🇨🇦', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'US', nom: 'États-Unis', indicatif: '+1', drapeau: '🇺🇸', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'GB', nom: 'Royaume-Uni', indicatif: '+44', drapeau: '🇬🇧', minimum: 9, maximum: 10, mobileMoney: false },
  { code: 'DE', nom: 'Allemagne', indicatif: '+49', drapeau: '🇩🇪', minimum: 9, maximum: 12, mobileMoney: false },
  { code: 'ES', nom: 'Espagne', indicatif: '+34', drapeau: '🇪🇸', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'PT', nom: 'Portugal', indicatif: '+351', drapeau: '🇵🇹', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'IT', nom: 'Italie', indicatif: '+39', drapeau: '🇮🇹', minimum: 9, maximum: 11, mobileMoney: false },
  { code: 'NL', nom: 'Pays-Bas', indicatif: '+31', drapeau: '🇳🇱', minimum: 9, maximum: 9, mobileMoney: false },
  { code: 'HT', nom: 'Haïti', indicatif: '+509', drapeau: '🇭🇹', minimum: 8, maximum: 8, mobileMoney: false },
  { code: 'LB', nom: 'Liban', indicatif: '+961', drapeau: '🇱🇧', minimum: 7, maximum: 8, mobileMoney: false },
  { code: 'AE', nom: 'Émirats arabes unis', indicatif: '+971', drapeau: '🇦🇪', minimum: 8, maximum: 9, mobileMoney: false },
  { code: 'CN', nom: 'Chine', indicatif: '+86', drapeau: '🇨🇳', minimum: 9, maximum: 11, mobileMoney: false },
  { code: 'IN', nom: 'Inde', indicatif: '+91', drapeau: '🇮🇳', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'JP', nom: 'Japon', indicatif: '+81', drapeau: '🇯🇵', minimum: 9, maximum: 10, mobileMoney: false },
  { code: 'BR', nom: 'Brésil', indicatif: '+55', drapeau: '🇧🇷', minimum: 10, maximum: 11, mobileMoney: false },
  { code: 'TR', nom: 'Turquie', indicatif: '+90', drapeau: '🇹🇷', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'RU', nom: 'Russie', indicatif: '+7', drapeau: '🇷🇺', minimum: 10, maximum: 10, mobileMoney: false },
  { code: 'XX', nom: 'Autre pays', indicatif: '', drapeau: '🌍', minimum: 7, maximum: 15, mobileMoney: false },
];

export function paysParNom(nom: string | null | undefined): Pays | null {
  const valeur = typeof nom === 'string' ? nom.trim().replace(/'/g, '’') : '';
  return PAYS.find((pays) => pays.nom === valeur) ?? null;
}

export function texteRecherche(valeur: string): string {
  return valeur
    .toLocaleLowerCase('fr-FR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Retire l'indicatif international lorsqu'il a été saisi avec + ou 00, puis
 * garde les zéros nationaux. C'est volontairement la même règle que le
 * prototype, pas une tentative de normaliser tous les formats téléphoniques.
 */
export function chiffresNationaux(telephone: string, pays: Pays | null): string {
  let valeur = String(telephone ?? '').trim();
  const indicatif = pays?.indicatif ?? '';
  const chiffres = valeur.replace(/[^0-9]/g, '');
  if (indicatif && valeur.startsWith(indicatif)) {
    valeur = valeur.slice(indicatif.length);
  } else if (indicatif && chiffres.startsWith(`00${indicatif.slice(1)}`)) {
    valeur = chiffres.slice(1 + indicatif.length);
  }
  return valeur.replace(/[^0-9]/g, '');
}

export function telephoneValidePourPays(pays: Pays | null, telephone: string): boolean {
  if (!pays) return false;
  const longueur = chiffresNationaux(telephone, pays).length;
  return longueur >= pays.minimum && longueur <= pays.maximum;
}

export function paysAutorise(nom: string): boolean {
  return nom.trim() === '' || paysParNom(nom) !== null;
}

/** Options transmises à Flutterwave : la carte reste disponible partout. */
export function optionsPaiementPourPays(nom: string | null | undefined): string {
  const pays = paysParNom(nom);
  // Sans pays encore choisi, conserver le guichet historique le plus large.
  if (!pays) return 'card, mobilemoneyfranco';
  return pays.mobileMoney ? 'card, mobilemoneyfranco' : 'card';
}

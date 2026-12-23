/**
 * PROFIL & PARAMÈTRES — ce que chaque personne règle pour elle-même.
 *
 * Le prototype (vProfile) donne à l'étudiant : son nom (21 caractères au plus,
 * « Ce nom apparaît sur vos certificats »), sa photo, le thème, l'interrupteur
 * des notifications, et le changement de code secret. Ces choix suivent la
 * personne d'un appareil à l'autre : ils vivent donc en base (`user_prefs`),
 * pas dans le navigateur.
 *
 * Le code secret n'est JAMAIS stocké, et jamais transmis : le navigateur dérive
 * une clé (PBKDF2 600 000 itérations) et n'envoie que le résultat. Changer de
 * code secret revient donc à vérifier l'ancienne clé dérivée, puis à poser la
 * nouvelle — exactement le même mécanisme que la connexion.
 */
import { hashClientVerifier, hashToken, isClientVerifier, newToken, verifyClientVerifier, type Db } from './auth-core.ts';
import { paysAutorise, paysParNom, telephoneValidePourPays } from '../countries.ts';

export const LONGUEUR_NOM_MIN = 2;
export const LONGUEUR_NOM_MAX = 21;

/** Clés de préférences reconnues. Toute autre clé est refusée : pas de fourre-tout. */
export const PREFERENCES = ['notifications.actives', 'affichage.echelle', 'photo.cle', 'formation.active'] as const;
export type ClePreference = (typeof PREFERENCES)[number];

/** Échelles d'affichage proposées — celles du prototype : 90, 100, 110, 125 %. */
export const ECHELLES = [0.9, 1, 1.1, 1.25] as const;

/** Le lien de sécurité reste utilisable pendant 24 heures, une seule fois. */
export const DUREE_ANNULATION_CODE_MS = 24 * 60 * 60 * 1000;

export type Preferences = {
  /** Interrupteur « Notifications » du profil. Activé tant que rien n'a été refusé. */
  notifications: boolean;
  /** Taille d'affichage choisie (1 = taille normale). */
  echelle: number;
  /** Clé de la photo de profil dans le stockage, si elle a été déposée. */
  photoCle: string | null;
  /** Formation acquise choisie par l'étudiant comme formation active. */
  formationActiveId: string | null;
};

export type Profil = {
  id: string;
  nom: string;
  email: string;
  role: string;
  membreDepuisMs: number;
  /** Téléphone du compte : celui du paiement et du rappel. Vide tant qu'il n'est pas donné. */
  telephone: string;
  /** Pays du compte : il décide de la passerelle d'encaissement proposée. */
  pays: string;
  preferences: Preferences;
};

function texte(valeur: unknown): string | null {
  return typeof valeur === 'string' && valeur.length > 0 ? valeur : null;
}

function entier(valeur: unknown): number | null {
  if (typeof valeur === 'number' && Number.isFinite(valeur)) return Math.trunc(valeur);
  if (typeof valeur === 'bigint') return Number(valeur);
  return null;
}

export const PREFERENCES_DEFAUT: Preferences = {
  notifications: true,
  echelle: 1,
  photoCle: null,
  formationActiveId: null,
};

/** Contrôle des préférences reçues du navigateur : rien d'inventé n'entre en base. */
export function analyserPreference(
  cle: string,
  valeur: string
): { ok: true; cle: ClePreference; valeur: string } | { ok: false; erreur: string } {
  if (!(PREFERENCES as readonly string[]).includes(cle)) return { ok: false, erreur: 'preference_inconnue' };
  const nommee = cle as ClePreference;
  if (nommee === 'notifications.actives') {
    if (valeur !== '0' && valeur !== '1') return { ok: false, erreur: 'valeur_invalide' };
    return { ok: true, cle: nommee, valeur };
  }
  if (nommee === 'affichage.echelle') {
    const nombre = Number(valeur);
    if (!(ECHELLES as readonly number[]).includes(nombre)) return { ok: false, erreur: 'valeur_invalide' };
    return { ok: true, cle: nommee, valeur: String(nombre) };
  }
  if (nommee === 'formation.active') {
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(valeur)) return { ok: false, erreur: 'valeur_invalide' };
    return { ok: true, cle: nommee, valeur };
  }
  // `photo.cle` ne s'écrit que par le dépôt d'une photo, jamais à la main.
  return { ok: false, erreur: 'preference_reservee' };
}

export async function lirePreferences(db: Db, userId: string): Promise<Preferences> {
  const lignes = await db.execute({
    sql: 'SELECT pref_key, pref_value FROM user_prefs WHERE user_id = ?',
    args: [userId],
  });
  const valeurs = new Map<string, string>();
  for (const ligne of lignes.rows) {
    const cle = texte(ligne.pref_key);
    const valeur = texte(ligne.pref_value);
    if (cle && valeur !== null) valeurs.set(cle, valeur);
  }
  const echelle = Number(valeurs.get('affichage.echelle'));
  const photoCle = valeurs.get('photo.cle') ?? null;
  const formationActiveId = valeurs.get('formation.active') ?? null;
  return {
    notifications: valeurs.get('notifications.actives') !== '0',
    echelle: (ECHELLES as readonly number[]).includes(echelle) ? echelle : 1,
    photoCle: photoCle && photoCle.length <= 300 ? photoCle : null,
    formationActiveId:
      formationActiveId && formationActiveId.length <= 120 && /^[A-Za-z0-9._:-]+$/.test(formationActiveId)
        ? formationActiveId
        : null,
  };
}

export async function ecrirePreference(
  db: Db,
  userId: string,
  cle: ClePreference,
  valeur: string,
  maintenant = Date.now()
): Promise<void> {
  await db.execute({
    sql: `INSERT INTO user_prefs(user_id, pref_key, pref_value, updated_at_ms) VALUES (?,?,?,?)
          ON CONFLICT(user_id, pref_key) DO UPDATE SET pref_value = excluded.pref_value,
                                                       updated_at_ms = excluded.updated_at_ms`,
    args: [userId, cle, valeur, maintenant],
  });
}

export async function supprimerPreference(db: Db, userId: string, cle: ClePreference): Promise<void> {
  await db.execute({ sql: 'DELETE FROM user_prefs WHERE user_id = ? AND pref_key = ?', args: [userId, cle] });
}

export async function lireProfil(db: Db, userId: string): Promise<Profil | null> {
  const resultat = await db.execute({
    sql: 'SELECT id, email_normalized, display_name, role, created_at_ms, phone, country FROM users WHERE id = ?',
    args: [userId],
  });
  const ligne = resultat.rows[0];
  if (!ligne) return null;
  return {
    id: texte(ligne.id) ?? userId,
    nom: texte(ligne.display_name) ?? '',
    email: texte(ligne.email_normalized) ?? '',
    role: texte(ligne.role) ?? 'student',
    membreDepuisMs: entier(ligne.created_at_ms) ?? 0,
    telephone: texte(ligne.phone) ?? '',
    pays: texte(ligne.country) ?? '',
    preferences: await lirePreferences(db, userId),
  };
}

export type ResultatNom = { ok: true; nom: string } | { ok: false; erreur: string };

/** Le nom est celui des certificats : 2 à 21 caractères, comme dans le prototype. */
export async function enregistrerNom(db: Db, userId: string, nom: string): Promise<ResultatNom> {
  const propre = (nom ?? '').trim().replace(/\s+/g, ' ');
  if (propre.length < LONGUEUR_NOM_MIN || propre.length > LONGUEUR_NOM_MAX) return { ok: false, erreur: 'nom_invalide' };
  const resultat = await db.execute({
    sql: 'UPDATE users SET display_name = ? WHERE id = ?',
    args: [propre, userId],
  });
  if (Number(resultat.rowsAffected ?? 0) !== 1) return { ok: false, erreur: 'compte_introuvable' };
  return { ok: true, nom: propre };
}

/**
 * Le téléphone : des chiffres, des espaces et le « + », puis le format du
 * pays enregistré. Un champ vide reste autorisé pour pouvoir le retirer.
 */
export async function enregistrerTelephone(
  db: Db,
  userId: string,
  telephone: string
): Promise<ResultatNom> {
  const propre = (telephone ?? '').trim().replace(/\s+/g, ' ');
  if (propre.length > 25 || (propre.length > 0 && !/^\+?[0-9 ]+$/.test(propre)))
    return { ok: false, erreur: 'telephone_invalide' };

  if (propre) {
    const profil = await db.execute({ sql: 'SELECT country FROM users WHERE id = ?', args: [userId] });
    if (!profil.rows[0]) return { ok: false, erreur: 'compte_introuvable' };
    const pays = paysParNom(typeof profil.rows[0].country === 'string' ? profil.rows[0].country : '');
    // Les anciens profils peuvent encore ne pas avoir choisi de pays : leur
    // validation historique (caractères et longueur maximale) reste possible.
    if (pays && !telephoneValidePourPays(pays, propre)) return { ok: false, erreur: 'telephone_invalide' };
  }

  const resultat = await db.execute({
    sql: 'UPDATE users SET phone = ? WHERE id = ?',
    args: [propre, userId],
  });
  if (Number(resultat.rowsAffected ?? 0) !== 1) return { ok: false, erreur: 'compte_introuvable' };
  return { ok: true, nom: propre };
}

/**
 * Le pays du compte : la valeur est canonique et sert ensuite au routage du
 * paiement. Vide = « Choisir mon pays », comme dans le prototype.
 */
export async function enregistrerPays(db: Db, userId: string, pays: string): Promise<ResultatNom> {
  const propre = (pays ?? '').trim().replace(/\s+/g, ' ');
  if (propre.length > 60 || !paysAutorise(propre)) return { ok: false, erreur: 'pays_invalide' };
  const canonique = paysParNom(propre)?.nom ?? '';
  const resultat = await db.execute({
    sql: 'UPDATE users SET country = ? WHERE id = ?',
    args: [canonique, userId],
  });
  if (Number(resultat.rowsAffected ?? 0) !== 1) return { ok: false, erreur: 'compte_introuvable' };
  return { ok: true, nom: canonique };
}

export type ResultatCode = { ok: true; rollbackToken: string } | { ok: false; erreur: string };

/**
 * Changement de code secret. L'ancien est exigé : sans lui, un appareil volé
 * laisserait changer le code et verrouiller le propriétaire du compte.
 * Toutes les AUTRES sessions sont révoquées — c'est le comportement attendu
 * après un changement de code, et le prototype le promet (« vos autres
 * appareils devront se reconnecter »).
 *
 * Le serveur garde uniquement l'empreinte du code précédent dans une ligne
 * d'annulation à usage unique. Le code en clair ne quitte jamais le navigateur.
 */
export async function changerCodeSecret(
  db: Db,
  options: {
    userId: string;
    tokenActuel: string;
    ancienVerifier: string;
    nouveauVerifier: string;
    confirmationVerifier?: string;
    maintenant?: number;
  },
  reglages: { verifierPepper?: string; verifierIterations?: number } = {}
): Promise<ResultatCode> {
  const maintenant = options.maintenant ?? Date.now();
  if (
    !isClientVerifier(options.ancienVerifier) ||
    !isClientVerifier(options.nouveauVerifier) ||
    (options.confirmationVerifier !== undefined && !isClientVerifier(options.confirmationVerifier))
  ) {
    return { ok: false, erreur: 'code_invalide' };
  }
  if (options.confirmationVerifier !== undefined && options.nouveauVerifier !== options.confirmationVerifier) {
    return { ok: false, erreur: 'code_confirmation_invalide' };
  }
  const resultat = await db.execute({
    sql: 'SELECT password_hash FROM users WHERE id = ?',
    args: [options.userId],
  });
  const stocke = texte(resultat.rows[0]?.password_hash);
  if (!stocke) return { ok: false, erreur: 'compte_introuvable' };

  const verification = await verifyClientVerifier(options.ancienVerifier, stocke, reglages);
  if (!verification.ok) return { ok: false, erreur: 'code_actuel_incorrect' };

  const nouveau = await hashClientVerifier(options.nouveauVerifier, reglages);
  const rollbackToken = newToken(32);
  const rollbackHash = await hashToken(rollbackToken);
  const tokenActuelHash = await hashToken(options.tokenActuel);

  await db.batch(
    [
      // Une nouvelle modification invalide les liens d'annulation précédents :
      // ils ne doivent jamais pouvoir ramener un code plus ancien que le dernier.
      {
        sql: 'UPDATE code_change_rollbacks SET used_at_ms = ? WHERE user_id = ? AND used_at_ms IS NULL',
        args: [maintenant, options.userId],
      },
      {
        sql: `INSERT INTO code_change_rollbacks(
                token_hash, user_id, previous_password_hash, expected_password_hash,
                created_at_ms, expires_at_ms, used_at_ms
              ) VALUES (?,?,?,?,?,?,NULL)`,
        args: [
          rollbackHash,
          options.userId,
          stocke,
          nouveau,
          maintenant,
          maintenant + DUREE_ANNULATION_CODE_MS,
        ],
      },
      {
        sql: 'UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?',
        args: [nouveau, options.userId, stocke],
      },
      // Le bon jeton est son empreinte SHA-256, comme dans toute la gestion de
      // session. L'appareil courant reste connecté ; les autres sont fermés.
      {
        sql: 'DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (?, ?)',
        // Les sessions récentes stockent le SHA-256 du cookie. La seconde
        // valeur conserve la compatibilité avec les lignes historiques qui
        // avaient reçu le jeton brut ; aucun nouveau jeton brut n’est écrit.
        args: [options.userId, tokenActuelHash, options.tokenActuel],
      },
    ],
    'write'
  );
  return { ok: true, rollbackToken };
}

export type AnnulationCodeSecret = { userId: string; nom: string; expiresAtMs: number };

/** Lit un lien sans le consommer : la page de confirmation peut être ouverte par un scanner d'e-mail. */
export async function lireAnnulationCodeSecret(
  db: Db,
  token: string,
  maintenant = Date.now()
): Promise<AnnulationCodeSecret | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const tokenHash = await hashToken(token);
  const resultat = await db.execute({
    sql: `SELECT r.user_id, u.display_name, r.expires_at_ms
          FROM code_change_rollbacks r JOIN users u ON u.id = r.user_id
          WHERE r.token_hash = ? AND r.used_at_ms IS NULL AND r.expires_at_ms > ?
            AND u.password_hash = r.expected_password_hash`,
    args: [tokenHash, maintenant],
  });
  const ligne = resultat.rows[0];
  if (!ligne) return null;
  return {
    userId: texte(ligne.user_id) ?? '',
    nom: texte(ligne.display_name) ?? 'votre compte',
    expiresAtMs: entier(ligne.expires_at_ms) ?? 0,
  };
}

/** Restaure l'empreinte précédente et ferme toutes les sessions : opération anti-intrusion. */
export async function annulerChangementCodeSecret(
  db: Db,
  token: string,
  maintenant = Date.now()
): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return { ok: false, erreur: 'lien_invalide' };
  const tokenHash = await hashToken(token);
  const resultat = await db.execute({
    sql: `SELECT user_id, previous_password_hash, expected_password_hash
          FROM code_change_rollbacks
          WHERE token_hash = ? AND used_at_ms IS NULL AND expires_at_ms > ?`,
    args: [tokenHash, maintenant],
  });
  const ligne = resultat.rows[0];
  const userId = texte(ligne?.user_id);
  const precedent = texte(ligne?.previous_password_hash);
  const attendu = texte(ligne?.expected_password_hash);
  if (!userId || !precedent || !attendu) return { ok: false, erreur: 'lien_invalide' };

  // Les trois écritures vivent dans la même transaction. Le lien n’est marqué
  // comme consommé que si le vérificateur attendu est encore celui du compte :
  // une modification plus récente ne peut donc ni être écrasée ni être fermée
  // par un ancien e-mail.
  await db.batch(
    [
      {
        sql: `UPDATE users
              SET password_hash = ?
              WHERE id = ? AND password_hash = ?
                AND EXISTS (
                  SELECT 1 FROM code_change_rollbacks
                  WHERE token_hash = ? AND user_id = ? AND used_at_ms IS NULL AND expires_at_ms > ?
                )`,
        args: [precedent, userId, attendu, tokenHash, userId, maintenant],
      },
      {
        sql: `UPDATE code_change_rollbacks
              SET used_at_ms = ?
              WHERE token_hash = ? AND used_at_ms IS NULL AND expires_at_ms > ?
                AND EXISTS (
                  SELECT 1 FROM users
                  WHERE users.id = code_change_rollbacks.user_id
                    AND users.password_hash = code_change_rollbacks.previous_password_hash
                )`,
        args: [maintenant, tokenHash, maintenant],
      },
      {
        sql: `DELETE FROM sessions
              WHERE user_id = ?
                AND EXISTS (
                  SELECT 1 FROM code_change_rollbacks
                  WHERE token_hash = ? AND used_at_ms = ?
                )`,
        args: [userId, tokenHash, maintenant],
      },
    ],
    'write'
  );
  const consomme = await db.execute({
    sql: 'SELECT used_at_ms FROM code_change_rollbacks WHERE token_hash = ? AND used_at_ms = ?',
    args: [tokenHash, maintenant],
  });
  if (consomme.rows.length !== 1) return { ok: false, erreur: 'code_deja_modifie' };
  return { ok: true };
}

/** La photo de profil : une clé de stockage, jamais une adresse publique. */
export async function definirPhoto(db: Db, userId: string, cle: string | null, maintenant = Date.now()): Promise<void> {
  if (cle === null) {
    await supprimerPreference(db, userId, 'photo.cle');
    return;
  }
  await ecrirePreference(db, userId, 'photo.cle', cle, maintenant);
}

/** Les notifications ne partent pas à quelqu'un qui les a coupées — sauf la sécurité. */
export async function notificationsAcceptees(db: Db, userId: string, kind: string): Promise<boolean> {
  if (kind === 'security') return true;
  const preferences = await lirePreferences(db, userId);
  return preferences.notifications;
}

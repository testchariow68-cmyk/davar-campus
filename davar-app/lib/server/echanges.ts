/**
 * ÉCHANGES — conversations entre un étudiant, l'assistant et son coach.
 *
 * Le prototype (et le cycle de vie du propriétaire) fixe deux durées :
 *   90 jours pour les conversations avec l'assistant,
 *   12 mois pour celles avec le coach (exception : litige ou obligation).
 * Elles sont posées dès l'ouverture de la conversation et jamais repoussées.
 */
import type { Db } from './auth-core';
import { membresSupportActifs, type MembreSupportActif } from './equipe.ts';
import { PURGE_COACH_MS, PURGE_IA_MS, type Mode } from './assistant.ts';

/**
 * Une affectation Support reste attachée à la discussion pendant 30 minutes
 * d'inactivité. Chaque nouveau message prolonge ce temps ; à son expiration,
 * le prochain message remplace l'affectation par un membre Support choisi au
 * hasard. Il n'existe donc jamais plusieurs propriétaires simultanés.
 */
export const SUPPORT_SESSION_MS = 30 * 60 * 1000;

function texte(valeur: unknown): string | null {
  return typeof valeur === 'string' && valeur.length > 0 ? valeur : null;
}

function entier(valeur: unknown): number | null {
  if (typeof valeur === 'number' && Number.isFinite(valeur)) return Math.trunc(valeur);
  if (typeof valeur === 'bigint') return Number(valeur);
  return null;
}

function identifiant(prefixe: string, maintenant: number): string {
  return `${prefixe}_${maintenant.toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export type Conversation = {
  id: string;
  userId: string;
  formationId: string;
  moduleId: string | null;
  mode: Mode;
  resolue: boolean;
  iaValidee: boolean;
  /** Pour le mode support : un seul conseiller à la fois. */
  supportStaffId: string | null;
  supportStaffNom: string | null;
  supportAffectationJusquMs: number | null;
  atMs: number;
  updatedAtMs: number;
};

export type Message = {
  id: string;
  auteur: 'student' | 'ai' | 'coach' | 'sys';
  texte: string;
  atMs: number;
  provider: string | null;
  modele: string | null;
  valide: boolean;
  /** Une capture, un document : la clé dans le stockage, jamais le fichier. */
  fileKey: string | null;
  fileName: string | null;
};

/** Ouvre (ou retrouve) la conversation ouverte d'un étudiant sur un module et un mode. */
export async function ouvrirConversation(
  db: Db,
  options: { userId: string; formationId: string; moduleId?: string | null; mode: Mode },
  maintenant = Date.now()
): Promise<string> {
  const existante = await db.execute({
    sql: `SELECT id FROM conversations
          WHERE user_id = ? AND training_id = ? AND COALESCE(module_id,'') = COALESCE(?,'')
            AND mode = ? AND resolved = 0
          ORDER BY updated_at_ms DESC LIMIT 1`,
    args: [options.userId, options.formationId, options.moduleId ?? null, options.mode],
  });
  const trouvee = texte(existante.rows[0]?.id);
  if (trouvee) return trouvee;

  const id = identifiant('cnv', maintenant);
  const duree = options.mode === 'ai' ? PURGE_IA_MS : PURGE_COACH_MS;
  await db.execute({
    sql: `INSERT INTO conversations(id, user_id, training_id, module_id, mode, resolved, ai_validated, created_at_ms, updated_at_ms, purge_after_ms)
          VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
    args: [id, options.userId, options.formationId, options.moduleId ?? null, options.mode, maintenant, maintenant, maintenant + duree],
  });
  return id;
}

export async function ajouterMessage(
  db: Db,
  options: {
    conversationId: string;
    auteur: Message['auteur'];
    texte: string;
    provider?: string | null;
    modele?: string | null;
    valide?: boolean;
    fileKey?: string | null;
    fileName?: string | null;
  },
  maintenant = Date.now()
): Promise<string> {
  const id = identifiant('msg', maintenant);
  await db.execute({
    sql: `INSERT INTO conversation_messages(id, conversation_id, author, text, at_ms, provider, model, validated, file_key, file_name)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      options.conversationId,
      options.auteur,
      options.texte,
      maintenant,
      options.provider ?? null,
      options.modele ?? null,
      options.valide ? 1 : 0,
      options.fileKey ?? null,
      options.fileName ?? null,
    ],
  });
  await db.execute({
    sql: `UPDATE conversations
          SET updated_at_ms = ?,
              support_assignment_until_ms = CASE
                WHEN mode = 'support' AND support_staff_id IS NOT NULL
                  THEN ?
                ELSE support_assignment_until_ms
              END
          WHERE id = ?`,
    args: [maintenant, maintenant + SUPPORT_SESSION_MS, options.conversationId],
  });
  return id;
}

export async function messagesDeConversation(db: Db, conversationId: string): Promise<Message[]> {
  const lignes = await db.execute({
    sql: 'SELECT id, author, text, at_ms, provider, model, validated, file_key, file_name FROM conversation_messages WHERE conversation_id = ? ORDER BY at_ms',
    args: [conversationId],
  });
  return lignes.rows.map((row) => ({
    id: texte(row.id) ?? '',
    auteur: (texte(row.author) ?? 'sys') as Message['auteur'],
    texte: texte(row.text) ?? '',
    atMs: entier(row.at_ms) ?? 0,
    provider: texte(row.provider),
    modele: texte(row.model),
    valide: entier(row.validated) === 1,
    fileKey: texte(row.file_key),
    fileName: texte(row.file_name),
  }));
}

function valeurTexte(row: Record<string, unknown>, cle: string): string | null {
  return typeof row[cle] === 'string' && row[cle].length > 0 ? row[cle] : null;
}

function valeurEntiere(row: Record<string, unknown>, cle: string): number | null {
  return entier(row[cle]);
}

function membreSupportChoisi(membres: MembreSupportActif[]): MembreSupportActif | null {
  if (!membres.length) return null;
  return membres[Math.floor(Math.random() * membres.length)] ?? membres[0] ?? null;
}

/**
 * Affecte une conversation à un seul membre Support actif.
 *
 * `attendu` rend la rotation conditionnelle : deux requêtes concurrentes ne
 * peuvent pas remplacer silencieusement la même affectation. En cas de course,
 * on relit l'affectation effectivement conservée et on la renvoie.
 */
async function affecterConversationSupport(
  db: Db,
  conversationId: string,
  maintenant: number,
  membres?: MembreSupportActif[],
  attendu?: string | null
): Promise<string | null> {
  const disponibles = membres ?? (await membresSupportActifs(db));
  const choisi = membreSupportChoisi(disponibles);
  const condition = attendu === undefined ? 'support_staff_id IS NULL' : attendu === null ? 'support_staff_id IS NULL' : 'support_staff_id = ?';
  const args: unknown[] = [choisi?.id ?? null, choisi ? maintenant + SUPPORT_SESSION_MS : null, conversationId];
  if (attendu !== undefined && attendu !== null) args.push(attendu);
  const resultat = await db.execute({
    sql: `UPDATE conversations
          SET support_staff_id = ?, support_assignment_until_ms = ?
          WHERE id = ? AND mode = 'support' AND resolved = 0 AND ${condition}`,
    args,
  });
  if ((resultat.rowsAffected ?? 0) > 0) return choisi?.id ?? null;

  const actuelle = await db.execute({
    sql: 'SELECT support_staff_id FROM conversations WHERE id = ? AND mode = \'support\' AND resolved = 0',
    args: [conversationId],
  });
  return valeurTexte(actuelle.rows[0] ?? {}, 'support_staff_id');
}

/**
 * Prépare le prochain échange d'un fil Support. Une affectation encore active
 * est conservée ; à son expiration, ou lorsque le conseiller n'est plus actif,
 * le prochain message choisit un membre Support au hasard.
 */
export async function assurerAffectationSupport(db: Db, conversationId: string, maintenant = Date.now()): Promise<string | null> {
  const resultat = await db.execute({
    sql: `SELECT mode, resolved, support_staff_id, support_assignment_until_ms
          FROM conversations WHERE id = ? LIMIT 1`,
    args: [conversationId],
  });
  const ligne = resultat.rows[0];
  if (!ligne || texte(ligne.mode) !== 'support' || entier(ligne.resolved) === 1) return null;

  const disponibles = await membresSupportActifs(db);
  const affecte = valeurTexte(ligne, 'support_staff_id');
  const expire = valeurEntiere(ligne, 'support_assignment_until_ms');
  const toujoursAffecte = Boolean(
    affecte &&
      expire !== null &&
      expire > maintenant &&
      disponibles.some((membre) => membre.id === affecte)
  );
  if (toujoursAffecte) return affecte;
  return affecterConversationSupport(db, conversationId, maintenant, disponibles, affecte);
}

/**
 * Donne le fil support ouvert d'un étudiant. La lecture peut compléter une
 * affectation ancienne qui n'en avait pas encore ; elle ne fait pas tourner une
 * affectation expirée, car la rotation est réservée au prochain échange.
 */
export async function conversationSupportDeEtudiant(
  db: Db,
  userId: string,
  maintenant = Date.now()
): Promise<{ id: string; supportStaffId: string | null } | null> {
  const resultat = await db.execute({
    sql: `SELECT id, support_staff_id, support_assignment_until_ms
          FROM conversations
          WHERE user_id = ? AND mode = 'support' AND resolved = 0
          ORDER BY updated_at_ms DESC LIMIT 1`,
    args: [userId],
  });
  const ligne = resultat.rows[0];
  const id = valeurTexte(ligne ?? {}, 'id');
  if (!id) return null;

  const affecte = valeurTexte(ligne ?? {}, 'support_staff_id');
  if (!affecte) {
    const disponibles = await membresSupportActifs(db);
    if (disponibles.length > 0) {
      return { id, supportStaffId: await affecterConversationSupport(db, id, maintenant, disponibles, null) };
    }
  }
  return { id, supportStaffId: affecte };
}

/**
 * Les reports créés alors qu'aucun conseiller n'était en poste sont affectés
 * dès qu'un membre Support revient. Une seule affectation est écrite par fil.
 */
export async function affecterConversationsSupportSansAffectation(db: Db, maintenant = Date.now()): Promise<void> {
  const membres = await membresSupportActifs(db);
  if (!membres.length) return;
  const fils = await db.execute({
    sql: `SELECT id FROM conversations
          WHERE mode = 'support' AND resolved = 0 AND support_staff_id IS NULL
          ORDER BY created_at_ms`,
  });
  for (const ligne of fils.rows) {
    const id = valeurTexte(ligne, 'id');
    if (id) await affecterConversationSupport(db, id, maintenant, membres, null);
  }
}

export type ConversationAvecContexte = Conversation & {
  etudiant: string;
  courriel: string;
  formation: string;
  module: string | null;
  dernierMessage: string | null;
  nbMessages: number;
};

/** Les conversations d'un étudiant, pour « Mes questions ». */
export async function conversationsDeEtudiant(db: Db, userId: string, limite = 40): Promise<ConversationAvecContexte[]> {
  const lignes = await db.execute({
    sql: `SELECT c.id, c.user_id, c.training_id, c.module_id, c.mode, c.resolved, c.ai_validated,
                 c.support_staff_id, c.support_assignment_until_ms,
                 c.created_at_ms, c.updated_at_ms,
                 t.title AS formation, m.title AS module,
                 su.display_name AS support_staff_name,
                 (SELECT text FROM conversation_messages cm WHERE cm.conversation_id = c.id ORDER BY at_ms DESC LIMIT 1) AS dernier,
                 (SELECT COUNT(*) FROM conversation_messages cm WHERE cm.conversation_id = c.id) AS nb
          FROM conversations c
          LEFT JOIN trainings t ON t.id = c.training_id
          LEFT JOIN course_modules m ON m.id = c.module_id
          LEFT JOIN users su ON su.id = c.support_staff_id
          WHERE c.user_id = ?
          ORDER BY c.updated_at_ms DESC LIMIT ?`,
    args: [userId, Math.min(Math.max(limite, 1), 100)],
  });
  return lignes.rows.map((row) => ({
    id: texte(row.id) ?? '',
    userId: texte(row.user_id) ?? '',
    formationId: texte(row.training_id) ?? '',
    moduleId: texte(row.module_id),
    mode: (texte(row.mode) ?? 'ai') as Mode,
    resolue: entier(row.resolved) === 1,
    iaValidee: entier(row.ai_validated) === 1,
    supportStaffId: texte(row.support_staff_id),
    supportStaffNom: texte(row.support_staff_name),
    supportAffectationJusquMs: entier(row.support_assignment_until_ms),
    atMs: entier(row.created_at_ms) ?? 0,
    updatedAtMs: entier(row.updated_at_ms) ?? 0,
    etudiant: '',
    courriel: '',
    formation: texte(row.formation) ?? 'Aide',
    module: texte(row.module),
    dernierMessage: texte(row.dernier),
    nbMessages: entier(row.nb) ?? 0,
  }));
}

/** Toutes les conversations, pour la supervision du coach, du support et du propriétaire. */
export async function toutesConversations(
  db: Db,
  options: {
    seulementEnAttente?: boolean;
    limite?: number;
    /** Un membre Support ne reçoit que ses propres fils Support. */
    supportStaffId?: string;
    /** Un staff qui n'a pas le rôle Support ne voit pas les fils Support. */
    exclureSupport?: boolean;
    /** Un staff Support sans rôle de conversation étudiante ne voit pas l'IA/Coach. */
    supportUniquement?: boolean;
    /** Périmètre nominatif d'un coach, correcteur ou assistant. */
    studentIds?: string[];
  } = {}
): Promise<ConversationAvecContexte[]> {
  await affecterConversationsSupportSansAffectation(db);
  const filtre = options.seulementEnAttente
    ? `AND c.resolved = 0 AND (
         (c.mode = 'coach' AND EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'student')
           AND NOT EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'coach'))
         OR (c.mode = 'ai' AND EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'ai')
           AND c.ai_validated = 0)
       )`
    : '';
  const supportFilter = options.supportUniquement
    ? options.supportStaffId
      ? `AND c.mode = 'support' AND c.support_staff_id = ?`
      : `AND 1 = 0`
    : options.supportStaffId
      ? `AND (c.mode <> 'support' OR c.support_staff_id = ?)`
      : options.exclureSupport
        ? `AND c.mode <> 'support'`
        : '';
  const studentFilter = options.studentIds === undefined
    ? ''
    : options.studentIds.length
      ? options.supportStaffId && !options.supportUniquement
        ? `AND (c.mode = 'support' OR c.user_id IN (${options.studentIds.map(() => '?').join(',')}))`
        : `AND c.user_id IN (${options.studentIds.map(() => '?').join(',')})`
      : 'AND 1 = 0';
  const args: unknown[] = [];
  if (options.supportStaffId && (options.supportUniquement || !options.exclureSupport)) args.push(options.supportStaffId);
  if (options.studentIds?.length) args.push(...options.studentIds);
  args.push(Math.min(Math.max(options.limite ?? 80, 1), 300));
  const lignes = await db.execute({
    sql: `SELECT c.id, c.user_id, c.training_id, c.module_id, c.mode, c.resolved, c.ai_validated,
                 c.support_staff_id, c.support_assignment_until_ms,
                 c.created_at_ms, c.updated_at_ms,
                 u.display_name AS etudiant, u.email_normalized AS courriel,
                 su.display_name AS support_staff_name,
                 t.title AS formation, m.title AS module,
                 (SELECT text FROM conversation_messages cm WHERE cm.conversation_id = c.id ORDER BY at_ms DESC LIMIT 1) AS dernier,
                 (SELECT COUNT(*) FROM conversation_messages cm WHERE cm.conversation_id = c.id) AS nb
          FROM conversations c
          JOIN users u ON u.id = c.user_id
          LEFT JOIN users su ON su.id = c.support_staff_id
          LEFT JOIN trainings t ON t.id = c.training_id
          LEFT JOIN course_modules m ON m.id = c.module_id
          WHERE 1 = 1 ${filtre} ${supportFilter} ${studentFilter}
          ORDER BY c.updated_at_ms DESC LIMIT ?`,
    args,
  });
  return lignes.rows.map((row) => ({
    id: texte(row.id) ?? '',
    userId: texte(row.user_id) ?? '',
    formationId: texte(row.training_id) ?? '',
    moduleId: texte(row.module_id),
    mode: (texte(row.mode) ?? 'ai') as Mode,
    resolue: entier(row.resolved) === 1,
    iaValidee: entier(row.ai_validated) === 1,
    supportStaffId: texte(row.support_staff_id),
    supportStaffNom: texte(row.support_staff_name),
    supportAffectationJusquMs: entier(row.support_assignment_until_ms),
    atMs: entier(row.created_at_ms) ?? 0,
    updatedAtMs: entier(row.updated_at_ms) ?? 0,
    etudiant: texte(row.etudiant) ?? 'Étudiant',
    courriel: texte(row.courriel) ?? '',
    formation: texte(row.formation) ?? 'Aide',
    module: texte(row.module),
    dernierMessage: texte(row.dernier),
    nbMessages: entier(row.nb) ?? 0,
  }));
}

/** Une seule conversation, avec son contexte — l'écran de détail de la Direction. */
export async function ficheConversation(
  db: Db,
  conversationId: string,
  options: {
    /** Un membre Support ne peut ouvrir qu'un fil qui lui est affecté. */
    supportStaffId?: string;
    /** Les autres rôles ne voient pas les discussions directes. */
    exclureSupport?: boolean;
    /** Un Support sans rôle de conversation étudiante ne voit que ses fils directs. */
    supportUniquement?: boolean;
    /** Périmètre nominatif d'un coach, correcteur ou assistant. */
    studentIds?: string[];
  } = {}
): Promise<ConversationAvecContexte | null> {
  const studentFilter = options.studentIds === undefined
    ? ''
    : options.studentIds.length
      ? options.supportStaffId && !options.supportUniquement
        ? `AND (c.mode = 'support' OR c.user_id IN (${options.studentIds.map(() => '?').join(',')}))`
        : `AND c.user_id IN (${options.studentIds.map(() => '?').join(',')})`
      : 'AND 1 = 0';
  const supportFilter = options.supportUniquement
    ? options.supportStaffId
      ? 'AND c.mode = \'support\' AND c.support_staff_id = ?'
      : 'AND 1 = 0'
    : options.supportStaffId
      ? 'AND (c.mode <> \'support\' OR c.support_staff_id = ?)'
      : options.exclureSupport
        ? 'AND c.mode <> \'support\''
        : '';
  const args: unknown[] = [conversationId];
  if (options.supportStaffId && (options.supportUniquement || !options.exclureSupport)) args.push(options.supportStaffId);
  if (options.studentIds?.length) args.push(...options.studentIds);

  await affecterConversationsSupportSansAffectation(db);
  const lignes = await db.execute({
    sql: `SELECT c.id, c.user_id, c.training_id, c.module_id, c.mode, c.resolved, c.ai_validated,
                 c.support_staff_id, c.support_assignment_until_ms,
                 c.created_at_ms, c.updated_at_ms,
                 u.display_name AS etudiant, u.email_normalized AS courriel,
                 su.display_name AS support_staff_name,
                 t.title AS formation, m.title AS module,
                 (SELECT COUNT(*) FROM conversation_messages cm WHERE cm.conversation_id = c.id) AS nb
          FROM conversations c
          JOIN users u ON u.id = c.user_id
          LEFT JOIN users su ON su.id = c.support_staff_id
          LEFT JOIN trainings t ON t.id = c.training_id
          LEFT JOIN course_modules m ON m.id = c.module_id
          WHERE c.id = ? ${supportFilter} ${studentFilter}
          LIMIT 1`,
    args,
  });
  const row = lignes.rows[0];
  if (!row) return null;
  return {
    id: texte(row.id) ?? '',
    userId: texte(row.user_id) ?? '',
    formationId: texte(row.training_id) ?? '',
    moduleId: texte(row.module_id),
    mode: (texte(row.mode) ?? 'ai') as Mode,
    resolue: entier(row.resolved) === 1,
    iaValidee: entier(row.ai_validated) === 1,
    supportStaffId: texte(row.support_staff_id),
    supportStaffNom: texte(row.support_staff_name),
    supportAffectationJusquMs: entier(row.support_assignment_until_ms),
    atMs: entier(row.created_at_ms) ?? 0,
    updatedAtMs: entier(row.updated_at_ms) ?? 0,
    etudiant: texte(row.etudiant) ?? 'Étudiant',
    courriel: texte(row.courriel) ?? '',
    formation: texte(row.formation) ?? 'Aide',
    module: texte(row.module),
    dernierMessage: null,
    nbMessages: entier(row.nb) ?? 0,
  };
}

/** Le coach répond, valide ou corrige. Il n'est jamais bloqué par l'assistant. */
export async function repondreCommeCoach(db: Db, conversationId: string, texteReponse: string, maintenant = Date.now()): Promise<void> {
  await ajouterMessage(db, { conversationId, auteur: 'coach', texte: texteReponse }, maintenant);
  await db.execute({
    sql: "UPDATE conversations SET ai_validated = 1, updated_at_ms = ? WHERE id = ?",
    args: [maintenant, conversationId],
  });
}

export async function validerReponseIA(db: Db, conversationId: string, maintenant = Date.now()): Promise<void> {
  await db.execute({
    sql: 'UPDATE conversations SET ai_validated = 1, updated_at_ms = ? WHERE id = ?',
    args: [maintenant, conversationId],
  });
  await db.execute({
    sql: "UPDATE conversation_messages SET validated = 1 WHERE conversation_id = ? AND author = 'ai'",
    args: [conversationId],
  });
}

export async function marquerResolue(db: Db, conversationId: string, maintenant = Date.now()): Promise<void> {
  await db.execute({
    sql: 'UPDATE conversations SET resolved = 1, updated_at_ms = ? WHERE id = ?',
    args: [maintenant, conversationId],
  });
}

/** Combien de conversations attendent une intervention humaine ? */
export async function compterEnAttente(
  db: Db,
  options: { studentIds?: string[] } = {}
): Promise<{ coach: number; iaNonValidee: number }> {
  const studentFilter = options.studentIds === undefined
    ? ''
    : options.studentIds.length
      ? `AND c.user_id IN (${options.studentIds.map(() => '?').join(',')})`
      : 'AND 1 = 0';
  const args = options.studentIds ?? [];
  const coach = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM conversations c
     WHERE c.mode = 'coach' AND c.resolved = 0 ${studentFilter}
       AND EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'student')
       AND NOT EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'coach')`,
    args,
  });
  const ia = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM conversations c
     WHERE c.mode = 'ai' AND c.resolved = 0 AND c.ai_validated = 0 ${studentFilter}
       AND EXISTS (SELECT 1 FROM conversation_messages cm WHERE cm.conversation_id = c.id AND cm.author = 'ai')`,
    args,
  });
  return { coach: entier(coach.rows[0]?.n) ?? 0, iaNonValidee: entier(ia.rows[0]?.n) ?? 0 };
}

/** Purge du cycle de vie : les conversations dépassées disparaissent, avec leurs messages. */
export async function purgerEchanges(db: Db, maintenant = Date.now()): Promise<number> {
  const aPurger = await db.execute({
    sql: 'SELECT id FROM conversations WHERE purge_after_ms <= ? AND resolved = 1',
    args: [maintenant],
  });
  let supprimees = 0;
  for (const row of aPurger.rows) {
    const id = texte(row.id);
    if (!id) continue;
    await db.execute({ sql: 'DELETE FROM conversation_messages WHERE conversation_id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM conversations WHERE id = ?', args: [id] });
    supprimees += 1;
  }
  return supprimees;
}

/**
 * ÉCRIRE AU SUPPORT — avec, si besoin, une capture d'écran jointe.
 *
 * Le prototype ne portait pas de pièce jointe : le propriétaire l'a demandée,
 * pour qu'un étudiant puisse montrer ce qui ne va pas au lieu de le décrire.
 * Le fichier ne vit jamais dans la base : seule sa clé de stockage est retenue.
 */
export async function envoyerAuSupport(
  db: Db,
  options: {
    userId: string;
    formationId?: string | null;
    texte: string;
    fileKey?: string | null;
    fileName?: string | null;
    /** Une discussion directe doit avoir un conseiller dès ce geste. */
    requiertSupport?: boolean;
  },
  maintenant = Date.now()
): Promise<{ conversationId: string; messageId: string; supportStaffId: string | null }> {
  const existante = await db.execute({
    sql: `SELECT id, support_staff_id, support_assignment_until_ms
          FROM conversations
          WHERE user_id = ? AND mode = 'support' AND resolved = 0
          ORDER BY updated_at_ms DESC LIMIT 1`,
    args: [options.userId],
  });
  const ligne = existante.rows[0];
  let conversationId = texte(ligne?.id);
  const membres = await membresSupportActifs(db);
  if (options.requiertSupport && !membres.length) throw new Error('support_indisponible');
  let supportStaffId = texte(ligne?.support_staff_id);

  if (!conversationId) {
    conversationId = identifiant('cnv', maintenant);
    const choisi = membreSupportChoisi(membres);
    supportStaffId = choisi?.id ?? null;
    await db.execute({
      sql: `INSERT INTO conversations(
              id, user_id, training_id, module_id, mode, resolved, ai_validated,
              support_staff_id, support_assignment_until_ms,
              created_at_ms, updated_at_ms, purge_after_ms
            ) VALUES (?, ?, ?, NULL, 'support', 0, 0, ?, ?, ?, ?, ?)`,
      args: [
        conversationId,
        options.userId,
        options.formationId ?? null,
        supportStaffId,
        choisi ? maintenant + SUPPORT_SESSION_MS : null,
        maintenant,
        maintenant,
        maintenant + PURGE_COACH_MS,
      ],
    });
  } else {
    // Le message est le geste qui peut faire tourner une affectation expirée.
    supportStaffId = await assurerAffectationSupport(db, conversationId, maintenant);
  }

  const messageId = await ajouterMessage(
    db,
    {
      conversationId,
      auteur: 'student',
      texte: options.texte,
      fileKey: options.fileKey ?? null,
      fileName: options.fileName ?? null,
    },
    maintenant
  );
  return { conversationId, messageId, supportStaffId };
}

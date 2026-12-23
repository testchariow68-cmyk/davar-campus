/**
 * RESSOURCES — livres, audios, fichiers.
 *
 * Décision du propriétaire, écrite dans son manifeste :
 *   « Mes ressources par étudiant — attribution tous / par étudiant ».
 *
 * Une ressource est donc visible d'un étudiant si elle est publiée ET si l'un de
 * ces deux cas est vrai : elle n'a aucune restriction (offerte à tous), ou bien
 * elle lui a été nommément attribuée. Aucune autre combinaison n'ouvre l'accès.
 */
import type { Db } from './auth-core';

export type Ressource = {
  id: string;
  kind: 'book' | 'audio' | 'file';
  title: string;
  description: string | null;
  coverKey: string | null;
  fileKey: string | null;
  durationMin: number | null;
  formationId: string | null;
  formationTitre: string | null;
  position: number;
  /** Date d’ajout de la ressource, utilisée pour le tri de la bibliothèque. */
  createdAtMs: number;
  /** Nombre d'étudiants nommément attribués : 0 = offerte à tous. */
  attribueeA: number;
  obtenueLeMs: number | null;
  /** Page/secondes de reprise, pour que le tableau de bord dise où reprendre. */
  positionLecture: number | null;
  /** Dernier geste de lecture : permet de reprendre le dernier livre OU audio. */
  positionLectureAtMs: number | null;
  /** Dernière ouverture d'un fichier multimédia sans position (PDF, image, document…). */
  activiteAtMs: number | null;
  /** Publiée = visible des étudiants. Retirée = visible du seul propriétaire. */
  publiee: boolean;
};

function texte(valeur: unknown, defaut = ''): string {
  return typeof valeur === 'string' ? valeur : defaut;
}

function entier(valeur: unknown): number | null {
  if (typeof valeur === 'number' && Number.isFinite(valeur)) return Math.trunc(valeur);
  if (typeof valeur === 'bigint') return Number(valeur);
  return null;
}

/**
 * Les ressources que CET étudiant a le droit d'ouvrir. La condition est dans la
 * requête : impossible d'obtenir une ressource attribuée à quelqu'un d'autre.
 */
export async function ressourcesDeEtudiant(db: Db, userId: string): Promise<Ressource[]> {
  const lignes = await db.execute({
    sql: `SELECT r.id, r.kind, r.title, r.description, r.cover_key, r.file_key, r.duration_min,
                 r.training_id, r.position, r.created_at_ms, r.published, t.title AS formation_titre,
                 (SELECT COUNT(*) FROM resource_allocations ra WHERE ra.resource_id = r.id) AS attribuees,
                 (SELECT at_ms FROM resource_allocations ra WHERE ra.resource_id = r.id AND ra.user_id = ?) AS obtenue,
                 (SELECT mp.position FROM media_progress mp WHERE mp.resource_id = r.id AND mp.user_id = ?) AS position_lecture,
                 (SELECT mp.at_ms FROM media_progress mp WHERE mp.resource_id = r.id AND mp.user_id = ?) AS position_lecture_at_ms,
                 (SELECT ra.at_ms FROM resource_activity ra WHERE ra.resource_id = r.id AND ra.user_id = ?) AS activite_at_ms,
                 (SELECT COUNT(*) FROM enrollments e WHERE e.user_id = ? AND e.training_id = r.training_id) AS inscrit
          FROM resources r
          LEFT JOIN trainings t ON t.id = r.training_id
          WHERE r.published = 1
            AND (r.training_id IS NULL
                 OR (SELECT COUNT(*) FROM enrollments e WHERE e.user_id = ? AND e.training_id = r.training_id) = 1)
            AND (
              (SELECT COUNT(*) FROM resource_allocations ra WHERE ra.resource_id = r.id) = 0
              OR EXISTS (SELECT 1 FROM resource_allocations ra WHERE ra.resource_id = r.id AND ra.user_id = ?)
            )
          ORDER BY r.kind, r.position, r.title`,
    args: [userId, userId, userId, userId, userId, userId, userId],
  });
  return lignes.rows.map((row) => ({
    id: texte(row.id),
    kind: (texte(row.kind, 'file') as Ressource['kind']) ?? 'file',
    title: texte(row.title, 'Ressource'),
    description: texte(row.description) || null,
    coverKey: texte(row.cover_key) || null,
    fileKey: texte(row.file_key) || null,
    durationMin: entier(row.duration_min),
    formationId: texte(row.training_id) || null,
    formationTitre: texte(row.formation_titre) || null,
    position: entier(row.position) ?? 0,
    createdAtMs: entier(row.created_at_ms) ?? 0,
    attribueeA: entier(row.attribuees) ?? 0,
    obtenueLeMs: entier(row.obtenue),
    positionLecture: entier(row.position_lecture),
    positionLectureAtMs: entier(row.position_lecture_at_ms),
    activiteAtMs: entier(row.activite_at_ms),
    publiee: entier(row.published) === 1,
  }));
}

export async function creerRessource(
  db: Db,
  options: {
    kind: 'book' | 'audio' | 'file';
    title: string;
    description?: string;
    coverKey?: string | null;
    fileKey?: string | null;
    durationMin?: number | null;
    formationId?: string | null;
  },
  maintenant = Date.now()
): Promise<{ ok: boolean; erreur?: string; id?: string }> {
  const titre = options.title.trim();
  if (titre.length < 2 || titre.length > 160) return { ok: false, erreur: 'titre_invalide' };
  if (!['book', 'audio', 'file'].includes(options.kind)) return { ok: false, erreur: 'type_invalide' };
  const id = `res_${maintenant.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const suivant = await db.execute('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM resources');
  await db.execute({
    sql: `INSERT INTO resources(id, training_id, kind, title, description, cover_key, file_key, duration_min, position, published, created_at_ms)
          VALUES (?,?,?,?,?,?,?,?,?,1,?)`,
    args: [
      id,
      options.formationId ?? null,
      options.kind,
      titre,
      options.description?.trim().slice(0, 800) ?? null,
      options.coverKey ?? null,
      options.fileKey ?? null,
      options.durationMin ?? null,
      entier(suivant.rows[0]?.p) ?? 1,
      maintenant,
    ],
  });
  return { ok: true, id };
}

/** Attribue une ressource à un étudiant précis. Sans attribution, elle est offerte à tous. */
export async function attribuerRessource(
  db: Db,
  options: { resourceId: string; userId: string; par: string },
  maintenant = Date.now()
): Promise<{ ok: boolean; erreur?: string }> {
  const existent = await db.execute({
    sql: 'SELECT 1 AS r FROM resources r WHERE r.id = ? AND EXISTS (SELECT 1 FROM users u WHERE u.id = ?)',
    args: [options.resourceId, options.userId],
  });
  if (existent.rows.length === 0) return { ok: false, erreur: 'introuvable' };
  await db.execute({
    sql: `INSERT INTO resource_allocations(resource_id, user_id, allocated_by, at_ms) VALUES (?,?,?,?)
          ON CONFLICT(resource_id, user_id) DO NOTHING`,
    args: [options.resourceId, options.userId, options.par, maintenant],
  });
  return { ok: true };
}

export async function retirerAttribution(db: Db, resourceId: string, userId: string): Promise<void> {
  await db.execute({ sql: 'DELETE FROM resource_allocations WHERE resource_id = ? AND user_id = ?', args: [resourceId, userId] });
}

export async function toutesRessources(db: Db): Promise<Ressource[]> {
  const lignes = await db.execute({
    sql: `SELECT r.id, r.kind, r.title, r.description, r.cover_key, r.file_key, r.duration_min,
                 r.training_id, r.position, r.created_at_ms, r.published, t.title AS formation_titre,
                 (SELECT COUNT(*) FROM resource_allocations ra WHERE ra.resource_id = r.id) AS attribuees
          FROM resources r LEFT JOIN trainings t ON t.id = r.training_id
          ORDER BY r.kind, r.position, r.title`,
  });
  return lignes.rows.map((row) => ({
    id: texte(row.id),
    kind: (texte(row.kind, 'file') as Ressource['kind']) ?? 'file',
    title: texte(row.title, 'Ressource'),
    description: texte(row.description) || null,
    coverKey: texte(row.cover_key) || null,
    fileKey: texte(row.file_key) || null,
    durationMin: entier(row.duration_min),
    formationId: texte(row.training_id) || null,
    formationTitre: texte(row.formation_titre) || null,
    position: entier(row.position) ?? 0,
    createdAtMs: entier(row.created_at_ms) ?? 0,
    attribueeA: entier(row.attribuees) ?? 0,
    obtenueLeMs: null,
    positionLecture: null,
    positionLectureAtMs: null,
    activiteAtMs: null,
    publiee: entier(row.published) === 1,
  }));
}

/** L'ordre choisi par l'étudiant, uniquement pour l'onglet Livres ou Audios. */
export async function ordreRessourcesDeEtudiant(
  db: Db,
  userId: string,
  kind: 'book' | 'audio'
): Promise<Record<string, number>> {
  const lignes = await db.execute({
    sql: 'SELECT resource_id, rank FROM resource_user_order WHERE user_id = ? AND kind = ? ORDER BY rank',
    args: [userId, kind],
  });
  const ordre: Record<string, number> = {};
  for (const ligne of lignes.rows) {
    const id = texte(ligne.resource_id);
    if (id) ordre[id] = entier(ligne.rank) ?? 0;
  }
  return ordre;
}

/**
 * Enregistre un ordre filtré après avoir revérifié l'accès aux ressources.
 * L'onglet « Tout » n'appelle jamais cette fonction.
 */
export async function enregistrerOrdreRessources(
  db: Db,
  options: { userId: string; kind: 'book' | 'audio'; resourceIds: string[] },
  maintenant = Date.now()
): Promise<{ ok: boolean; erreur?: string }> {
  const ids = [...new Set(options.resourceIds.filter((id) => /^[A-Za-z0-9._:-]{1,160}$/.test(id)))].slice(0, 200);
  if (ids.length === 0) return { ok: false, erreur: 'ordre_vide' };
  const marques = ids.map(() => '?').join(',');
  const accessibles = await db.execute({
    sql: `SELECT r.id FROM resources r
          WHERE r.id IN (${marques}) AND r.kind = ? AND r.published = 1
            AND (r.training_id IS NULL OR EXISTS (
              SELECT 1 FROM enrollments e WHERE e.user_id = ? AND e.training_id = r.training_id
            ))
            AND (
              NOT EXISTS (SELECT 1 FROM resource_allocations ra WHERE ra.resource_id = r.id)
              OR EXISTS (SELECT 1 FROM resource_allocations ra WHERE ra.resource_id = r.id AND ra.user_id = ?)
            )`,
    args: [...ids, options.kind, options.userId, options.userId],
  });
  const autorises = new Set(accessibles.rows.map((ligne) => texte(ligne.id)).filter((id): id is string => Boolean(id)));
  const valides = ids.filter((id) => autorises.has(id));
  if (valides.length !== ids.length) return { ok: false, erreur: 'ressource_inaccessible' };

  const instructions = [
    { sql: 'DELETE FROM resource_user_order WHERE user_id = ? AND kind = ?', args: [options.userId, options.kind] },
    ...valides.map((id, index) => ({
      sql: `INSERT INTO resource_user_order(user_id, resource_id, kind, rank, updated_at_ms)
            VALUES (?,?,?,?,?)
            ON CONFLICT(user_id, resource_id) DO UPDATE SET kind = excluded.kind, rank = excluded.rank, updated_at_ms = excluded.updated_at_ms`,
      args: [options.userId, id, options.kind, index + 1, maintenant],
    })),
  ];
  await db.batch(instructions, 'write');
  return { ok: true };
}

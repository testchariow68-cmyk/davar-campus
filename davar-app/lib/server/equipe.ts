/**
 * L'ÉQUIPE — qui peut entrer où, et qui peut écrire quoi.
 *
 * Reprise de `staffAccess()` du prototype, qui disait noir sur blanc : « Chaque
 * membre du staff voit uniquement ce dont il a besoin. » Le propriétaire voit
 * tout ; chaque rôle ouvre un périmètre précis.
 *
 * Deux principes que ce fichier protège :
 *   1. le périmètre est calculé ICI, côté serveur, et jamais dans le navigateur ;
 *   2. un membre du staff n'écrit que là où son rôle l'autorise — le reste est
 *      refusé par la base, pas caché par l'affichage.
 *
 * Ce fichier est volontairement pur (aucun import Next) : il est ainsi testable
 * directement, et sa lecture ne dépend d'aucun cadre.
 */
import type { Db } from './auth-core';

/** Les sept rôles du prototype, dans son ordre. */
export const ROLES = ['coach', 'correcteur', 'assistant', 'contenu', 'support', 'analyste', 'manager'] as const;
export type RoleEquipe = (typeof ROLES)[number];

export const LIBELLES_ROLES: Record<RoleEquipe, string> = {
  coach: 'Coach',
  correcteur: 'Correcteur',
  assistant: 'Assistant pédagogique',
  contenu: 'Responsable de contenu',
  support: 'Support',
  analyste: 'Analyste',
  manager: 'Manager',
};

/** Les sections de l'Espace Direction, et ce que chacune ouvre. */
export const SECTIONS = [
  'accueil',
  'analytics',
  'sante',
  'assistants',
  'badges',
  'activite',
  'formations',
  'ressources',
  'exercices',
  'devoirs',
  'etudiants',
  'conversations',
  'avis',
  'certificats',
  'recompenses',
  'ventes',
  'cycle',
  'activites',
  'equipe',
  'assistant',
  'exports',
  'emails',
  'integrations',
  'reglages',
  'test',
] as const;
export type SectionDirection = (typeof SECTIONS)[number];

/**
 * Périmètre de chaque rôle, transposé du prototype :
 *
 *   coach       → etudiants, conversations, evaluations
 *   correcteur  → evaluations, conversations
 *   assistant   → etudiants, evaluations
 *   contenu     → formations, exercices
 *   support     → conversations
 *   analyste    → analytics, santé, assistants, badges, activité
 *   manager     → tout sauf la configuration, les e-mails, les exports et l'assistant
 *                 (il tient les VENTES, comme dans le prototype)
 *
 * Transposition assumée, écran par écran :
 *   - « évaluations » du prototype est DEVOIRS : c'est là que l'on décide ;
 *     « exercices » est un écran de lecture à part, comme dans le prototype ;
 *   - « responsable de contenu » gagne RESSOURCES : c'est là que vivent les
 *     livres et les audios qu'il dépose ;
 *   - « valider une réponse de l'assistant » reste au manager : c'est un geste de
 *     supervision, pas une réponse de terrain ;
 *   - l'analyste reçoit les CINQ écrans d'analyse du prototype : Analytics,
 *     Santé technique, Analyse des assistants, Badges & distinctions et Activité
 *     des étudiants — et rien d'autre.
 */
export const SECTIONS_PAR_ROLE: Record<RoleEquipe, SectionDirection[]> = {
  coach: ['etudiants', 'conversations', 'devoirs'],
  correcteur: ['devoirs', 'conversations'],
  assistant: ['etudiants', 'devoirs'],
  contenu: ['formations', 'ressources', 'exercices'],
  support: ['conversations'],
  // Les écrans d'analyse du prototype, dans son ordre.
  analyste: ['analytics', 'sante', 'assistants', 'badges', 'activites'],
  manager: [
    'analytics',
    'formations',
    'ressources',
    'exercices',
    'devoirs',
    'etudiants',
    'conversations',
    'avis',
    'certificats',
    'recompenses',
    'ventes',
    'cycle',
    'activites',
    'equipe',
  ],
};

/** Ce qu'un rôle peut ÉCRIRE (le reste de son périmètre est en lecture).
 * `gerer-etudiants` couvre uniquement la suspension/réactivation et le retrait
 * d'un accès offert par la direction ; les achats vérifiés restent intouchables.
 */
export type Ecriture =
  | 'repondre-conversation'
  | 'resoudre-conversation'
  | 'valider-conversation'
  | 'decider-devoir'
  | 'attribuer-distinction'
  | 'gerer-etudiants';

export const ECRITURES_PAR_ROLE: Record<RoleEquipe, Ecriture[]> = {
  coach: ['repondre-conversation'],
  correcteur: ['decider-devoir'],
  assistant: ['decider-devoir'],
  contenu: [],
  support: ['repondre-conversation', 'resoudre-conversation'],
  analyste: [],
  manager: ['repondre-conversation', 'resoudre-conversation', 'valider-conversation', 'decider-devoir', 'attribuer-distinction', 'gerer-etudiants'],
};

/**
 * Un membre du staff qui n'a AUCUN rôle ne voit que « Vue d'ensemble » — c'est
 * exactement ce que fait le prototype (`return acc.length ? [''].concat(acc) : ['']`).
 */
export const SECTIONS_MINIMALES: SectionDirection[] = ['accueil'];

/** Normalise une liste de rôles reçue (formulaire, invitation, base). */
export function normaliserRoles(valeur: string | null | undefined): RoleEquipe[] {
  if (!valeur) return [];
  const vus = new Set<string>();
  return String(valeur)
    .split(/[,;]/)
    .map((morceau) => morceau.trim().toLowerCase())
    .filter((morceau) => {
      if (!(ROLES as readonly string[]).includes(morceau)) return false;
      if (vus.has(morceau)) return false;
      vus.add(morceau);
      return true;
    })
    .sort((a, b) => ROLES.indexOf(a as RoleEquipe) - ROLES.indexOf(b as RoleEquipe)) as RoleEquipe[];
}

export function rolesEnLigne(roles: RoleEquipe[]): string {
  return roles.join(',');
}

/** Toutes les sections qu'une personne peut ouvrir, à partir de ses rôles. */
export function sectionsPour(roles: RoleEquipe[]): SectionDirection[] {
  const vues = new Set<SectionDirection>(SECTIONS_MINIMALES);
  for (const role of roles) for (const section of SECTIONS_PAR_ROLE[role] ?? []) vues.add(section);
  return SECTIONS.filter((section) => vues.has(section));
}

export function peutEcrire(roles: RoleEquipe[], ecriture: Ecriture): boolean {
  return roles.some((role) => (ECRITURES_PAR_ROLE[role] ?? []).includes(ecriture));
}

export function libellesDesRoles(roles: RoleEquipe[]): string[] {
  return roles.map((role) => LIBELLES_ROLES[role]);
}

/** Les rôles marqués en base pour une personne. Le propriétaire n'en a pas besoin. */
export async function lireRoles(db: Db, userId: string): Promise<RoleEquipe[]> {
  const resultat = await db.execute({ sql: 'SELECT staff_roles FROM users WHERE id = ?', args: [userId] });
  const valeur = resultat.rows[0]?.staff_roles;
  return normaliserRoles(typeof valeur === 'string' ? valeur : '');
}

/**
 * Périmètre nominatif des rôles qui travaillent avec des étudiants.
 *
 * Le manager est autorisé à superviser tous les étudiants réels. Les autres
 * rôles pédagogiques ne reçoivent rien par défaut : ils ne voient que les IDs
 * explicitement affectés dans `staff_student_assignments`. Une liste vide est
 * donc un refus de données, pas une permission implicite sur toute la base.
 */
export async function etudiantsAutorisesPourStaff(
  db: Db,
  staffId: string,
  roles: RoleEquipe[]
): Promise<string[]> {
  if (roles.includes('manager')) {
    const tous = await db.execute({
      sql: "SELECT id FROM users WHERE role = 'student' AND is_test = 0 ORDER BY id",
    });
    return tous.rows.flatMap((row) => (typeof row.id === 'string' ? [row.id] : []));
  }
  if (!roles.some((role) => ['coach', 'assistant', 'correcteur'].includes(role))) return [];
  const resultat = await db.execute({
    sql: `SELECT a.student_id
          FROM staff_student_assignments a
          JOIN users u ON u.id = a.student_id
         WHERE a.staff_id = ? AND u.role = 'student' AND u.is_test = 0 AND u.status = 'active'
         ORDER BY a.student_id`,
    args: [staffId],
  });
  return resultat.rows.flatMap((row) => (typeof row.student_id === 'string' ? [row.student_id] : []));
}

export async function etudiantAutorisePourStaff(
  db: Db,
  staffId: string,
  studentId: string,
  roles: RoleEquipe[]
): Promise<boolean> {
  const autorises = await etudiantsAutorisesPourStaff(db, staffId, roles);
  return autorises.includes(studentId);
}

/** Affecte un étudiant réel à un membre pédagogique, sans ouvrir un accès global. */
export async function affecterEtudiantAStaff(
  db: Db,
  staffId: string,
  studentId: string,
  assignedBy: string,
  now = Date.now()
): Promise<ResultatAffectation> {
  if (!staffId || !studentId || staffId === studentId) return { ok: false, erreur: 'affectation_invalide' };
  const staff = await db.execute({
    sql: "SELECT staff_roles FROM users WHERE id = ? AND role = 'staff' AND status = 'active' AND is_test = 0",
    args: [staffId],
  });
  const etudiant = await db.execute({
    sql: "SELECT 1 AS ok FROM users WHERE id = ? AND role = 'student' AND status = 'active' AND is_test = 0",
    args: [studentId],
  });
  const rolesStaff = normaliserRoles(typeof staff.rows[0]?.staff_roles === 'string' ? staff.rows[0].staff_roles : '');
  if (!staff.rows.length || !etudiant.rows.length) return { ok: false, erreur: 'compte_incompatible' };
  if (!rolesStaff.some((role) => role === 'coach' || role === 'correcteur' || role === 'assistant')) {
    return { ok: false, erreur: 'role_incompatible' };
  }
  await db.execute({
    sql: `INSERT INTO staff_student_assignments(staff_id, student_id, assigned_by, assigned_at_ms)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(staff_id, student_id) DO UPDATE SET assigned_by = excluded.assigned_by, assigned_at_ms = excluded.assigned_at_ms`,
    args: [staffId, studentId, assignedBy, now],
  });
  return { ok: true };
}

export async function retirerEtudiantDeStaff(db: Db, staffId: string, studentId: string): Promise<ResultatAffectation> {
  await db.execute({ sql: 'DELETE FROM staff_student_assignments WHERE staff_id = ? AND student_id = ?', args: [staffId, studentId] });
  return { ok: true };
}

export type ResultatAffectation = { ok: true } | { ok: false; erreur: string };
export type AffectationEquipe = { staffId: string; staffNom: string; studentId: string; studentNom: string };

export async function listerAffectationsEquipe(db: Db): Promise<AffectationEquipe[]> {
  const resultat = await db.execute({
    sql: `SELECT a.staff_id, su.display_name AS staff_nom, a.student_id, et.display_name AS student_nom
            FROM staff_student_assignments a
            JOIN users su ON su.id = a.staff_id AND su.role = 'staff'
            JOIN users et ON et.id = a.student_id AND et.role = 'student'
           WHERE su.status = 'active' AND su.is_test = 0 AND et.status = 'active' AND et.is_test = 0
           ORDER BY su.display_name COLLATE NOCASE, et.display_name COLLATE NOCASE`,
  });
  return resultat.rows.flatMap((row) => {
    if (typeof row.staff_id !== 'string' || typeof row.student_id !== 'string') return [];
    return [{
      staffId: row.staff_id,
      staffNom: typeof row.staff_nom === 'string' ? row.staff_nom : 'Staff',
      studentId: row.student_id,
      studentNom: typeof row.student_nom === 'string' ? row.student_nom : 'Étudiant',
    }];
  });
}

/** Un membre Support qui peut recevoir une discussion directe. */
export type MembreSupportActif = { id: string; nom: string };

/**
 * La discussion directe n'est ouverte que lorsqu'un vrai membre du staff porte
 * le rôle Support. Le propriétaire n'est pas un conseiller support par défaut,
 * et les comptes de test ne doivent jamais rendre le canal disponible.
 */
export async function membresSupportActifs(db: Db): Promise<MembreSupportActif[]> {
  const resultat = await db.execute({
    sql: `SELECT id, display_name
          FROM users
          WHERE role = 'staff'
            AND status = 'active'
            AND is_test = 0
            AND (',' || REPLACE(COALESCE(staff_roles, ''), ' ', '') || ',') LIKE '%,support,%'
          ORDER BY id`,
  });
  return resultat.rows.flatMap((row) => {
    const id = typeof row.id === 'string' ? row.id : '';
    if (!id) return [];
    return [{ id, nom: typeof row.display_name === 'string' ? row.display_name : 'Support' }];
  });
}

export async function supportDisponible(db: Db): Promise<boolean> {
  return (await membresSupportActifs(db)).length > 0;
}

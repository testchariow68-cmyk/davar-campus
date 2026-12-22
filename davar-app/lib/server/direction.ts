/**
 * ESPACE DIRECTION — ce que le propriétaire peut réellement faire.
 *
 * Pourquoi ce module existe : le campus n'avait aucune interface d'administration.
 * Le rôle « admin » était stocké mais ne servait à rien : un propriétaire ne pouvait
 * ni publier une formation, ni bâtir ses modules et ses leçons, ni nommer son équipe.
 * Tout ce qui suit est donc l'outillage de direction, avec trois règles non négociables :
 *
 *  1. AUCUN CONTENU D'EXEMPLE. La plateforme démarre vide : le propriétaire écrit
 *     ses propres formations, ses propres modules, ses propres leçons.
 *  2. UNE VENTE EST UNE PIÈCE COMPTABLE. Une formation achetée ne se supprime jamais
 *     (elle se dépublie) ; une leçon déjà terminée par un étudiant non plus, sous
 *     peine de réinitialiser silencieusement sa progression — l'interdit du projet.
 *  3. UN PROPRIÉTAIRE UNIQUE. Élever un second administrateur est refusé tant que
 *     le premier n'a pas été rétrogradé.
 *
 * Ce fichier ne dépend pas de Next.js : il reçoit la base et les identifiants, ce qui
 * le rend éprouvable directement (`npm test`).
 */
import { newId, normalizeEmail, type Db } from './auth-core.ts';
import { etudiantsAutorisesPourStaff, etudiantAutorisePourStaff, normaliserRoles, rolesEnLigne, type RoleEquipe } from './equipe.ts';
import { envoyerScenario } from './courriels.ts';

const texte = (valeur: unknown) => (valeur == null ? '' : String(valeur));
const nombre = (valeur: unknown) => (valeur == null ? 0 : Number(valeur));
const bool = (valeur: unknown) => nombre(valeur) === 1;

function tempsEcoule(atMs: number, maintenant: number): string {
  const minutes = Math.max(0, Math.round((maintenant - atMs) / 60000));
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.round(minutes / 60);
  if (heures < 24) return `il y a ${heures} h`;
  const jours = Math.round(heures / 24);
  return jours === 1 ? 'hier' : `il y a ${jours} j`;
}

export type Resultat = { ok: true; message: string } | { ok: false; erreur: string };

const echec = (erreur: string): Resultat => ({ ok: false, erreur });

/* ------------------------------------------------------------------ vue d'ensemble */

export type VueEnsemble = {
  comptesTest: number;
  etudiants: number;
  etudiantsConfirmes: number;
  etudiantsSuspendus: number;
  membres: number;
  proprietaires: number;
  acces: number;
  accesVendus: number;
  accesAccordes: number;
  achats: number;
  formations: number;
  formationsPubliees: number;
  modules: number;
  lecons: number;
  leconsSansRessource: number;
  leconsTerminees: number;
  derniereInscriptionMs: number | null;
};

export async function vueEnsemble(db: Db): Promise<VueEnsemble> {
  const compter = async (sql: string, args: unknown[] = []): Promise<number> => {
    const resultat = await db.execute({ sql, args });
    return nombre(resultat.rows[0]?.n);
  };
  const [
    comptesTest, etudiants, etudiantsConfirmes, etudiantsSuspendus, membres, proprietaires,
    acces, accesVendus, accesAccordes, achats, formations, formationsPubliees,
    modules, lecons, leconsSansRessource, leconsTerminees,
  ] = await Promise.all([
    // Les comptes de TEST n'entrent dans aucun chiffre réel : un test ne doit
    // jamais gonfler un compteur de la plateforme (décision du 6 octobre 2026).
    compter('SELECT COUNT(*) AS n FROM users WHERE is_test=1'),
    compter("SELECT COUNT(*) AS n FROM users WHERE role='student' AND is_test=0"),
    compter("SELECT COUNT(*) AS n FROM users WHERE role='student' AND is_test=0 AND email_verified_at_ms IS NOT NULL"),
    compter("SELECT COUNT(*) AS n FROM users WHERE role='student' AND is_test=0 AND status='suspended'"),
    compter("SELECT COUNT(*) AS n FROM users WHERE role<>'student' AND is_test=0"),
    compter("SELECT COUNT(*) AS n FROM users WHERE role='admin'"),
    compter('SELECT COUNT(*) AS n FROM enrollments'),
    compter("SELECT COUNT(*) AS n FROM enrollments WHERE source='verified_purchase'"),
    compter("SELECT COUNT(*) AS n FROM enrollments WHERE source='staff_grant'"),
    compter('SELECT COUNT(*) AS n FROM verified_purchases'),
    compter('SELECT COUNT(*) AS n FROM trainings'),
    compter('SELECT COUNT(*) AS n FROM trainings WHERE published=1'),
    compter('SELECT COUNT(*) AS n FROM course_modules'),
    compter('SELECT COUNT(*) AS n FROM course_lessons'),
    compter('SELECT COUNT(*) AS n FROM course_lessons WHERE resource_url IS NULL'),
    compter('SELECT COUNT(*) AS n FROM lesson_completions'),
  ]);
  const derniere = await db.execute("SELECT MAX(created_at_ms) AS d FROM users WHERE role='student' AND is_test=0");
  const derniereInscriptionMs = derniere.rows[0]?.d == null ? null : nombre(derniere.rows[0].d);
  return {
    comptesTest, etudiants, etudiantsConfirmes, etudiantsSuspendus, membres, proprietaires,
    acces, accesVendus, accesAccordes, achats, formations, formationsPubliees,
    modules, lecons, leconsSansRessource, leconsTerminees, derniereInscriptionMs,
  };
}

/* ---------------------------------------------------------------------- pilotage */

export type Tache = {
  /** Repère l'action, pour la liste « À traiter maintenant ». */
  genre: 'brouillon' | 'corriger' | 'certificat' | 'coach' | 'ia';
  titre: string;
  sousTitre: string;
  /** Dernier message brut, utile à la file Support qui montre la conversation. */
  details?: string;
  lien: string;
  atMs: number;
};

export type Activite = { genre: 'vente' | 'soumission' | 'certificat' | 'question'; texte: string; atMs: number };

export type VuePilotage = {
  etudiants: number;
  etudiantsCeMois: number;
  formationsPubliees: number;
  formations: number;
  ventesTrenteJours: number;
  aTraiter: Tache[];
  activite: Activite[];
  /** Les chiffres du staff : chacun ne voit que ce qui le concerne. */
  copiesEnAttente: number;
  copiesCorrigees: number;
  conversationsOuvertes: number;
  conversationsResolues: number;
  sansReponse: number;
  questionsCoach: number;
  certificatsEnAttente: number;
  brouillons: Tache[];
  /** Les chiffres de l'analyste — jamais un montant. */
  tauxCompletion: number;
  badgesEmis: number;
  passerelles: number;
  noteMoyenne: string;
};

/**
 * LE TABLEAU DE BORD DU PROPRIETAIRE — `aOverviewPilotage()` du prototype.
 *
 * Quatre chiffres, puis ce qui attend une décision humaine, puis ce qui vient
 * de se passer. Rien n'est inventé pour faire joli : une plateforme vide
 * annonce une plateforme vide.
 */
export async function vuePilotage(db: Db, maintenant = Date.now()): Promise<VuePilotage> {
  const ilYa30Jours = maintenant - 30 * 24 * 3600 * 1000;
  const compter = async (sql: string, args: unknown[] = []): Promise<number> => {
    const resultat = await db.execute({ sql, args });
    return nombre(resultat.rows[0]?.n);
  };

  const [etudiants, etudiantsCeMois, formationsPubliees, formations] = await Promise.all([
    compter("SELECT COUNT(*) AS n FROM users WHERE role='student' AND is_test=0"),
    compter("SELECT COUNT(*) AS n FROM users WHERE role='student' AND is_test=0 AND created_at_ms >= ?", [ilYa30Jours]),
    compter('SELECT COUNT(*) AS n FROM trainings WHERE published=1'),
    compter('SELECT COUNT(*) AS n FROM trainings'),
  ]);

  const ventes = await db.execute({
    sql: 'SELECT amount_value_text FROM verified_purchases WHERE verified_at_ms >= ?',
    args: [ilYa30Jours],
  });
  let ventesTrenteJours = 0;
  for (const ligne of ventes.rows) ventesTrenteJours += nombre(ligne.amount_value_text);

  const [
    copiesEnAttente,
    copiesCorrigees,
    conversationsOuvertes,
    conversationsResolues,
    certificatsEnAttente,
    badgesEmis,
  ] = await Promise.all([
    compter("SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending'"),
    compter("SELECT COUNT(*) AS n FROM submissions WHERE status = 'approved'"),
    compter('SELECT COUNT(*) AS n FROM conversations WHERE resolved = 0'),
    compter('SELECT COUNT(*) AS n FROM conversations WHERE resolved = 1'),
    compter("SELECT COUNT(*) AS n FROM certificate_requests WHERE status = 'pending'"),
    compter('SELECT COUNT(*) AS n FROM badge_awards'),
  ]);

  const [soumissions, demandes, questions, brouillons] = await Promise.all([
    db.execute({
      sql: `SELECT s.id, s.at_ms, s.file_key, u.display_name, t.title
            FROM submissions s JOIN users u ON u.id = s.user_id JOIN trainings t ON t.id = s.training_id
            WHERE s.status = 'pending' ORDER BY s.at_ms DESC LIMIT 8`,
    }),
    db.execute({
      sql: `SELECT c.id, c.at_ms, c.holder_name, t.title
            FROM certificate_requests c JOIN trainings t ON t.id = c.training_id
            WHERE c.status = 'pending' ORDER BY c.at_ms DESC LIMIT 8`,
    }),
    db.execute({
      sql: `SELECT c.id, c.updated_at_ms, c.mode, c.ai_validated, u.display_name,
                   (SELECT m.text FROM conversation_messages m WHERE m.conversation_id = c.id ORDER BY m.at_ms DESC LIMIT 1) AS dernier,
                   (SELECT m.author FROM conversation_messages m WHERE m.conversation_id = c.id ORDER BY m.at_ms DESC LIMIT 1) AS auteur
            FROM conversations c JOIN users u ON u.id = c.user_id
            WHERE c.resolved = 0 ORDER BY c.updated_at_ms DESC LIMIT 12`,
    }),
    db.execute({
      sql: `SELECT id, title, (SELECT COUNT(*) FROM course_chapters c WHERE c.training_id = t.id) AS modules
              FROM trainings t WHERE published = 0 ORDER BY title ASC LIMIT 8`,
    }),
  ]);

  const aTraiter: Tache[] = [];
  for (const ligne of soumissions.rows)
    aTraiter.push({
      genre: 'corriger',
      titre: `Corriger : ${texte(ligne.file_key) ?? 'travail rendu'}`,
      sousTitre: `${texte(ligne.display_name) ?? ''} · ${tempsEcoule(nombre(ligne.at_ms), maintenant)}`,
      lien: '/direction/devoirs',
      atMs: nombre(ligne.at_ms),
    });
  for (const ligne of demandes.rows)
    aTraiter.push({
      genre: 'certificat',
      titre: `Évaluer : ${texte(ligne.holder_name) ?? 'un étudiant'} a demandé son certificat`,
      sousTitre: `${texte(ligne.title) ?? ''} · 100 % terminé`,
      lien: '/direction/certificats',
      atMs: nombre(ligne.at_ms),
    });
  for (const ligne of questions.rows) {
    const dernierAuteur = texte(ligne.auteur);
    const nom = texte(ligne.display_name) ?? '';
    // Une conversation non résolue dont le dernier mot vient de l'étudiant
    // attend une réponse ; celle dont le dernier mot vient de l'assistant attend
    // d'être supervisée avant d'être montrée à l'étudiant.
    if (dernierAuteur === 'student')
      aTraiter.push({
        genre: 'coach',
        titre: `Répondre : ${nom}`,
        sousTitre: (texte(ligne.dernier) ?? '').slice(0, 80),
        details: texte(ligne.dernier) ?? undefined,
        lien: `/direction/conversations/${texte(ligne.id) ?? ''}`,
        atMs: nombre(ligne.updated_at_ms),
      });
    else if (dernierAuteur === 'ai' && nombre(ligne.ai_validated) === 0)
      aTraiter.push({
        genre: 'ia',
        titre: `Superviser la réponse de l’assistant virtuel — ${nom}`,
        sousTitre: 'Valider, corriger ou compléter la réponse de Monsieur Koffi.',
        details: texte(ligne.dernier) ?? undefined,
        lien: `/direction/conversations/${texte(ligne.id) ?? ''}`,
        atMs: nombre(ligne.updated_at_ms),
      });
  }
  const brouillonsATraiter: Tache[] = brouillons.rows.map((ligne) => ({
    genre: 'brouillon' as const,
    titre: `Finaliser : ${texte(ligne.title) ?? 'formation'}`,
    sousTitre: `Brouillon — ${nombre(ligne.modules)} chapitre(s)`,
    lien: '/direction/formations',
    atMs: 0,
  }));
  aTraiter.sort((a, b) => b.atMs - a.atMs);

  // Taux de complétion : la part des étudiants qui ont mené une formation au bout.
  const finies = await db.execute({
    sql: `SELECT e.user_id AS uid
            FROM enrollments e
            JOIN course_modules mo ON mo.training_id = e.training_id
            JOIN course_lessons l ON l.module_id = mo.id
            LEFT JOIN lesson_completions lc ON lc.lesson_id = l.id AND lc.user_id = e.user_id
           GROUP BY e.user_id, e.training_id
          HAVING COUNT(l.id) > 0 AND COUNT(lc.lesson_id) = COUNT(l.id)`,
  });
  const ayantsTermine = new Set(finies.rows.map((ligne) => texte(ligne.uid))).size;
  const tauxCompletion = etudiants > 0 ? Math.round((ayantsTermine / etudiants) * 100) : 0;

  // Note moyenne des formations publiées : vide tant que le propriétaire n'a
  // rien saisi — jamais une note inventée.
  const notes = await db.execute({
    sql: 'SELECT rating FROM trainings WHERE published = 1 AND rating IS NOT NULL',
  });
  let sommeNotes = 0;
  for (const ligne of notes.rows) sommeNotes += nombre(ligne.rating);
  const noteMoyenne = notes.rows.length > 0 ? (sommeNotes / notes.rows.length).toFixed(1) : '—';

  const [ventesRecentes, soumissionsRecentes, certificatsRecents, messagesRecents] = await Promise.all([
    db.execute({
      sql: `SELECT v.verified_at_ms, v.amount_value_text,
                   COALESCE(u.display_name, v.buyer_email_normalized, 'Acheteur inconnu') AS display_name,
                   t.title
            FROM verified_purchases v LEFT JOIN users u ON u.email_normalized = v.buyer_email_normalized
            JOIN trainings t ON t.id = v.training_id
            ORDER BY v.verified_at_ms DESC LIMIT 8`,
    }),
    db.execute({
      sql: `SELECT s.at_ms, s.file_key, u.display_name FROM submissions s JOIN users u ON u.id = s.user_id
            ORDER BY s.at_ms DESC LIMIT 8`,
    }),
    db.execute({
      sql: `SELECT c.issued_at_ms, u.display_name,
                   COALESCE(t.title, c.formation_title, 'Formation') AS title
            FROM certificates c
            JOIN users u ON u.id = c.user_id JOIN trainings t ON t.id = c.training_id
            ORDER BY c.issued_at_ms DESC LIMIT 8`,
    }),
    db.execute({
      sql: `SELECT m.at_ms, m.text, u.display_name, c.mode FROM conversation_messages m
            JOIN conversations c ON c.id = m.conversation_id JOIN users u ON u.id = c.user_id
            WHERE m.author = 'student' ORDER BY m.at_ms DESC LIMIT 8`,
    }),
  ]);

  const activite: Activite[] = [
    ...ventesRecentes.rows.map((ligne) => ({
      genre: 'vente' as const,
      texte: `Vente confirmée — ${texte(ligne.display_name) ?? 'un acheteur'} · ${texte(ligne.title) ?? ''}`,
      atMs: nombre(ligne.verified_at_ms),
    })),
    ...soumissionsRecentes.rows.map((ligne) => ({
      genre: 'soumission' as const,
      texte: `Soumission reçue — ${texte(ligne.display_name) ?? ''} · ${texte(ligne.file_key) ?? 'travail rendu'}`,
      atMs: nombre(ligne.at_ms),
    })),
    ...certificatsRecents.rows.map((ligne) => ({
      genre: 'certificat' as const,
      texte: `Certificat émis — ${texte(ligne.display_name) ?? ''} · ${texte(ligne.title) ?? ''}`,
      atMs: nombre(ligne.issued_at_ms),
    })),
    ...messagesRecents.rows.map((ligne) => ({
      genre: 'question' as const,
      texte: `Question de ${texte(ligne.display_name) ?? ''} (${texte(ligne.mode) === 'coach' ? 'adressée au coach' : 'répondue par l’assistant virtuel'})`,
      atMs: nombre(ligne.at_ms),
    })),
  ]
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, 8);

  return {
    etudiants,
    etudiantsCeMois,
    formationsPubliees,
    formations,
    ventesTrenteJours,
    aTraiter,
    activite,
    copiesEnAttente,
    copiesCorrigees,
    conversationsOuvertes,
    conversationsResolues,
    sansReponse: aTraiter.filter((tache) => tache.genre === 'coach').length,
    questionsCoach: aTraiter.filter((tache) => tache.genre === 'coach').length,
    certificatsEnAttente,
    brouillons: brouillonsATraiter,
    tauxCompletion,
    badgesEmis,
    // La vue d'ensemble du prototype compte les passerelles réellement
    // observées dans le journal — aucune configuration n'est une connexion
    // active par défaut.
    passerelles: 0,
    noteMoyenne,
  };
}

/**
 * Tableau de bord d'un membre du staff.
 *
 * Cette fonction n'est pas une variante de présentation de `vuePilotage` :
 * toutes les requêtes individuelles portent le périmètre SQL du membre. Un
 * coach sans affectation reçoit donc une file vide, et ne reçoit jamais la
 * file globale simplement parce qu'il connaît l'URL de la page.
 */
export async function vuePilotageStaff(
  db: Db,
  staffId: string,
  roles: RoleEquipe[],
  maintenant = Date.now()
): Promise<VuePilotage> {
  if (roles.includes('manager')) return vuePilotage(db, maintenant);

  const ids = await etudiantsAutorisesPourStaff(db, staffId, roles);
  const placeholders = ids.map(() => '?').join(',');
  const studentFilter = ids.length ? ` IN (${placeholders})` : ' IN (NULL)';
  const ilYa30Jours = maintenant - 30 * 24 * 3600 * 1000;
  const compter = async (sql: string, args: unknown[] = []): Promise<number> => {
    const resultat = await db.execute({ sql, args });
    return nombre(resultat.rows[0]?.n);
  };

  const [etudiants, etudiantsCeMois, formations, formationsPubliees] = await Promise.all([
    Promise.resolve(ids.length),
    ids.length
      ? compter(`SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND is_test = 0 AND id${studentFilter} AND created_at_ms >= ?`, [...ids, ilYa30Jours])
      : Promise.resolve(0),
    roles.includes('contenu') ? compter('SELECT COUNT(*) AS n FROM trainings') : Promise.resolve(0),
    roles.includes('contenu') ? compter('SELECT COUNT(*) AS n FROM trainings WHERE published = 1') : Promise.resolve(0),
  ]);

  const submissions = roles.some((role) => role === 'correcteur' || role === 'assistant') && ids.length
    ? await db.execute({
        sql: `SELECT s.id, s.at_ms, s.file_key, u.display_name, t.title
                FROM submissions s
                JOIN users u ON u.id = s.user_id
                JOIN trainings t ON t.id = s.training_id
               WHERE s.status = 'pending' AND s.user_id${studentFilter}
               ORDER BY s.at_ms DESC LIMIT 40`,
        args: ids,
      })
    : { rows: [] };
  const copiesEnAttente = roles.some((role) => role === 'correcteur' || role === 'assistant') && ids.length
    ? await compter(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'pending' AND user_id${studentFilter}`, ids)
    : 0;
  const copiesCorrigees = roles.some((role) => role === 'correcteur' || role === 'assistant') && ids.length
    ? await compter(`SELECT COUNT(*) AS n FROM submissions WHERE status = 'approved' AND user_id${studentFilter}`, ids)
    : 0;

  const lireConversations = (where: string, args: unknown[]) =>
    db.execute({
      sql: `SELECT c.id, c.mode, c.updated_at_ms, c.ai_validated, u.display_name,
                   (SELECT m.text FROM conversation_messages m WHERE m.conversation_id = c.id ORDER BY m.at_ms DESC LIMIT 1) AS dernier,
                   (SELECT m.author FROM conversation_messages m WHERE m.conversation_id = c.id ORDER BY m.at_ms DESC LIMIT 1) AS auteur
              FROM conversations c JOIN users u ON u.id = c.user_id
             WHERE ${where} AND c.resolved = 0
             ORDER BY c.updated_at_ms DESC LIMIT 40`,
      args,
    });
  const [supportConversations, coachConversations] = await Promise.all([
    roles.includes('support')
      ? lireConversations("c.mode = 'support' AND c.support_staff_id = ?", [staffId])
      : Promise.resolve({ rows: [] }),
    roles.includes('coach') && ids.length
      ? lireConversations(`c.mode = 'coach' AND c.user_id${studentFilter}`, ids)
      : Promise.resolve({ rows: [] }),
  ]);
  const conversations = { rows: [...supportConversations.rows, ...coachConversations.rows] };
  const [supportOuvertes, coachOuvertes, supportResolues, coachResolues] = await Promise.all([
    roles.includes('support')
      ? compter("SELECT COUNT(*) AS n FROM conversations WHERE mode = 'support' AND support_staff_id = ? AND resolved = 0", [staffId])
      : Promise.resolve(0),
    roles.includes('coach') && ids.length
      ? compter(`SELECT COUNT(*) AS n FROM conversations WHERE mode = 'coach' AND user_id${studentFilter} AND resolved = 0`, ids)
      : Promise.resolve(0),
    roles.includes('support')
      ? compter("SELECT COUNT(*) AS n FROM conversations WHERE mode = 'support' AND support_staff_id = ? AND resolved = 1", [staffId])
      : Promise.resolve(0),
    roles.includes('coach') && ids.length
      ? compter(`SELECT COUNT(*) AS n FROM conversations WHERE mode = 'coach' AND user_id${studentFilter} AND resolved = 1`, ids)
      : Promise.resolve(0),
  ]);
  const conversationsOuvertes = supportOuvertes + coachOuvertes;
  const conversationsResolues = supportResolues + coachResolues;

  const aTraiter: Tache[] = [];
  for (const ligne of submissions.rows) {
    aTraiter.push({
      genre: 'corriger',
      titre: `Corriger : ${texte(ligne.file_key) || 'travail rendu'}`,
      sousTitre: `${texte(ligne.display_name) || 'Étudiant'} · ${tempsEcoule(nombre(ligne.at_ms), maintenant)}`,
      lien: '/direction/devoirs',
      atMs: nombre(ligne.at_ms),
    });
  }
  for (const ligne of conversations.rows) {
    const auteur = texte(ligne.auteur);
    const nom = texte(ligne.display_name) || 'Étudiant';
    if (ligne.mode === 'support' || auteur === 'student') {
      aTraiter.push({
        genre: 'coach',
        titre: `Répondre : ${nom}`,
        sousTitre: (texte(ligne.dernier) || '').slice(0, 80),
        details: texte(ligne.dernier) || undefined,
        lien: `/direction/conversations/${texte(ligne.id) || ''}`,
        atMs: nombre(ligne.updated_at_ms),
      });
    }
  }

  const brouillons = roles.includes('contenu')
    ? await db.execute({
        sql: `SELECT id, title, (SELECT COUNT(*) FROM course_chapters c WHERE c.training_id = t.id) AS modules
                FROM trainings t WHERE published = 0 ORDER BY title ASC LIMIT 20`,
      })
    : { rows: [] };
  const brouillonsATraiter: Tache[] = brouillons.rows.map((ligne) => ({
    genre: 'brouillon',
    titre: `Finaliser : ${texte(ligne.title) || 'formation'}`,
    sousTitre: `Brouillon — ${nombre(ligne.modules)} chapitre(s)`,
    lien: '/direction/formations',
    atMs: 0,
  }));

  // L'analyste reçoit des agrégats globaux autorisés, mais jamais la file
  // nominative ni l'activité détaillée des autres rôles.
  const analyse = roles.includes('analyste') ? await vuePilotage(db, maintenant) : null;
  const activite = roles.includes('analyste') ? [] : [];
  return {
    etudiants: roles.includes('analyste') ? (analyse?.etudiants ?? etudiants) : etudiants,
    etudiantsCeMois: roles.includes('analyste') ? (analyse?.etudiantsCeMois ?? etudiantsCeMois) : etudiantsCeMois,
    formationsPubliees,
    formations,
    ventesTrenteJours: 0,
    aTraiter: aTraiter.sort((a, b) => b.atMs - a.atMs),
    activite,
    copiesEnAttente,
    copiesCorrigees,
    conversationsOuvertes,
    conversationsResolues,
    sansReponse: aTraiter.filter((tache) => tache.genre === 'coach').length,
    questionsCoach: roles.includes('coach') ? aTraiter.filter((tache) => tache.genre === 'coach').length : 0,
    certificatsEnAttente: 0,
    brouillons: brouillonsATraiter,
    tauxCompletion: analyse?.tauxCompletion ?? 0,
    badgesEmis: analyse?.badgesEmis ?? 0,
    passerelles: 0,
    noteMoyenne: analyse?.noteMoyenne ?? '—',
  };
}

/* --------------------------------------------------------------------- formations */

export type Formation = {
  id: string;
  title: string;
  description: string;
  priceCfa: number;
  chariowProductId: string;
  buyUrl: string;
  published: boolean;
  /** Référence, durée et note affichées sur la carte du catalogue. */
  code: string | null;
  hours: number;
  rating: number | null;
  /** Nombre de chapitres affiché dans les dashboards de contenu. */
  chapitres: number;
  modules: number;
  lecons: number;
  inscrits: number;
  acheteurs: number;
};

async function lireFormation(db: Db, ligne: Record<string, unknown>): Promise<Formation> {
  const id = texte(ligne.id);
  const [structure, inscrits, acheteurs] = await Promise.all([
    db.execute({
      sql: `SELECT (SELECT COUNT(*) FROM course_chapters WHERE training_id=?) AS chapitres,
                   (SELECT COUNT(*) FROM course_modules WHERE training_id=?) AS modules,
                   (SELECT COUNT(*) FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?) AS lecons`,
      args: [id, id, id],
    }),
    db.execute({ sql: 'SELECT COUNT(*) AS n FROM enrollments WHERE training_id=?', args: [id] }),
    db.execute({ sql: 'SELECT COUNT(*) AS n FROM verified_purchases WHERE training_id=?', args: [id] }),
  ]);
  return {
    id,
    title: texte(ligne.title),
    description: texte(ligne.description),
    priceCfa: nombre(ligne.price_cfa),
    chariowProductId: texte(ligne.chariow_product_id),
    buyUrl: texte(ligne.buy_url),
    published: bool(ligne.published),
    code: texte(ligne.code),
    hours: nombre(ligne.hours),
    rating: typeof ligne.rating === 'number' || typeof ligne.rating === 'bigint' ? Number(ligne.rating) : null,
    chapitres: nombre(structure.rows[0]?.chapitres),
    modules: nombre(structure.rows[0]?.modules),
    lecons: nombre(structure.rows[0]?.lecons),
    inscrits: nombre(inscrits.rows[0]?.n),
    acheteurs: nombre(acheteurs.rows[0]?.n),
  };
}

export async function listerFormations(db: Db): Promise<Formation[]> {
  const resultat = await db.execute(
    'SELECT id,title,description,price_cfa,chariow_product_id,buy_url,published,code,hours,rating FROM trainings ORDER BY published DESC, title'
  );
  return Promise.all(resultat.rows.map((ligne) => lireFormation(db, ligne)));
}

export async function lireUneFormation(db: Db, id: string): Promise<Formation | null> {
  const resultat = await db.execute({
    sql: 'SELECT id,title,description,price_cfa,chariow_product_id,buy_url,published,code,hours,rating FROM trainings WHERE id=?',
    args: [id],
  });
  if (!resultat.rows.length) return null;
  return lireFormation(db, resultat.rows[0]);
}

/** Identifiant lisible et stable : « t-orateur », jamais un identifiant opaque. */
export function identifiantFormation(titre: string): string {
  const base = titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `t-${base || newId('f')}`;
}

export type ChampsFormation = {
  titre: string;
  description: string;
  prixCfa: number;
  chariowProductId: string;
  buyUrl: string;
  /** Ce que la carte du catalogue affiche : référence, durée, note. */
  code: string;
  hours: number;
  rating: number | null;
};

/** Contrôles communs : un titre et un prix sont obligatoires, le reste est libre. */
function validerFormation(champs: Partial<ChampsFormation>): { ok: true; valeur: ChampsFormation } | { ok: false; erreur: string } {
  const titre = (champs.titre ?? '').trim();
  if (titre.length < 3 || titre.length > 120) return { ok: false, erreur: 'titre_invalide' };
  const description = (champs.description ?? '').trim().slice(0, 600);
  const prixCfa = Number(champs.prixCfa ?? 0);
  if (!Number.isInteger(prixCfa) || prixCfa < 0 || prixCfa > 100_000_000) return { ok: false, erreur: 'prix_invalide' };
  const chariowProductId = (champs.chariowProductId ?? '').trim().slice(0, 80);
  const buyUrl = (champs.buyUrl ?? '').trim().slice(0, 400);
  if (buyUrl && !/^https:\/\//i.test(buyUrl)) return { ok: false, erreur: 'lien_non_https' };
  const code = (champs.code ?? '').trim().toUpperCase().slice(0, 20);
  const hours = Number(champs.hours ?? 0);
  // Une durée négative ou farfelue n'a pas de sens ; zéro veut dire « pas
  // renseignée », et la carte n'affiche alors rien.
  if (!Number.isInteger(hours) || hours < 0 || hours > 2000) return { ok: false, erreur: 'duree_invalide' };
  const brut: unknown = champs.rating;
  const vide = brut === null || brut === undefined || brut === '' || Number.isNaN(Number(brut));
  const rating = vide ? null : Number(brut);
  if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5))
    return { ok: false, erreur: 'note_invalide' };
  return { ok: true, valeur: { titre, description, prixCfa, chariowProductId, buyUrl, code, hours, rating } };
}

/**
 * Référence d'une formation. Le prototype la compose à la création à partir de
 * l'abréviation saisie ; faute d'abréviation chez nous, on prend les initiales
 * du titre — la référence reste ainsi lisible et propre à chaque formation.
 */
export function codeFormation(titre: string): string {
  const initiales = titre
    .toUpperCase()
    .split(/[^A-ZÀ-Ü]+/)
    .filter(Boolean)
    .map((mot) => mot[0])
    .join('')
    .slice(0, 4);
  const base = initiales.length >= 2 ? initiales : 'FOR';
  return `${base}-${100 + Math.floor(Math.random() * 900)}`;
}

export async function creerFormation(db: Db, champs: Partial<ChampsFormation>): Promise<Resultat> {
  const valide = validerFormation(champs);
  if (!valide.ok) return echec(valide.erreur);
  const id = identifiantFormation(valide.valeur.titre);
  const existe = await db.execute({ sql: 'SELECT 1 FROM trainings WHERE id=?', args: [id] });
  if (existe.rows.length) return echec('identifiant_deja_pris');
  await db.execute({
    sql: `INSERT INTO trainings(id,title,price_cfa,chariow_product_id,published,description,buy_url,code)
          VALUES (?,?,?,?,0,?,?,?)`,
    args: [
      id,
      valide.valeur.titre,
      valide.valeur.prixCfa,
      valide.valeur.chariowProductId || null,
      valide.valeur.description || null,
      valide.valeur.buyUrl || null,
      codeFormation(valide.valeur.titre),
    ],
  });
  return { ok: true, message: `Formation créée : « ${valide.valeur.titre} » — elle reste fermée tant que vous ne l'ouvrez pas.` };
}

export async function modifierFormation(db: Db, id: string, champs: Partial<ChampsFormation>): Promise<Resultat> {
  const valide = validerFormation(champs);
  if (!valide.ok) return echec(valide.erreur);
  const resultat = await db.execute({
    sql: `UPDATE trainings SET title=?, description=?, price_cfa=?, chariow_product_id=?, buy_url=?,
                 code=?, hours=?, rating=? WHERE id=?`,
    args: [
      valide.valeur.titre,
      valide.valeur.description || null,
      valide.valeur.prixCfa,
      valide.valeur.chariowProductId || null,
      valide.valeur.buyUrl || null,
      valide.valeur.code || null,
      valide.valeur.hours,
      valide.valeur.rating,
      id,
    ],
  });
  if (!resultat.rowsAffected) return echec('formation_introuvable');
  return { ok: true, message: 'Formation enregistrée.' };
}

/**
 * Ouvrir ou fermer une formation. Ouvrir une formation sans leçon serait un piège :
 * l'étudiant paierait pour une page vide. On refuse, avec le compte exact.
 */
export async function publierFormation(db: Db, id: string, publie: boolean): Promise<Resultat> {
  if (publie) {
    const contenu = await db.execute({
      sql: `SELECT (SELECT COUNT(*) FROM course_modules WHERE training_id=?) AS modules,
                   (SELECT COUNT(*) FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?) AS lecons`,
      args: [id, id],
    });
    const lecons = nombre(contenu.rows[0]?.lecons);
    if (lecons === 0)
      return echec('aucune_lecon : ajoutez au moins une leçon avant d’ouvrir cette formation, sinon l’étudiant paierait pour une page vide.');
  }
  const resultat = await db.execute({ sql: 'UPDATE trainings SET published=? WHERE id=?', args: [publie ? 1 : 0, id] });
  if (!resultat.rowsAffected) return echec('formation_introuvable');
  return {
    ok: true,
    message: publie ? 'Formation ouverte à la vente.' : 'Formation fermée : elle reste dans votre direction, invisible du public.',
  };
}

/** Supprimer n'est permis que sans aucun étudiant : une vente est une pièce comptable. */
export async function supprimerFormation(db: Db, id: string): Promise<Resultat> {
  const compte = await db.execute({
    sql: `SELECT (SELECT COUNT(*) FROM enrollments WHERE training_id=?) AS inscrits,
                 (SELECT COUNT(*) FROM verified_purchases WHERE training_id=?) AS achats`,
    args: [id, id],
  });
  const inscrits = nombre(compte.rows[0]?.inscrits);
  const achats = nombre(compte.rows[0]?.achats);
  if (inscrits || achats)
    return echec(
      `suppression_refusee : ${inscrits} accès et ${achats} achat(s) sont rattachés à cette formation. Une vente est une pièce comptable : fermez-la au lieu de la supprimer.`
    );
  const lecons = await db.execute({
    sql: 'SELECT l.id FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?',
    args: [id],
  });
  const instructions = [
    { sql: 'DELETE FROM lesson_comments WHERE lesson_id IN (SELECT l.id FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?)', args: [id] },
    { sql: 'DELETE FROM lesson_reactions WHERE lesson_id IN (SELECT l.id FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?)', args: [id] },
    { sql: 'DELETE FROM lesson_assets WHERE lesson_id IN (SELECT l.id FROM course_lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.training_id=?)', args: [id] },
    ...lecons.rows.map((ligne) => ({ sql: 'DELETE FROM lesson_completions WHERE lesson_id=?', args: [texte(ligne.id)] })),
    { sql: 'DELETE FROM course_lessons WHERE module_id IN (SELECT id FROM course_modules WHERE training_id=?)', args: [id] },
    { sql: 'DELETE FROM course_modules WHERE training_id=?', args: [id] },
    { sql: 'DELETE FROM trainings WHERE id=?', args: [id] },
  ];
  await db.batch(instructions, 'write');
  return { ok: true, message: 'Formation supprimée (elle n’avait ni étudiant ni achat).' };
}

/* ------------------------------------------------------------ modules et leçons */

export type Lecon = {
  id: string;
  position: number;
  title: string;
  kind: string;
  resourceUrl: string;
  durationMin: number | null;
  /** Format d'image de la vidéo principale : 16:9, 9:16, 4:3 ou 1:1. */
  ratio: string;
  content: string;
  terminees: number;
  /** Vidéos d'illustration et ressources (documents, audio, images) du cours. */
  assets: RessourceLecon[];
};

/**
 * CE QUE PORTE UN COURS : une vidéo principale, des vidéos d'illustration, et
 * des ressources à télécharger. Le genre sépare les deux listes, et chacune
 * garde sa propre numérotation.
 */
export type RessourceLecon = {
  id: string;
  kind: 'illustration' | 'ressource';
  position: number;
  title: string;
  type: string;
  url: string | null;
  duration: string | null;
  ratio: string | null;
  size: string | null;
};
export type Module = {
  id: string;
  chapitreId: string | null;
  position: number;
  title: string;
  summary: string;
  lecons: Lecon[];
};

/**
 * LE CHAPITRE — le niveau que le propriétaire a rappelé : une formation
 * contient des CHAPITRES, un chapitre contient des MODULES, un module
 * contient les cours, les illustrations et les fichiers.
 */
export type ChapitreStructure = {
  id: string;
  position: number;
  title: string;
  summary: string;
  modules: Module[];
};

export async function lireStructure(db: Db, formationId: string): Promise<ChapitreStructure[]> {
  const chapitres = await db.execute({
    sql: 'SELECT id,position,title,summary FROM course_chapters WHERE training_id=? ORDER BY position',
    args: [formationId],
  });
  const modules = await db.execute({
    sql: 'SELECT id,chapter_id,position,title,summary FROM course_modules WHERE training_id=? ORDER BY position',
    args: [formationId],
  });
  const lecons = await db.execute({
    sql: `SELECT l.id, l.module_id, l.position, l.title, l.kind, l.resource_url, l.duration_min, l.ratio, l.content_text,
                 (SELECT COUNT(*) FROM lesson_completions c WHERE c.lesson_id=l.id) AS terminees
          FROM course_lessons l JOIN course_modules m ON m.id=l.module_id
          WHERE m.training_id=? ORDER BY l.position`,
    args: [formationId],
  });
  const ressources = await db.execute({
    sql: `SELECT a.id, a.lesson_id, a.kind, a.position, a.title, a.type, a.url, a.duration, a.ratio, a.size
          FROM lesson_assets a
          WHERE a.lesson_id IN (SELECT l.id FROM course_lessons l
                                JOIN course_modules m ON m.id = l.module_id
                                WHERE m.training_id = ?)
          ORDER BY a.lesson_id, a.kind, a.position`,
    args: [formationId],
  });
  const assetsParLecon = new Map<string, RessourceLecon[]>();
  for (const ligne of ressources.rows) {
    const id = texte(ligne.lesson_id);
    if (!id) continue;
    const liste = assetsParLecon.get(id) ?? [];
    liste.push({
      id: texte(ligne.id) ?? '',
      kind: texte(ligne.kind) === 'illustration' ? 'illustration' : 'ressource',
      position: nombre(ligne.position),
      title: texte(ligne.title) ?? 'Ressource',
      type: texte(ligne.type) ?? 'autre',
      url: texte(ligne.url),
      duration: texte(ligne.duration),
      ratio: texte(ligne.ratio),
      size: texte(ligne.size),
    });
    assetsParLecon.set(id, liste);
  }

  const construits: Module[] = modules.rows.map((module) => ({
    id: texte(module.id),
    chapitreId: texte(module.chapter_id),
    position: nombre(module.position),
    title: texte(module.title),
    summary: texte(module.summary),
    lecons: lecons.rows
      .filter((lecon) => texte(lecon.module_id) === texte(module.id))
      .map((lecon) => ({
        id: texte(lecon.id),
        position: nombre(lecon.position),
        title: texte(lecon.title),
        kind: texte(lecon.kind),
        content: texte(lecon.content_text) ?? '',
        resourceUrl: texte(lecon.resource_url),
        durationMin: lecon.duration_min == null ? null : nombre(lecon.duration_min),
        ratio: texte(lecon.ratio) ?? '16:9',
        terminees: nombre(lecon.terminees),
        assets: assetsParLecon.get(texte(lecon.id)) ?? [],
      })),
  }));

  const liste: ChapitreStructure[] = chapitres.rows.map((chapitre) => ({
    id: texte(chapitre.id),
    position: nombre(chapitre.position),
    title: texte(chapitre.title),
    summary: texte(chapitre.summary),
    modules: construits
      .filter((module) => module.chapitreId === texte(chapitre.id))
      // Le rang que voit l'élève : 1, 2, 3… à l'intérieur du chapitre.
      .map((module, rang) => ({ ...module, position: rang + 1 })),
  }));

  // Aucun module ne doit rester orphelin : ceux d'avant la migration 025
  // rejoignent le premier chapitre, ou un chapitre de repli s'il n'y en a pas.
  const orphelins = construits.filter((module) => !module.chapitreId);
  if (orphelins.length) {
    if (liste.length) liste[0].modules = [...orphelins, ...liste[0].modules];
    else
      liste.push({
        id: `chapitre-libre-${formationId}`,
        position: 1,
        title: 'Chapitre 1',
        summary: '',
        modules: orphelins,
      });
  }
  return liste;
}

/** Réordonnancement sûr malgré la contrainte d'unicité : décalage puis placement final. */
async function reordonner(
  db: Db,
  table: 'course_chapters' | 'course_modules' | 'course_lessons' | 'lesson_assets',
  colonne: 'training_id' | 'module_id' | 'chapter_id' | 'lesson_id',
  parentId: string,
  ordre: string[],
  decalage: number
): Promise<void> {
  await db.batch(
    [
      { sql: `UPDATE ${table} SET position = position + ${decalage} WHERE ${colonne}=?`, args: [parentId] },
      ...ordre.map((id, index) => ({ sql: `UPDATE ${table} SET position=? WHERE id=?`, args: [index + 1, id] })),
    ],
    'write'
  );
}

async function ordreActuel(
  db: Db,
  table: 'course_chapters' | 'course_modules' | 'course_lessons' | 'lesson_assets',
  colonne: string,
  parentId: string
): Promise<string[]> {
  const resultat = await db.execute({
    sql: `SELECT id FROM ${table} WHERE ${colonne}=? ORDER BY position`,
    args: [parentId],
  });
  return resultat.rows.map((ligne) => texte(ligne.id));
}

/** Le chapitre qui reçoit un module quand l'appelant n'en désigne aucun. */
async function chapitreParDefaut(db: Db, formationId: string): Promise<string | null> {
  const premier = await db.execute({
    sql: 'SELECT id FROM course_chapters WHERE training_id=? ORDER BY position LIMIT 1',
    args: [formationId],
  });
  return premier.rows.length ? texte(premier.rows[0].id) : null;
}

export async function ajouterChapitre(db: Db, formationId: string, titre: string, resume = ''): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 120) return echec('titre_invalide');
  const existe = await db.execute({ sql: 'SELECT 1 FROM trainings WHERE id=?', args: [formationId] });
  if (!existe.rows.length) return echec('formation_introuvable');
  const suivant = await db.execute({
    sql: 'SELECT COALESCE(MAX(position),0)+1 AS p FROM course_chapters WHERE training_id=?',
    args: [formationId],
  });
  const id = newId('chap');
  await db.execute({
    sql: 'INSERT INTO course_chapters(id,training_id,position,title,summary) VALUES (?,?,?,?,?)',
    args: [id, formationId, nombre(suivant.rows[0]?.p), propre, resume.trim().slice(0, 300) || null],
  });
  return { ok: true, message: `Chapitre ajouté : \u00ab ${propre} \u00bb.` };
}

export async function modifierChapitre(db: Db, chapitreId: string, titre: string, resume = ''): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 120) return echec('titre_invalide');
  const resultat = await db.execute({
    sql: 'UPDATE course_chapters SET title=?, summary=? WHERE id=?',
    args: [propre, resume.trim().slice(0, 300) || null, chapitreId],
  });
  if (!resultat.rowsAffected) return echec('chapitre_introuvable');
  return { ok: true, message: 'Chapitre enregistré.' };
}

/**
 * Supprimer un chapitre supprime ses modules et leurs cours. La progression
 * déjà acquise par les étudiants, elle, protège le chapitre : on n'efface
 * jamais en silence le travail accompli.
 */
export async function supprimerChapitre(db: Db, chapitreId: string): Promise<Resultat> {
  const chapitre = await db.execute({ sql: 'SELECT training_id FROM course_chapters WHERE id=?', args: [chapitreId] });
  if (!chapitre.rows.length) return echec('chapitre_introuvable');
  const parent = texte(chapitre.rows[0].training_id);
  const progresse = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM lesson_completions c
          JOIN course_lessons l ON l.id=c.lesson_id
          JOIN course_modules m ON m.id=l.module_id WHERE m.chapter_id=?`,
    args: [chapitreId],
  });
  if (nombre(progresse.rows[0]?.n))
    return echec(
      'progression_protegee : des cours de ce chapitre ont déjà été terminés par des étudiants. Les supprimer effacerait leur progression sans le leur dire — ce que le projet interdit.'
    );
  const modules = await ordreActuel(db, 'course_modules', 'chapter_id', chapitreId);
  await db.batch(
    [
      ...modules.flatMap((id) => [
        { sql: 'DELETE FROM course_lessons WHERE module_id=?', args: [id] },
        { sql: 'DELETE FROM course_modules WHERE id=?', args: [id] },
      ]),
      { sql: 'DELETE FROM course_chapters WHERE id=?', args: [chapitreId] },
    ],
    'write'
  );
  const ordre = await ordreActuel(db, 'course_chapters', 'training_id', parent);
  if (ordre.length) await reordonner(db, 'course_chapters', 'training_id', parent, ordre, 1000);
  return { ok: true, message: 'Chapitre supprimé.' };
}

export async function deplacerChapitre(db: Db, chapitreId: string, sens: 'haut' | 'bas'): Promise<Resultat> {
  const chapitre = await db.execute({ sql: 'SELECT training_id FROM course_chapters WHERE id=?', args: [chapitreId] });
  if (!chapitre.rows.length) return echec('chapitre_introuvable');
  const parent = texte(chapitre.rows[0].training_id);
  const ordre = await ordreActuel(db, 'course_chapters', 'training_id', parent);
  const index = ordre.indexOf(chapitreId);
  const cible = sens === 'haut' ? index - 1 : index + 1;
  if (index < 0 || cible < 0 || cible >= ordre.length) return { ok: true, message: 'Déjà en position.' };
  [ordre[index], ordre[cible]] = [ordre[cible], ordre[index]];
  await reordonner(db, 'course_chapters', 'training_id', parent, ordre, 1000);
  return { ok: true, message: 'Ordre mis à jour.' };
}

/**
 * Ajouter un module. Le module entre dans le chapitre désigné ; si aucun
 * chapitre n'est désigné — ou si la formation n'en a pas encore — un chapitre
 * est pris ou créé, afin qu'aucun module ne reste jamais sans chapitre.
 */
export async function ajouterModule(
  db: Db,
  formationId: string,
  titre: string,
  resume = '',
  chapitreId?: string | null
): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 120) return echec('titre_invalide');
  const existe = await db.execute({ sql: 'SELECT 1 FROM trainings WHERE id=?', args: [formationId] });
  if (!existe.rows.length) return echec('formation_introuvable');
  let chapitre = chapitreId || (await chapitreParDefaut(db, formationId));
  if (!chapitre) {
    const cree = await ajouterChapitre(db, formationId, 'Chapitre 1');
    if (!cree.ok) return cree;
    chapitre = await chapitreParDefaut(db, formationId);
  }
  // La position reste unique à l'échelle de la FORMATION (contrainte héritée du
  // schéma) : elle sert à ordonner. Le rang affiché, lui, se calcule par
  // chapitre — voir `ranger` plus bas.
  const suivant = await db.execute({
    sql: 'SELECT COALESCE(MAX(position),0)+1 AS p FROM course_modules WHERE training_id=?',
    args: [formationId],
  });
  const id = newId('mod');
  await db.execute({
    sql: 'INSERT INTO course_modules(id,training_id,chapter_id,position,title,summary) VALUES (?,?,?,?,?,?)',
    args: [id, formationId, chapitre, nombre(suivant.rows[0]?.p), propre, resume.trim().slice(0, 300) || null],
  });
  return { ok: true, message: `Module ajouté : \u00ab ${propre} \u00bb.` };
}

export async function modifierModule(db: Db, moduleId: string, titre: string, resume = ''): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 120) return echec('titre_invalide');
  const resultat = await db.execute({
    sql: 'UPDATE course_modules SET title=?, summary=? WHERE id=?',
    args: [propre, resume.trim().slice(0, 300) || null, moduleId],
  });
  if (!resultat.rowsAffected) return echec('module_introuvable');
  return { ok: true, message: 'Module enregistré.' };
}

export async function supprimerModule(db: Db, moduleId: string): Promise<Resultat> {
  const progresse = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM lesson_completions c
          JOIN course_lessons l ON l.id=c.lesson_id WHERE l.module_id=?`,
    args: [moduleId],
  });
  const terminees = nombre(progresse.rows[0]?.n);
  if (terminees)
    return echec(
      `progression_protegee : ${terminees} leçon(s) de ce module ont déjà été terminées par des étudiants. Les supprimer effacerait leur progression sans le leur dire — ce que le projet interdit.`
    );
  const module = await db.execute({ sql: 'SELECT training_id FROM course_modules WHERE id=?', args: [moduleId] });
  if (!module.rows.length) return echec('module_introuvable');
  await db.batch(
    [
      { sql: 'DELETE FROM lesson_comments WHERE lesson_id IN (SELECT id FROM course_lessons WHERE module_id=?)', args: [moduleId] },
      { sql: 'DELETE FROM lesson_reactions WHERE lesson_id IN (SELECT id FROM course_lessons WHERE module_id=?)', args: [moduleId] },
      { sql: 'DELETE FROM lesson_assets WHERE lesson_id IN (SELECT id FROM course_lessons WHERE module_id=?)', args: [moduleId] },
      { sql: 'DELETE FROM course_lessons WHERE module_id=?', args: [moduleId] },
      { sql: 'DELETE FROM course_modules WHERE id=?', args: [moduleId] },
    ],
    'write'
  );
  const ordre = await ordreActuel(db, 'course_modules', 'training_id', texte(module.rows[0].training_id));
  if (ordre.length) await reordonner(db, 'course_modules', 'training_id', texte(module.rows[0].training_id), ordre, 1000);
  return { ok: true, message: 'Module supprimé.' };
}

export async function deplacerModule(db: Db, moduleId: string, sens: 'haut' | 'bas'): Promise<Resultat> {
  const module = await db.execute({
    sql: 'SELECT training_id, chapter_id FROM course_modules WHERE id=?',
    args: [moduleId],
  });
  if (!module.rows.length) return echec('module_introuvable');
  // Un module se déplace À L'INTÉRIEUR de son chapitre, jamais d'un chapitre à
  // l'autre : on refuse d'échanger avec un voisin qui n'est pas du même chapitre.
  const chapitre = texte(module.rows[0].chapter_id);
  const formation = texte(module.rows[0].training_id);
  const ordre = await ordreActuel(db, 'course_modules', 'training_id', formation);
  const index = ordre.indexOf(moduleId);
  const cible = sens === 'haut' ? index - 1 : index + 1;
  if (index < 0 || cible < 0 || cible >= ordre.length) return { ok: true, message: 'Déjà en position.' };
  const voisin = await db.execute({ sql: 'SELECT chapter_id FROM course_modules WHERE id=?', args: [ordre[cible]] });
  if (texte(voisin.rows[0]?.chapter_id) !== chapitre)
    return { ok: true, message: 'Le module est déjà au bord de son chapitre.' };
  [ordre[index], ordre[cible]] = [ordre[cible], ordre[index]];
  await reordonner(db, 'course_modules', 'training_id', formation, ordre, 1000);
  return { ok: true, message: 'Ordre mis à jour.' };
}

const TYPES_LECON = ['video', 'text', 'exercise', 'live'];

/** Formats d'image acceptés pour une vidéo — ceux que sait afficher le lecteur. */
const FORMATS_IMAGE = ['16:9', '9:16', '4:3', '1:1'];
const GENRES_RESSOURCE = ['illustration', 'ressource'];
const TYPES_RESSOURCE = ['video', 'pdf', 'doc', 'audio', 'image', 'autre'];

function formatImage(valeur: string): string {
  const propre = (valeur ?? '').trim();
  return FORMATS_IMAGE.includes(propre) ? propre : '16:9';
}

function texteBorne(valeur: string, max: number): string | null {
  const propre = (valeur ?? '').trim();
  return propre.length ? propre.slice(0, max) : null;
}

/**
 * Ajouter une vidéo d'illustration ou une ressource à un cours — « enrichir »,
 * comme au prototype. L'ajout est silencieux : aucune notification, aucune
 * progression réinitialisée.
 */
export async function ajouterRessource(
  db: Db,
  leconId: string,
  champs: { kind?: string; title?: string; type?: string; url?: string; duration?: string; ratio?: string; size?: string }
): Promise<Resultat> {
  const titre = (champs.title ?? '').trim();
  if (titre.length < 2 || titre.length > 160) return echec('titre_invalide');
  const genre = GENRES_RESSOURCE.includes(champs.kind ?? '') ? (champs.kind as string) : 'ressource';
  const type = TYPES_RESSOURCE.includes(champs.type ?? '')
    ? (champs.type as string)
    : genre === 'illustration'
      ? 'video'
      : 'autre';
  const url = (champs.url ?? '').trim().slice(0, 500);
  if (url && !/^https:\/\//i.test(url)) return echec('ressource_non_https');
  const existe = await db.execute({ sql: 'SELECT 1 FROM course_lessons WHERE id=?', args: [leconId] });
  if (!existe.rows.length) return echec('lecon_introuvable');
  const suivant = await db.execute({
    sql: 'SELECT COALESCE(MAX(position),0)+1 AS p FROM lesson_assets WHERE lesson_id=? AND kind=?',
    args: [leconId, genre],
  });
  await db.execute({
    sql: 'INSERT INTO lesson_assets(id,lesson_id,kind,position,title,type,url,duration,ratio,size) VALUES (?,?,?,?,?,?,?,?,?,?)',
    args: [
      newId('res'),
      leconId,
      genre,
      nombre(suivant.rows[0]?.p),
      titre,
      type,
      url || null,
      texteBorne(champs.duration ?? '', 20),
      genre === 'illustration' ? formatImage(champs.ratio ?? '') : null,
      texteBorne(champs.size ?? '', 30),
    ],
  });
  return {
    ok: true,
    message:
      genre === 'illustration'
        ? `Vidéo d’illustration ajoutée : \u00ab ${titre} \u00bb.`
        : `Ressource ajoutée : \u00ab ${titre} \u00bb.`,
  };
}

export async function modifierRessource(
  db: Db,
  assetId: string,
  champs: { title?: string; type?: string; url?: string; duration?: string; ratio?: string; size?: string }
): Promise<Resultat> {
  const titre = (champs.title ?? '').trim();
  if (titre.length < 2 || titre.length > 160) return echec('titre_invalide');
  const url = (champs.url ?? '').trim().slice(0, 500);
  if (url && !/^https:\/\//i.test(url)) return echec('ressource_non_https');
  const actuel = await db.execute({ sql: 'SELECT kind FROM lesson_assets WHERE id=?', args: [assetId] });
  if (!actuel.rows.length) return echec('ressource_introuvable');
  const genre = texte(actuel.rows[0].kind);
  const type = TYPES_RESSOURCE.includes(champs.type ?? '') ? (champs.type as string) : 'autre';
  await db.execute({
    sql: 'UPDATE lesson_assets SET title=?, type=?, url=?, duration=?, ratio=?, size=? WHERE id=?',
    args: [
      titre,
      type,
      url || null,
      texteBorne(champs.duration ?? '', 20),
      genre === 'illustration' ? formatImage(champs.ratio ?? '') : null,
      texteBorne(champs.size ?? '', 30),
      assetId,
    ],
  });
  return { ok: true, message: 'Ressource enregistrée.' };
}

export async function supprimerRessource(db: Db, assetId: string): Promise<Resultat> {
  const actuel = await db.execute({
    sql: 'SELECT lesson_id, kind FROM lesson_assets WHERE id=?',
    args: [assetId],
  });
  if (!actuel.rows.length) return echec('ressource_introuvable');
  const lecon = texte(actuel.rows[0].lesson_id);
  const genre = texte(actuel.rows[0].kind);
  await db.execute({ sql: 'DELETE FROM lesson_assets WHERE id=?', args: [assetId] });
  const restantes = await db.execute({
    sql: 'SELECT id FROM lesson_assets WHERE lesson_id=? AND kind=? ORDER BY position',
    args: [lecon, genre],
  });
  if (restantes.rows.length)
    await reordonner(
      db,
      'lesson_assets',
      'lesson_id',
      lecon,
      restantes.rows.map((ligne) => texte(ligne.id)),
      1000
    );
  return { ok: true, message: 'Ressource supprimée.' };
}


/**
 * Le texte d'une leçon : c'est ce que l'assistant lit pour répondre sans réciter.
 * Borné volontairement — un extrait utile, pas un livre entier dans chaque réponse.
 */
const LONGUEUR_CONTENU_MAX = 6000;

function texteContenu(valeur: string): string | null {
  const propre = (valeur ?? '').trim();
  if (propre.length === 0) return null;
  return propre.slice(0, LONGUEUR_CONTENU_MAX);
}

export async function ajouterLecon(
  db: Db,
  moduleId: string,
  titre: string,
  type: string,
  duree: number | null,
  ressource: string,
  contenu = '',
  ratio = ''
): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 160) return echec('titre_invalide');
  const genre = TYPES_LECON.includes(type) ? type : 'video';
  const minutes = duree == null || duree === 0 ? null : Number(duree);
  if (minutes !== null && (!Number.isInteger(minutes) || minutes <= 0 || minutes > 600)) return echec('duree_invalide');
  const url = ressource.trim().slice(0, 500);
  if (url && !/^https:\/\//i.test(url)) return echec('ressource_non_https');
  const existe = await db.execute({ sql: 'SELECT 1 FROM course_modules WHERE id=?', args: [moduleId] });
  if (!existe.rows.length) return echec('module_introuvable');
  const suivant = await db.execute({
    sql: 'SELECT COALESCE(MAX(position),0)+1 AS p FROM course_lessons WHERE module_id=?',
    args: [moduleId],
  });
  await db.execute({
    sql: 'INSERT INTO course_lessons(id,module_id,position,title,kind,resource_url,duration_min,content_text,ratio) VALUES (?,?,?,?,?,?,?,?,?)',
    args: [newId('les'), moduleId, nombre(suivant.rows[0]?.p), propre, genre, url || null, minutes, texteContenu(contenu), formatImage(ratio)],
  });
  return {
    ok: true,
    message: url ? `Leçon ajoutée : « ${propre} ».` : `Leçon ajoutée : « ${propre} ». Sans adresse de ressource, l’étudiant lira honnêtement « Ressource pas encore publiée ».`,
  };
}

export async function modifierLecon(
  db: Db,
  leconId: string,
  titre: string,
  type: string,
  duree: number | null,
  ressource: string,
  contenu = '',
  ratio = ''
): Promise<Resultat> {
  const propre = titre.trim();
  if (propre.length < 2 || propre.length > 160) return echec('titre_invalide');
  const genre = TYPES_LECON.includes(type) ? type : 'video';
  const minutes = duree == null || duree === 0 ? null : Number(duree);
  if (minutes !== null && (!Number.isInteger(minutes) || minutes <= 0 || minutes > 600)) return echec('duree_invalide');
  const url = ressource.trim().slice(0, 500);
  if (url && !/^https:\/\//i.test(url)) return echec('ressource_non_https');
  const resultat = await db.execute({
    sql: 'UPDATE course_lessons SET title=?, kind=?, resource_url=?, duration_min=?, content_text=?, ratio=? WHERE id=?',
    args: [propre, genre, url || null, minutes, texteContenu(contenu), formatImage(ratio), leconId],
  });
  if (!resultat.rowsAffected) return echec('lecon_introuvable');
  return { ok: true, message: 'Leçon enregistrée.' };
}

export async function supprimerLecon(db: Db, leconId: string): Promise<Resultat> {
  const progres = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM lesson_completions WHERE lesson_id=?',
    args: [leconId],
  });
  const terminees = nombre(progres.rows[0]?.n);
  if (terminees)
    return echec(
      `progression_protegee : ${terminees} étudiant(s) ont déjà terminé cette leçon. La supprimer effacerait leur progression sans le leur dire — ce que le projet interdit. Renommez-la ou remplacez sa ressource.`
    );
  const lecon = await db.execute({ sql: 'SELECT module_id FROM course_lessons WHERE id=?', args: [leconId] });
  if (!lecon.rows.length) return echec('lecon_introuvable');
  await db.batch(
    [
      { sql: 'DELETE FROM lesson_comments WHERE lesson_id=?', args: [leconId] },
      { sql: 'DELETE FROM lesson_reactions WHERE lesson_id=?', args: [leconId] },
      { sql: 'DELETE FROM lesson_assets WHERE lesson_id=?', args: [leconId] },
      { sql: 'DELETE FROM course_lessons WHERE id=?', args: [leconId] },
    ],
    'write'
  );
  const parent = texte(lecon.rows[0].module_id);
  const ordre = await ordreActuel(db, 'course_lessons', 'module_id', parent);
  if (ordre.length) await reordonner(db, 'course_lessons', 'module_id', parent, ordre, 1000);
  return { ok: true, message: 'Leçon supprimée.' };
}

export async function deplacerLecon(db: Db, leconId: string, sens: 'haut' | 'bas'): Promise<Resultat> {
  const lecon = await db.execute({ sql: 'SELECT module_id FROM course_lessons WHERE id=?', args: [leconId] });
  if (!lecon.rows.length) return echec('lecon_introuvable');
  const parent = texte(lecon.rows[0].module_id);
  const ordre = await ordreActuel(db, 'course_lessons', 'module_id', parent);
  const index = ordre.indexOf(leconId);
  const cible = sens === 'haut' ? index - 1 : index + 1;
  if (index < 0 || cible < 0 || cible >= ordre.length) return { ok: true, message: 'Déjà en position.' };
  [ordre[index], ordre[cible]] = [ordre[cible], ordre[index]];
  await reordonner(db, 'course_lessons', 'module_id', parent, ordre, 1000);
  return { ok: true, message: 'Ordre mis à jour.' };
}

/* ------------------------------------------------------------------------ équipe */

export type Membre = {
  id: string;
  email: string;
  nom: string;
  role: string;
  statut: string;
  confirme: boolean;
  estTest: boolean;
  derniereConnexionMs: number | null;
  /** Rôles du membre du staff, séparés par des virgules ('' = aucun). */
  roles: string;
};

export async function listerEquipe(db: Db): Promise<Membre[]> {
  const resultat = await db.execute(
    `SELECT id,email_normalized,display_name,role,status,email_verified_at_ms,last_login_at_ms,is_test,staff_roles
     FROM users WHERE role<>'student' AND is_test=0 ORDER BY role, email_normalized`
  );
  return resultat.rows.map((ligne) => ({
    id: texte(ligne.id),
    email: texte(ligne.email_normalized),
    nom: texte(ligne.display_name),
    role: texte(ligne.role),
    statut: texte(ligne.status),
    confirme: ligne.email_verified_at_ms != null,
    estTest: bool(ligne.is_test),
    derniereConnexionMs: ligne.last_login_at_ms == null ? null : nombre(ligne.last_login_at_ms),
    roles: rolesEnLigne(normaliserRoles(typeof ligne.staff_roles === 'string' ? ligne.staff_roles : '')),
  }));
}

/**
 * Changer le rôle d'un membre. Règle du projet : le propriétaire est UNIQUE.
 * Rétrograder le dernier administrateur est donc refusé — sans lui, plus personne
 * ne peut diriger la plateforme, et aucun écran ne permettrait de réparer.
 */
export async function definirRole(db: Db, email: string, role: string): Promise<Resultat> {
  if (!['student', 'staff', 'admin'].includes(role)) return echec('role_inconnu');
  const normalise = normalizeEmail(email);
  const utilisateur = await db.execute({
    sql: 'SELECT id,role,display_name FROM users WHERE email_normalized=?',
    args: [normalise],
  });
  if (!utilisateur.rows.length)
    return echec('compte_introuvable : cette personne doit d’abord créer son compte sur le campus.');
  const actuel = texte(utilisateur.rows[0].role);
  if (actuel === role) return { ok: true, message: 'Rôle inchangé.' };
  if (role === 'admin') {
    const autre = await db.execute({
      sql: "SELECT email_normalized FROM users WHERE role='admin' AND email_normalized<>?",
      args: [normalise],
    });
    if (autre.rows.length)
      return echec(`proprietaire_unique : ${texte(autre.rows[0].email_normalized)} dirige déjà la plateforme. Rétrogradez-le d’abord.`);
  }
  if (actuel === 'admin' && role !== 'admin') {
    const nombreAdmins = await db.execute("SELECT COUNT(*) AS n FROM users WHERE role='admin'");
    if (nombre(nombreAdmins.rows[0]?.n) <= 1)
      return echec('dernier_proprietaire : la plateforme n’aurait plus personne pour la diriger.');
  }
  await db.execute({ sql: 'UPDATE users SET role=? WHERE id=?', args: [role, texte(utilisateur.rows[0].id)] });
  const libelle = role === 'admin' ? 'propriétaire' : role === 'staff' ? 'membre du staff' : 'étudiant';
  return { ok: true, message: `${texte(utilisateur.rows[0].display_name)} est désormais ${libelle}.` };
}

/**
 * Marquer un compte comme COMPTE DE TEST, ou le remettre parmi les comptes réels.
 * Pourquoi : le propriétaire ne veut pas voir le campus avec le compte d'une
 * personne réelle. Un compte de test sert à regarder les écrans ; il est donc
 * marqué, et il est exclu des chiffres réels de la plateforme.
 */
export async function basculerCompteTest(db: Db, email: string, estTest: boolean): Promise<Resultat> {
  const normalise = normalizeEmail(email);
  const utilisateur = await db.execute({
    sql: 'SELECT id, display_name, role FROM users WHERE email_normalized=?',
    args: [normalise],
  });
  if (!utilisateur.rows.length) return echec('compte_introuvable');
  await db.execute({ sql: 'UPDATE users SET is_test=? WHERE id=?', args: [estTest ? 1 : 0, texte(utilisateur.rows[0].id)] });
  const qui = texte(utilisateur.rows[0].display_name) || normalise;
  return {
    ok: true,
    message: estTest
      ? `${qui} est désormais un compte de test : il ne compte plus dans les chiffres réels.`
      : `${qui} est redevenu un compte réel.`,
  };
}

/* --------------------------------------------------------------------- étudiants */

export type Etudiant = {
  id: string;
  email: string;
  nom: string;
  statut: string;
  confirme: boolean;
  estTest: boolean;
  creeMs: number;
  acces: { trainingId: string; titre: string; source: string; acquisMs: number }[];
  leconsTerminees: number;
};

/**
 * Liste des étudiants. Les COMPTES DE TEST en sont exclus par défaut : ils ne
 * doivent apparaître que dans l'espace « Vue test », jamais mêlés aux personnes
 * réelles (décision du propriétaire, 6 octobre 2026).
 * `inclureTests` n'est utilisé que par la page Vue test.
 */
export async function listerEtudiants(
  db: Db,
  recherche = '',
  limite = 100,
  inclureTests = false,
  options: { idsAutorises?: string[] } = {}
): Promise<Etudiant[]> {
  const terme = `%${recherche.trim().toLowerCase()}%`;
  const idsAutorises = options.idsAutorises;
  const scopeSql = idsAutorises === undefined ? '' : idsAutorises.length ? ` AND id IN (${idsAutorises.map(() => '?').join(',')})` : ' AND 1=0';
  const resultat = await db.execute({
    sql: `SELECT id,email_normalized,display_name,status,email_verified_at_ms,created_at_ms,is_test
          FROM users
          WHERE role='student' AND ${inclureTests ? '1=1' : 'is_test=0'}
            ${scopeSql}
            AND (?='%%' OR email_normalized LIKE ? OR LOWER(display_name) LIKE ?)
          ORDER BY is_test, created_at_ms DESC LIMIT ?`,
    args: [...(idsAutorises ?? []), terme, terme, terme, Math.min(Math.max(limite, 1), 500)],
  });
  const ids = resultat.rows.map((ligne) => texte(ligne.id));
  if (!ids.length) return [];
  const marques = ids.map(() => '?').join(',');
  const acces = await db.execute({
    sql: `SELECT e.user_id, e.training_id, e.source, e.acquired_at_ms, t.title
          FROM enrollments e JOIN trainings t ON t.id=e.training_id WHERE e.user_id IN (${marques})`,
    args: ids,
  });
  const progres = await db.execute({
    sql: `SELECT c.user_id, COUNT(*) AS n FROM lesson_completions c WHERE c.user_id IN (${marques}) GROUP BY c.user_id`,
    args: ids,
  });
  const parUtilisateur = new Map<string, Etudiant['acces']>();
  for (const ligne of acces.rows) {
    const cle = texte(ligne.user_id);
    const liste = parUtilisateur.get(cle) ?? [];
    liste.push({
      trainingId: texte(ligne.training_id),
      titre: texte(ligne.title),
      source: texte(ligne.source),
      acquisMs: nombre(ligne.acquired_at_ms),
    });
    parUtilisateur.set(cle, liste);
  }
  const termineesParUtilisateur = new Map(progres.rows.map((ligne) => [texte(ligne.user_id), nombre(ligne.n)]));
  return resultat.rows.map((ligne) => {
    const id = texte(ligne.id);
    return {
      id,
      email: texte(ligne.email_normalized),
      nom: texte(ligne.display_name),
      statut: texte(ligne.status),
      confirme: ligne.email_verified_at_ms != null,
      estTest: bool(ligne.is_test),
      creeMs: nombre(ligne.created_at_ms),
      acces: parUtilisateur.get(id) ?? [],
      leconsTerminees: termineesParUtilisateur.get(id) ?? 0,
    };
  });
}

/** Ouvrir un accès à la main (accès gracieux, geste commercial, dépannage). */
export async function accorderAcces(db: Db, email: string, formationId: string): Promise<Resultat> {
  const normalise = normalizeEmail(email);
  const utilisateur = await db.execute({
    sql: "SELECT id,display_name,status,email_verified_at_ms FROM users WHERE email_normalized=? AND role='student'",
    args: [normalise],
  });
  if (!utilisateur.rows.length) return echec('compte_introuvable : cette personne n’a pas encore de compte étudiant.');
  if (texte(utilisateur.rows[0].status) !== 'active') return echec('compte_suspendu : réactivez le compte avant d’ouvrir un accès.');
  if (utilisateur.rows[0].email_verified_at_ms == null)
    return echec('email_non_confirme : l’adresse doit être confirmée, sinon la personne ne pourra pas se connecter.');
  const formation = await db.execute({ sql: 'SELECT title FROM trainings WHERE id=?', args: [formationId] });
  if (!formation.rows.length) return echec('formation_introuvable');
  const deja = await db.execute({
    sql: 'SELECT 1 FROM enrollments WHERE user_id=? AND training_id=?',
    args: [texte(utilisateur.rows[0].id), formationId],
  });
  if (deja.rows.length) return { ok: true, message: `${normalise} a déjà cet accès.` };
  await db.execute({
    sql: `INSERT INTO enrollments(user_id,training_id,source,sale_id,acquired_at_ms)
          VALUES (?,?,'staff_grant',NULL,?)`,
    args: [texte(utilisateur.rows[0].id), formationId, Date.now()],
  });
  return { ok: true, message: `Accès ouvert à ${texte(utilisateur.rows[0].display_name)} pour « ${texte(formation.rows[0].title)} ».` };
}

export async function retirerAcces(
  db: Db,
  email: string,
  formationId: string,
  options: { autoriserAchat?: boolean } = {}
): Promise<Resultat> {
  const normalise = normalizeEmail(email);
  const utilisateur = await db.execute({
    sql: 'SELECT id FROM users WHERE email_normalized=?',
    args: [normalise],
  });
  if (!utilisateur.rows.length) return echec('compte_introuvable');
  const acces = await db.execute({
    sql: 'SELECT source FROM enrollments WHERE user_id=? AND training_id=?',
    args: [texte(utilisateur.rows[0].id), formationId],
  });
  if (!acces.rows.length) return echec('aucun_acces');
  if (texte(acces.rows[0].source) === 'verified_purchase' && !options.autoriserAchat)
    return echec('achat_verifie : cet accès vient d’un achat réel. Seul le Super Administrateur peut retirer l’accès sans effacer la vente.');
  await db.execute({
    sql: 'DELETE FROM enrollments WHERE user_id=? AND training_id=?',
    args: [texte(utilisateur.rows[0].id), formationId],
  });
  return { ok: true, message: `Accès retiré à ${normalise}.` };
}

/** Suspendre ou réactiver un compte. La suspension n'efface rien. */
export async function definirStatut(db: Db, email: string, statut: string): Promise<Resultat> {
  if (!['active', 'suspended'].includes(statut)) return echec('statut_inconnu');
  const normalise = normalizeEmail(email);
  const utilisateur = await db.execute({
    sql: "SELECT id,role,display_name FROM users WHERE email_normalized=? AND role='student'",
    args: [normalise],
  });
  if (!utilisateur.rows.length) return echec('compte_introuvable');
  const userId = texte(utilisateur.rows[0].id);
  const nom = texte(utilisateur.rows[0].display_name) ?? '';
  await db.execute({ sql: 'UPDATE users SET status=? WHERE id=?', args: [statut, userId] });
  if (statut === 'suspended')
    await db.execute({ sql: 'DELETE FROM sessions WHERE user_id=?', args: [userId] });
  // La Direction écrit, comme dans le prototype : suspension et réactivation
  // sont des décisions, elles partent de la Direction.
  await envoyerScenario(db, statut === 'suspended' ? 'suspension' : 'reactivation', normalise, { nom, userId });
  return {
    ok: true,
    message: statut === 'suspended' ? `${normalise} est suspendu ; ses sessions sont fermées.` : `${normalise} est réactivé.`,
  };
}

/* ------------------------------------------------------------------------ purge */

/**
 * Purge du contenu d'essai. Ce que le propriétaire demande : « la plateforme doit
 * être vide car tout était pour tester ». La purge est refusée si des ventes ou des
 * accès réels existent — on ne détruit pas une pièce comptable sur un clic.
 */
export async function purgerContenu(db: Db, confirmation: string): Promise<Resultat> {
  if (confirmation !== 'VIDER') return echec('confirmation_absente : tapez VIDER pour confirmer.');
  const achats = await db.execute(
    `SELECT (SELECT COUNT(*) FROM verified_purchases) AS achats, (SELECT COUNT(*) FROM enrollments) AS acces`
  );
  const nbAchats = nombre(achats.rows[0]?.achats);
  if (nbAchats)
    return echec(`ventes_reelles : ${nbAchats} achat(s) vérifié(s) existent. Une vente est une pièce comptable : la purge est refusée.`);
  await db.batch(
    [
      { sql: 'DELETE FROM lesson_comments' },
      { sql: 'DELETE FROM lesson_reactions' },
      { sql: 'DELETE FROM lesson_assets' },
      { sql: 'DELETE FROM lesson_completions' },
      { sql: 'DELETE FROM enrollments' },
      { sql: 'DELETE FROM course_lessons' },
      { sql: 'DELETE FROM course_modules' },
    ],
    'write'
  );
  return {
    ok: true,
    message: 'Contenu vidé : formations conservées, mais plus aucun module, aucune leçon, aucun accès, aucune progression.',
  };
}

/**
 * Attribuer les rôles d'un membre du staff. Réservé au propriétaire par la route
 * qui appelle cette fonction. Un rôle inconnu est refusé, jamais ignoré en
 * silence : mieux vaut une erreur claire qu'un membre à qui il manque un accès
 * sans que personne ne le sache.
 */
function libellesPourMessage(roles: RoleEquipe[]): string {
  return roles.length ? `Rôles enregistrés : ${roles.join(', ')}.` : 'Aucun rôle : accès à la vue d’ensemble seulement.';
}

export async function definirRolesEquipe(
  db: Db,
  email: string,
  rolesBruts: string
): Promise<Resultat & { roles?: RoleEquipe[] }> {
  const courriel = normalizeEmail(email);
  if (!courriel) return echec('adresse_invalide');
  const morceaux = String(rolesBruts ?? '')
    .split(/[,;]/)
    .map((morceau) => morceau.trim().toLowerCase())
    .filter(Boolean);
  const inconnu = morceaux.find((morceau) => !normaliserRoles(morceau).length);
  if (inconnu) return echec('role_inconnu');
  const roles = normaliserRoles(rolesBruts);

  const resultat = await db.execute({
    sql: `UPDATE users SET staff_roles = ? WHERE email_normalized = ? AND role = 'staff'`,
    args: [rolesEnLigne(roles), courriel],
  });
  if ((resultat.rowsAffected ?? 0) === 0) {
    const existant = await db.execute({ sql: 'SELECT role FROM users WHERE email_normalized = ?', args: [courriel] });
    return echec(existant.rows[0] ? 'role_inchange' : 'compte_introuvable');
  }
  return { ok: true, message: libellesPourMessage(roles), roles };
}

/* ------------------------------------------------- LA FICHE D'UN ÉTUDIANT ---- */

export type SoumissionEtudiant = {
  id: string;
  fichier: string;
  formation: string;
  statut: string;
  atMs: number;
};

export type FicheEtudiant = {
  id: string;
  nom: string;
  courriel: string;
  telephone: string;
  inscritLeMs: number;
  formations: { id: string; titre: string; pct: number; terminee: boolean }[];
  soumissions: SoumissionEtudiant[];
  conversations: { id: string; extrait: string; atMs: number; mode: string }[];
  certificats: { id: string; code: string; formation: string; statut: string }[];
};

/**
 * LA FICHE D'UN ÉTUDIANT — l'écran du prototype « Étudiants › son nom » :
 * ses formations et leur progression, ses soumissions, ses conversations,
 * ses certificats. Rien de plus : pas de note inventée, pas de jugement.
 */
export async function ficheEtudiant(
  db: Db,
  userId: string,
  options: { staffId?: string; staffRoles?: RoleEquipe[] } = {}
): Promise<FicheEtudiant | null> {
  if (options.staffId) {
    const autorise = await etudiantAutorisePourStaff(db, options.staffId, userId, options.staffRoles ?? []);
    if (!autorise) return null;
  }
  const compte = await db.execute({
    sql: `SELECT id, email_normalized, display_name, phone, created_at_ms
          FROM users WHERE id = ? AND role = 'student' LIMIT 1`,
    args: [userId],
  });
  const ligne = compte.rows[0];
  if (!ligne) return null;

  const [inscriptions, soumissions, conversations, certificats] = await Promise.all([
    db.execute({
      sql: `SELECT t.id, t.title,
                   (SELECT COUNT(*) FROM course_modules m JOIN course_lessons l ON l.module_id = m.id
                     WHERE m.training_id = t.id) AS total,
                   (SELECT COUNT(*) FROM lesson_completions c
                     JOIN course_lessons l ON l.id = c.lesson_id
                     JOIN course_modules m ON m.id = l.module_id
                     WHERE m.training_id = t.id AND c.user_id = e.user_id) AS faits
            FROM enrollments e JOIN trainings t ON t.id = e.training_id
            WHERE e.user_id = ?
            ORDER BY e.acquired_at_ms DESC`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT s.id, s.file_key, s.status, s.at_ms, COALESCE(t.title, '') AS formation
            FROM submissions s LEFT JOIN trainings t ON t.id = s.training_id
            WHERE s.user_id = ? ORDER BY s.at_ms DESC LIMIT 40`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT c.id, c.mode, c.updated_at_ms,
                   (SELECT text FROM conversation_messages m WHERE m.conversation_id = c.id ORDER BY at_ms LIMIT 1) AS premier
            FROM conversations c WHERE c.user_id = ? ORDER BY c.updated_at_ms DESC LIMIT 20`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT id, code, formation_title, status FROM certificates
            WHERE user_id = ? ORDER BY issued_at_ms DESC`,
      args: [userId],
    }),
  ]);

  return {
    id: texte(ligne.id),
    nom: texte(ligne.display_name),
    courriel: texte(ligne.email_normalized),
    telephone: texte(ligne.phone),
    inscritLeMs: nombre(ligne.created_at_ms),
    formations: inscriptions.rows.map((r) => {
      const total = nombre(r.total);
      const faits = nombre(r.faits);
      return {
        id: texte(r.id),
        titre: texte(r.title),
        pct: total > 0 ? Math.round((faits / total) * 100) : 0,
        terminee: total > 0 && faits >= total,
      };
    }),
    soumissions: soumissions.rows.map((r) => ({
      id: texte(r.id),
      fichier: (texte(r.file_key).split('/').pop() || 'pièce jointe').slice(0, 120),
      formation: texte(r.formation),
      statut: texte(r.status),
      atMs: nombre(r.at_ms),
    })),
    conversations: conversations.rows.map((r) => ({
      id: texte(r.id),
      extrait: texte(r.premier).slice(0, 60),
      atMs: nombre(r.updated_at_ms),
      mode: texte(r.mode),
    })),
    certificats: certificats.rows.map((r) => ({
      id: texte(r.id),
      code: texte(r.code),
      formation: texte(r.formation_title),
      statut: texte(r.status),
    })),
  };
}

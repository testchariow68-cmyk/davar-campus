/** Vérifications d'isolation des données étudiant et des périmètres staff. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAllMigrations } from './helpers/migrations.mjs';
import { listUserTrainings } from '../lib/server/campus.ts';
import { listerNotifications } from '../lib/server/notifications.ts';
import { etudiantsAutorisesPourStaff, affecterEtudiantAStaff } from '../lib/server/equipe.ts';
import { ficheEtudiant, listerEtudiants, vuePilotageStaff } from '../lib/server/direction.ts';
import { ficheConversation, toutesConversations } from '../lib/server/echanges.ts';

process.env.APP_ENV = 'development';
const NOW = 1_760_000_000_000;

async function freshDb() {
  const file = join(mkdtempSync(join(tmpdir(), 'davar-perimetres-')), 'test.db');
  const db = createClient({ url: pathToFileURL(file).href });
  await applyAllMigrations(db);
  return db;
}

async function user(db, id, email, name, role, staffRoles = '') {
  await db.execute({
    sql: `INSERT INTO users(
      id,email_normalized,display_name,password_hash,email_verified_at_ms,role,status,created_at_ms,is_test,staff_roles
    ) VALUES (?,?,?,?,?,?,?, ?,0,?)`,
    args: [id, email, name, 'test-hash', NOW, role, 'active', NOW, staffRoles],
  });
}

test('un étudiant ne lit jamais les formations, notifications ou fiches d’un autre étudiant', async () => {
  const db = await freshDb();
  await user(db, 'student-a', 'a@example.test', 'Étudiant A', 'student');
  await user(db, 'student-b', 'b@example.test', 'Étudiant B', 'student');
  await db.execute({
    sql: `INSERT INTO trainings(id,title,description,price_cfa,chariow_product_id,published)
          VALUES ('formation-a','Formation A','',0,'prd_a',1), ('formation-b','Formation B','',0,'prd_b',1)`,
  });
  await db.execute({
    sql: `INSERT INTO enrollments(user_id,training_id,source,sale_id,acquired_at_ms)
          VALUES ('student-a','formation-a','staff_grant',NULL,?), ('student-b','formation-b','staff_grant',NULL,?)`,
    args: [NOW, NOW],
  });
  await db.execute({
    sql: `INSERT INTO notifications(id,user_id,kind,title,body,route,icon,created_at_ms,read_at_ms,expires_at_ms)
          VALUES ('notification-a','student-a','system','Pour A','A seulement',NULL,NULL,?,NULL,?),
                 ('notification-b','student-b','system','Pour B','B seulement',NULL,NULL,?,NULL,?)`,
    args: [NOW, NOW + 60_000, NOW, NOW + 60_000],
  });

  const formationsA = await listUserTrainings(db, 'student-a');
  const formationsB = await listUserTrainings(db, 'student-b');
  assert.deepEqual(formationsA.map((formation) => formation.id), ['formation-a']);
  assert.deepEqual(formationsB.map((formation) => formation.id), ['formation-b']);
  assert.deepEqual((await listerNotifications(db, 'student-a', NOW)).map((notification) => notification.id), ['notification-a']);
  assert.deepEqual((await listerNotifications(db, 'student-b', NOW)).map((notification) => notification.id), ['notification-b']);

  const ficheA = await ficheEtudiant(db, 'student-a');
  assert.equal(ficheA?.nom, 'Étudiant A');
  assert.equal(ficheA?.courriel, 'a@example.test');
  const ficheB = await ficheEtudiant(db, 'student-b');
  assert.equal(ficheB?.courriel, 'b@example.test');
  await db.close();
});

test('le staff pédagogique ne voit et ne traite que les étudiants qui lui sont affectés', async () => {
  const db = await freshDb();
  await user(db, 'staff-coach', 'coach@example.test', 'Coach', 'staff', 'coach');
  await user(db, 'staff-correcteur', 'correcteur@example.test', 'Correcteur', 'staff', 'correcteur');
  await user(db, 'student-a', 'a@example.test', 'Étudiant A', 'student');
  await user(db, 'student-b', 'b@example.test', 'Étudiant B', 'student');
  await db.execute({
    sql: `INSERT INTO trainings(id,title,description,price_cfa,chariow_product_id,published)
          VALUES ('formation-1','Formation','',0,'prd_1',1)`,
  });
  await db.execute({
    sql: `INSERT INTO course_modules(id,training_id,title,summary,position)
          VALUES ('module-1','formation-1','Module','',1)`,
  });
  await db.execute({
    sql: `INSERT INTO course_lessons(id,module_id,title,kind,position,content_text)
          VALUES ('lesson-1','module-1','Leçon','text',1,'')`,
  });
  await db.execute({
    sql: `INSERT INTO lesson_assessments(id,lesson_id,title,intro,min_score,requires_review,created_at_ms)
          VALUES ('assessment-1','lesson-1','Évaluation','',80,1,?)`,
    args: [NOW],
  });
  await db.execute({
    sql: `INSERT INTO submissions(id,user_id,assessment_id,training_id,file_key,status,at_ms)
          VALUES ('submission-a','student-a','assessment-1','formation-1','a.pdf','pending',?),
                 ('submission-b','student-b','assessment-1','formation-1','b.pdf','pending',?)`,
    args: [NOW, NOW],
  });
  await db.execute({
    sql: `INSERT INTO conversations(id,user_id,training_id,module_id,mode,resolved,ai_validated,created_at_ms,updated_at_ms,purge_after_ms)
          VALUES ('conversation-a','student-a','formation-1','module-1','coach',0,0,?,?,?),
                 ('conversation-b','student-b','formation-1','module-1','coach',0,0,?,?,?)`,
    args: [NOW, NOW, NOW + 1000, NOW, NOW, NOW + 1000],
  });
  await db.execute({
    sql: `INSERT INTO conversation_messages(id,conversation_id,author,text,at_ms,validated)
          VALUES ('message-a','conversation-a','student','Question A',?,0),
                 ('message-b','conversation-b','student','Question B',?,0)`,
    args: [NOW, NOW],
  });
  assert.deepEqual(await etudiantsAutorisesPourStaff(db, 'staff-coach', ['coach']), []);
  await affecterEtudiantAStaff(db, 'staff-coach', 'student-a', 'staff-coach', NOW);
  await affecterEtudiantAStaff(db, 'staff-correcteur', 'student-b', 'staff-coach', NOW);
  assert.deepEqual(await etudiantsAutorisesPourStaff(db, 'staff-coach', ['coach']), ['student-a']);

  const visible = await listerEtudiants(db, '', 100, false, { idsAutorises: ['student-a'] });
  assert.deepEqual(visible.map((student) => student.id), ['student-a']);
  assert.equal((await ficheEtudiant(db, 'student-b', { staffId: 'staff-coach', staffRoles: ['coach'] })), null);
  assert.notEqual(await ficheEtudiant(db, 'student-a', { staffId: 'staff-coach', staffRoles: ['coach'] }), null);

  const coach = await vuePilotageStaff(db, 'staff-coach', ['coach'], NOW);
  const correcteur = await vuePilotageStaff(db, 'staff-correcteur', ['correcteur'], NOW);
  assert.equal(coach.etudiants, 1);
  assert.equal(coach.questionsCoach, 1);
  assert.equal(coach.copiesEnAttente, 0);
  assert.equal(correcteur.etudiants, 1);
  assert.equal(correcteur.copiesEnAttente, 1);
  assert.equal(correcteur.questionsCoach, 0);
  assert.ok(coach.aTraiter.every((task) => !task.titre.includes('B')));
  await db.close();
});

test('un support qui est aussi coach garde ses fils support et son périmètre coach séparés', async () => {
  const db = await freshDb();
  await user(db, 'staff-mixte', 'mixte@example.test', 'Support coach', 'staff', 'coach,support');
  await user(db, 'staff-autre', 'autre-support@example.test', 'Autre support', 'staff', 'support');
  await user(db, 'student-a', 'a@example.test', 'Étudiant A', 'student');
  await user(db, 'student-b', 'b@example.test', 'Étudiant B', 'student');
  const conversations = [
    ['support-a', 'student-a', 'support', 'staff-mixte'],
    ['support-b', 'student-b', 'support', 'staff-mixte'],
    ['support-autre', 'student-a', 'support', 'staff-autre'],
    ['coach-a', 'student-a', 'coach', null],
    ['coach-b', 'student-b', 'coach', null],
  ];
  for (const [id, studentId, mode, supportStaffId] of conversations) {
    await db.execute({
      sql: `INSERT INTO conversations(
        id,user_id,mode,resolved,ai_validated,created_at_ms,updated_at_ms,purge_after_ms,support_staff_id
      ) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [id, studentId, mode, 0, 0, NOW, NOW, NOW + 1_000_000, supportStaffId],
    });
  }

  const visible = await toutesConversations(db, {
    supportStaffId: 'staff-mixte',
    studentIds: ['student-a'],
  });
  assert.deepEqual(
    visible.map((conversation) => conversation.id).sort(),
    ['coach-a', 'support-a', 'support-b']
  );
  assert.equal((await ficheConversation(db, 'coach-b', { supportStaffId: 'staff-mixte', studentIds: ['student-a'] })), null);
  assert.notEqual(await ficheConversation(db, 'support-b', { supportStaffId: 'staff-mixte', studentIds: ['student-a'] }), null);
  await db.close();
});

test('le manager peut agréger les étudiants réels, sans inclure les comptes de test', async () => {
  const db = await freshDb();
  await user(db, 'manager', 'manager@example.test', 'Manager', 'staff', 'manager');
  await user(db, 'student-a', 'a@example.test', 'Étudiant A', 'student');
  await user(db, 'student-b', 'b@example.test', 'Étudiant B', 'student');
  await user(db, 'student-test', 'test@example.test', 'Compte Test', 'student');
  await db.execute("UPDATE users SET is_test = 1 WHERE id = 'student-test'");
  const vue = await vuePilotageStaff(db, 'manager', ['manager'], NOW);
  assert.equal(vue.etudiants, 2);
  await db.close();
});

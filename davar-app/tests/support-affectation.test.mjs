/**
 * DISCUSSIONS DIRECTES — affectation exclusive, rotation après inactivité et
 * périmètre de supervision des membres Support.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAllMigrations } from './helpers/migrations.mjs';
import {
  conversationSupportDeEtudiant,
  envoyerAuSupport,
  SUPPORT_SESSION_MS,
  toutesConversations,
} from '../lib/server/echanges.ts';

process.env.APP_ENV = 'development';

async function base() {
  const fichier = join(mkdtempSync(join(tmpdir(), 'davar-support-affectation-')), 'test.db');
  const db = createClient({ url: pathToFileURL(fichier).href });
  await applyAllMigrations(db);
  const maintenant = 1_760_000_000_000;
  for (const [id, email, nom, role, staffRoles] of [
    ['u-eleve', 'eleve@davar.test', 'Étudiant', 'student', ''],
    ['u-eleve-2', 'eleve2@davar.test', 'Étudiant 2', 'student', ''],
    ['s-a', 'support-a@davar.test', 'Support A', 'staff', 'support'],
    ['s-b', 'support-b@davar.test', 'Support B', 'staff', 'support'],
    ['u-coach', 'coach@davar.test', 'Coach', 'staff', 'coach'],
  ]) {
    await db.execute({
      sql: `INSERT INTO users(
              id, email_normalized, display_name, password_hash, email_verified_at_ms,
              role, status, created_at_ms, is_test, staff_roles
            ) VALUES (?, ?, ?, 'x', ?, ?, 'active', ?, 0, ?)`,
      args: [id, email, nom, maintenant, role, maintenant, staffRoles],
    });
  }
  return { db, maintenant };
}

test('une discussion directe appartient à un seul Support et tourne après expiration', async () => {
  const { db, maintenant } = await base();
  const hasardInitial = Math.random;
  try {
    Math.random = () => 0;
    const premier = await envoyerAuSupport(
      db,
      { userId: 'u-eleve', texte: 'Je ne parviens pas à ouvrir mon cours.', requiertSupport: true },
      maintenant
    );
    assert.equal(premier.supportStaffId, 's-a');

    const filAvantExpiration = await conversationSupportDeEtudiant(db, 'u-eleve', maintenant + 1_000);
    assert.equal(filAvantExpiration?.supportStaffId, 's-a');

    const a = await toutesConversations(db, { supportStaffId: 's-a', supportUniquement: true });
    const b = await toutesConversations(db, { supportStaffId: 's-b', supportUniquement: true });
    assert.deepEqual(a.map((fil) => fil.supportStaffId), ['s-a']);
    assert.equal(b.length, 0, 'un autre Support ne reçoit pas automatiquement le même fil');

    Math.random = () => 0.999999;
    const suivant = await envoyerAuSupport(
      db,
      { userId: 'u-eleve', texte: 'Je reviens après la période d’inactivité.', requiertSupport: true },
      maintenant + SUPPORT_SESSION_MS + 1
    );
    assert.equal(suivant.supportStaffId, 's-b');
  } finally {
    Math.random = hasardInitial;
    await db.close();
  }
});

test('les fils sans affectation sont attribués au retour du Support et restent exclus des autres rôles', async () => {
  const { db, maintenant } = await base();
  try {
    await db.execute("UPDATE users SET staff_roles = '' WHERE id IN ('s-a', 's-b')");
    const report = await envoyerAuSupport(
      db,
      { userId: 'u-eleve-2', texte: 'Je signale un problème sans conseiller connecté.' },
      maintenant
    );
    assert.equal(report.supportStaffId, null);

    await db.execute("UPDATE users SET staff_roles = 'support' WHERE id = 's-a'");
    const supports = await toutesConversations(db, { supportStaffId: 's-a', supportUniquement: true });
    assert.equal(supports.length, 1);
    assert.equal(supports[0].supportStaffId, 's-a');

    const coach = await toutesConversations(db, { exclureSupport: true });
    assert.equal(coach.some((fil) => fil.id === report.conversationId), false);
  } finally {
    await db.close();
  }
});

test('une discussion directe exige un membre Support actif', async () => {
  const { db, maintenant } = await base();
  try {
    await db.execute("UPDATE users SET status = 'suspended' WHERE id IN ('s-a', 's-b')");
    await assert.rejects(
      envoyerAuSupport(
        db,
        { userId: 'u-eleve', texte: 'Je demande une discussion maintenant.', requiertSupport: true },
        maintenant
      ),
      /support_indisponible/
    );
    const fils = await db.execute("SELECT id FROM conversations WHERE user_id = 'u-eleve' AND mode = 'support'");
    assert.equal(fils.rows.length, 0, 'aucun fil de discussion directe ne doit être créé sans conseiller');
  } finally {
    await db.close();
  }
});

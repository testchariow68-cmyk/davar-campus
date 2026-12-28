/**
 * BADGES SUPPLÉMENTAIRES — le catalogue historique reste intact, les quatre
 * champs métier viennent de l'utilisateur, et le visuel fonctionne sans IA.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAllMigrations } from './helpers/migrations.mjs';
import {
  attribuerBadge,
  badgesDeEtudiant,
  catalogueBadges,
  creerBadgePersonnalise,
  installerCatalogue,
} from '../lib/server/recompenses.ts';
import { nettoyerSvgSymbole, genererSymboleBadge, symboleBadgeLocal } from '../lib/server/badge-assets.ts';

process.env.APP_ENV = 'development';

async function base() {
  const fichier = join(mkdtempSync(join(tmpdir(), 'davar-badges-personnalises-')), 'test.db');
  const db = createClient({ url: pathToFileURL(fichier).href });
  await applyAllMigrations(db);
  const maintenant = 1_760_000_000_000;
  await db.execute({
    sql: `INSERT INTO users(id,email_normalized,display_name,password_hash,email_verified_at_ms,role,status,created_at_ms,is_test)
          VALUES ('owner','owner@davar.test','Propriétaire','x',?,'admin','active',?,0)`,
    args: [maintenant, maintenant],
  });
  await db.execute({
    sql: `INSERT INTO users(id,email_normalized,display_name,password_hash,email_verified_at_ms,role,status,created_at_ms,is_test)
          VALUES ('student','student@davar.test','Étudiant','x',?,'student','active',?,0)`,
    args: [maintenant, maintenant],
  });
  return { db, maintenant };
}

function sansMoteurs() {
  const noms = ['GEMINI_BADGE_API_KEY', 'GEMINI_API_KEY', 'GEMINI_BADGE_MODEL', 'QWEN_API_KEY', 'QWEN_API_URL', 'QWEN_BADGE_MODEL', 'BADGE_SYMBOL_PROVIDER'];
  const precedents = new Map(noms.map((nom) => [nom, process.env[nom]]));
  for (const nom of noms) delete process.env[nom];
  return () => {
    for (const nom of noms) {
      const valeur = precedents.get(nom);
      if (valeur === undefined) delete process.env[nom];
      else process.env[nom] = valeur;
    }
  };
}

test('un badge ajouté conserve les champs saisis et ne modifie pas le catalogue du prototype', async () => {
  const { db, maintenant } = await base();
  const restore = sansMoteurs();
  try {
    await installerCatalogue(db, [], maintenant);
    const avant = await catalogueBadges(db);
    assert.equal(avant.length, 6);
    assert.deepEqual(avant.map((badge) => badge.name), ['Premier Pas', 'En Route', 'Régularité', 'Persévérance', 'Retour en Force', 'Mission Accomplie']);

    const appels = [];
    const cree = await creerBadgePersonnalise(
      db,
      {
        label: 'Voix posée',
        fonction: 'Reconnaît une parole claire et maîtrisée.',
        moment: 'Après la validation du troisième exercice.',
        conditions: 'Trois exercices validés et une reprise orale déposée.',
        creePar: 'owner',
      },
      maintenant,
      async (...args) => {
        appels.push(args);
        throw new Error('aucun moteur ne doit être appelé sans clé');
      },
    );

    assert.equal(appels.length, 0, 'le symbole local évite tout appel réseau sans moteur configuré');
    assert.equal(cree.cat, 'personnalise');
    assert.equal(cree.personnalise?.fournisseur, 'fallback');
    assert.match(cree.personnalise?.assetSvg ?? '', /^<svg/);
    assert.equal(cree.personnalise?.conditions, 'Trois exercices validés et une reprise orale déposée.');

    const apres = await catalogueBadges(db);
    assert.equal(apres.length, 7);
    assert.equal(apres.filter((badge) => badge.cat !== 'personnalise').length, 6);
    const ajoute = apres.find((badge) => badge.id === cree.id);
    assert.equal(ajoute?.personnalise?.moment, 'Après la validation du troisième exercice.');
    assert.equal(ajoute?.personnalise?.fonction, 'Reconnaît une parole claire et maîtrisée.');

    assert.equal(
      await attribuerBadge(db, { userId: 'student', badgeId: cree.id, source: 'manuel', awardedBy: 'owner', note: 'Progrès observé.' }, maintenant),
      true,
    );
    const obtenus = await badgesDeEtudiant(db, 'student');
    assert.equal(obtenus.length, 1);
    assert.equal(obtenus[0].personnalise?.assetSvg, cree.personnalise?.assetSvg);
    assert.equal(obtenus[0].personnalise?.conditions, 'Trois exercices validés et une reprise orale déposée.');
  } finally {
    restore();
    await db.close();
  }
});

test('un moteur optionnel peut fournir un SVG, mais le SVG reçu est filtré côté serveur', async () => {
  const restore = sansMoteurs();
  try {
    process.env.GEMINI_BADGE_API_KEY = 'test-key-not-a-secret';
    const resultat = await genererSymboleBadge(
      { label: 'Élan', fonction: 'Une étape', moment: 'Après un progrès', conditions: 'Conditions écrites' },
      async (url) => {
        assert.match(String(url), /generativelanguage\.googleapis\.com/);
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '<svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="20" fill="#6D28D9"/></svg>' }] } }] }), { status: 200 });
      },
    );
    assert.equal(resultat.provider, 'gemini');
    assert.match(resultat.svg, /<circle/);

    assert.equal(nettoyerSvgSymbole('<svg viewBox="0 0 96 96"><script>alert(1)</script></svg>'), null);
    assert.equal(nettoyerSvgSymbole('<svg onload="alert(1)"><circle cx="48" cy="48" r="20"/></svg>')?.includes('onload'), false);
    assert.equal(nettoyerSvgSymbole('<svg><circle cx="48" cy="48" r="20"></path></svg>'), null);
    assert.equal(nettoyerSvgSymbole('<svg><image href="https://evil.test/a.svg"/></svg>'), null);
    assert.match(symboleBadgeLocal({ label: 'A', fonction: 'B', moment: 'C', conditions: 'D' }), /url\(#badge-g-/);
  } finally {
    restore();
  }
});

test('la création d’un badge ajouté reste réservée au propriétaire côté serveur', () => {
  const route = readFileSync(new URL('../app/api/direction/recompenses/route.ts', import.meta.url), 'utf8');
  const debut = route.indexOf("if (action === 'creer_personnalise')");
  const fin = route.indexOf("if (action === 'reglages')", debut);
  assert.ok(debut >= 0 && fin > debut, 'l’action de création doit rester identifiable dans la route');
  const bloc = route.slice(debut, fin);
  assert.match(bloc, /const verrou = await verrouProprietaire\(request\);/);
  assert.match(bloc, /if \(!verrou\.ok\) return verrou\.reponse;/);
  assert.match(bloc, /creePar: verrou\.session\.reel\.id/);
  assert.doesNotMatch(bloc, /verrouEcriture\(request/);
});

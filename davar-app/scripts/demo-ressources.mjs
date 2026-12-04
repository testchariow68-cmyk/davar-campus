/**
 * Recette VISUELLE TEMPORAIRE des ressources et certificats.
 *
 * Ce script ne crée ni compte ni contenu de formation. Il travaille uniquement
 * sur le fichier local dev-data/davar-dev.db, avec deux commandes explicites :
 *
 *   node scripts/demo-ressources.mjs --seed
 *   node scripts/demo-ressources.mjs --purge
 *
 * `--seed` installe Eden, un livre réellement paginé, un audio réellement
 * lisible, deux positions de reprise, trois états de demande de certificat et
 * un certificat déjà délivré. `--purge` supprime toutes ces lignes et les deux
 * fichiers générés dans public/demo/.
 *
 * Les fixtures portent le préfixe `demo_` en base et `demo/` dans le stockage.
 * Le script refuse toute base distante ou tout chemin qui ne se trouve pas dans
 * dev-data/ : il est impossible de l'utiliser par mégarde contre une base de
 * staging ou de production.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = resolve(root, process.env.DEV_DB_PATH?.trim() || 'dev-data/davar-dev.db');
const demoDir = resolve(root, 'public/demo');
const generatedFiles = ['eden-cover.svg', 'eden-guide.wav'];
const action = process.argv[2];

function fail(message) {
  console.error(`REFUS : ${message}`);
  process.exit(2);
}

const devDataPrefix = `${resolve(root, 'dev-data')}/`;
if (!dbPath.startsWith(devDataPrefix)) fail(`la base doit se trouver dans ${devDataPrefix}`);
if (process.env.APP_ENV === 'staging' || process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production') {
  fail('la recette est réservée au développement local');
}
if (!['--seed', '--purge'].includes(action)) {
  fail('usage : node scripts/demo-ressources.mjs --seed|--purge');
}
if (!existsSync(dbPath)) fail(`base locale absente : ${dbPath}`);

const db = new DatabaseSync(`file:${dbPath}`);
const ids = {
  book: 'demo_eden_book',
  audio: 'demo_eden_audio',
  track: 'demo_eden_track_1',
  certificateRefused: 'demo_cert_refused',
  certificateApproved: 'demo_cert_approved',
  certificatePending: 'demo_cert_pending',
  certificate: 'demo_cert_eden',
};

function transaction(work) {
  db.exec('BEGIN');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function removeGeneratedFiles() {
  for (const name of generatedFiles) rmSync(`${demoDir}/${name}`, { force: true });
}

function purgeRows() {
  // L'ordre respecte les références des tables de lecture et de certificats.
  db.prepare("DELETE FROM certificates WHERE id = ?").run(ids.certificate);
  db.prepare("DELETE FROM certificate_requests WHERE id IN (?,?,?)").run(
    ids.certificateRefused,
    ids.certificateApproved,
    ids.certificatePending,
  );
  db.prepare("DELETE FROM media_progress WHERE resource_id IN (?,?)").run(ids.book, ids.audio);
  db.prepare("DELETE FROM resource_activity WHERE resource_id IN (?,?)").run(ids.book, ids.audio);
  db.prepare("DELETE FROM resource_user_order WHERE resource_id IN (?,?)").run(ids.book, ids.audio);
  db.prepare("DELETE FROM resource_allocations WHERE resource_id IN (?,?)").run(ids.book, ids.audio);
  db.prepare("DELETE FROM book_pages WHERE resource_id = ?").run(ids.book);
  db.prepare("DELETE FROM audio_tracks WHERE resource_id = ?").run(ids.audio);
  db.prepare("DELETE FROM resources WHERE id IN (?,?)").run(ids.book, ids.audio);
}

function createCover() {
  mkdirSync(demoDir, { recursive: true });
  writeFileSync(
    `${demoDir}/eden-cover.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" role="img" aria-labelledby="title desc">
  <title id="title">Eden, le carnet du souffle</title>
  <desc id="desc">Une couverture crème et dorée pour le livre Eden.</desc>
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f8f1df"/><stop offset="1" stop-color="#e9d5a8"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c79c45" stop-opacity=".9"/><stop offset="1" stop-color="#9d7130" stop-opacity=".25"/>
    </linearGradient>
  </defs>
  <rect width="720" height="960" rx="18" fill="url(#paper)"/>
  <circle cx="360" cy="430" r="164" fill="url(#sun)" opacity=".66"/>
  <path d="M126 592 C210 505 276 522 360 606 S510 707 594 588" fill="none" stroke="#6c5838" stroke-width="4" opacity=".8"/>
  <path d="M142 638 C224 558 288 576 360 650 S496 734 578 636" fill="none" stroke="#6c5838" stroke-width="2" opacity=".48"/>
  <text x="66" y="110" font-family="Georgia,serif" font-size="21" letter-spacing="5" fill="#6c5838">DAVAR · CARNET DE PRATIQUE</text>
  <text x="66" y="788" font-family="Georgia,serif" font-size="76" fill="#2a271f">Eden</text>
  <text x="70" y="836" font-family="Arial,sans-serif" font-size="22" letter-spacing="2" fill="#6c5838">LE CARNET DU SOUFFLE</text>
  <text x="70" y="892" font-family="Arial,sans-serif" font-size="16" fill="#6c5838">Ralentir · sentir · prendre sa place</text>
</svg>`,
    'utf8',
  );
}

function createAudio() {
  mkdirSync(demoDir, { recursive: true });
  const sampleRate = 22050;
  const duration = 8;
  const frames = Buffer.alloc(sampleRate * duration * 2);
  for (let index = 0; index < sampleRate * duration; index += 1) {
    const time = index / sampleRate;
    const cycle = time % 4;
    const envelope = Math.sin((Math.PI * cycle) / 4) ** 2;
    const tone = Math.sin(2 * Math.PI * 220 * time) * 0.5 + Math.sin(2 * Math.PI * 330 * time) * 0.3;
    frames.writeInt16LE(Math.round(envelope * tone * 7000), index * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + frames.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(frames.length, 40);
  writeFileSync(`${demoDir}/eden-guide.wav`, Buffer.concat([header, frames]));
}

function seedRows() {
  const user = db.prepare("SELECT id, display_name FROM users WHERE email_normalized = 'visite@davar.test'").get();
  const admin = db.prepare("SELECT id FROM users WHERE email_normalized = 'direction@davar.test'").get();
  const training = db.prepare("SELECT id, title FROM trainings WHERE id = 't-orateur'").get();
  if (!user || !training) fail('le compte visite@davar.test et la formation t-orateur doivent déjà exister');

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const insertResource = db.prepare(`INSERT INTO resources
    (id, training_id, kind, title, description, cover_key, file_key, duration_min, position, published, created_at_ms)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 1, ?)`);
  insertResource.run(
    ids.book,
    'book',
    'Eden — le carnet du souffle',
    'Un petit livre de pratique pour ralentir, respirer et retrouver une parole posée.',
    'demo/eden-cover.svg',
    null,
    null,
    1,
    now - 3 * day,
  );
  insertResource.run(
    ids.audio,
    'audio',
    'Eden — respiration guidée',
    'Une courte séance audio pour préparer une prise de parole avec calme.',
    'demo/eden-cover.svg',
    null,
    1,
    1,
    now - 2 * day,
  );

  const insertPage = db.prepare('INSERT INTO book_pages(id, resource_id, position, title, body) VALUES (?,?,?,?,?)');
  insertPage.run('demo_eden_page_1', ids.book, 1, 'Entrer dans Eden', 'Eden commence par un espace simple : une respiration que vous choisissez de ne pas précipiter.');
  insertPage.run('demo_eden_page_2', ids.book, 2, 'Le souffle avant les mots', 'Avant de chercher la phrase parfaite, sentez vos appuis. Inspirez doucement, puis laissez sortir l’air plus longtemps que vous ne l’avez pris.');
  insertPage.run('demo_eden_page_3', ids.book, 3, 'Une parole qui tient', 'Une parole claire n’a pas besoin de courir. Elle avance par petites unités, regarde son interlocuteur et laisse une place au silence.');
  insertPage.run('demo_eden_page_4', ids.book, 4, 'Revenir demain', 'La régularité est plus utile que l’intensité. Revenez quelques minutes demain : le chemin sera déjà commencé.');

  db.prepare('INSERT INTO audio_tracks(id, resource_id, position, title, duration_sec, file_key) VALUES (?,?,?,?,?,?)').run(
    ids.track,
    ids.audio,
    1,
    'Eden — huit minutes pour revenir au calme',
    8,
    'demo/eden-guide.wav',
  );

  // La progression est volontaire : les deux cartes et les deux lecteurs
  // affichent immédiatement un état de reprise réellement récupéré en base.
  db.prepare('INSERT INTO media_progress(user_id, resource_id, kind, position, at_ms) VALUES (?,?,?,?,?)').run(
    user.id,
    ids.book,
    'book',
    2,
    now - 45 * 60 * 1000,
  );
  db.prepare('INSERT INTO media_progress(user_id, resource_id, kind, position, at_ms) VALUES (?,?,?,?,?)').run(
    user.id,
    ids.audio,
    'audio',
    4,
    now - 20 * 60 * 1000,
  );

  const insertRequest = db.prepare(`INSERT INTO certificate_requests
    (id, user_id, training_id, holder_name, status, motif, at_ms, decided_at_ms, decided_by, cancelled_at_ms)
    VALUES (?,?,?,?,?,?,?,?,?,NULL)`);
  insertRequest.run(ids.certificateRefused, user.id, training.id, user.display_name, 'refused', 'Il reste une validation à fournir avant émission.', now - 14 * day, now - 13 * day, admin?.id ?? null);
  insertRequest.run(ids.certificateApproved, user.id, training.id, user.display_name, 'approved', null, now - 8 * day, now - 7 * day, admin?.id ?? null);
  insertRequest.run(ids.certificatePending, user.id, training.id, user.display_name, 'pending', null, now - 1 * day, null, null);

  const year = new Date(now).getUTCFullYear();
  db.prepare(`INSERT INTO certificates
    (id, code, user_id, training_id, holder_name, formation_title, request_id, issued_at_ms, status, revoked_reason)
    VALUES (?,?,?,?,?,?,?,?,?,NULL)`).run(
    ids.certificate,
    `CERT-${year}-EDEN`,
    user.id,
    training.id,
    user.display_name,
    training.title,
    ids.certificateApproved,
    now - 7 * day,
    'active',
  );
  return { email: 'visite@davar.test', user: user.display_name, year };
}

try {
  if (action === '--purge') {
    transaction(purgeRows);
    removeGeneratedFiles();
    console.log('Recette ressources/certificats purgée : lignes demo_* et fichiers Eden supprimés.');
  } else {
    transaction(purgeRows);
    createCover();
    createAudio();
    const result = seedRows();
    console.log(JSON.stringify({
      ok: true,
      compte: result.email,
      ressources: ['Eden — le carnet du souffle', 'Eden — respiration guidée'],
      lecture: { livrePage: 2, audioSeconde: 4 },
      demandes: ['refusée', 'approuvée', 'en attente'],
      certificat: `CERT-${result.year}-EDEN`,
      purge: 'node scripts/demo-ressources.mjs --purge',
    }, null, 2));
  }
} finally {
  db.close();
}

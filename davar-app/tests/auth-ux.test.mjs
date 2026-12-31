/** Contrôles statiques du parcours d'authentification visible. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Turnstile reste un widget unique par action et ne se réinitialise pas sur une réponse login', () => {
  const source = read('components/LoginForm.tsx');
  assert.match(source, /type SecurityAction = 'login' \| 'resend' \| 'reset'/);
  assert.match(source, /securityTokenUsed/);
  assert.match(source, /demarrerAction\(action: SecurityAction\)/);
  assert.match(source, /securityAction !== 'reset'/);
  assert.match(source, /une réponse serveur ne réinitialise/i);
  assert.doesNotMatch(source, /setSecurityToken\(''\);\s*setSecurityResetKey\(\(value\) => value \+ 1\);\s*setError\(MESSAGES\[result\.error/);
});

test('mot de passe oublié affiche son champ et utilise un toast neutre sans emoji', () => {
  const source = read('components/LoginForm.tsx');
  assert.match(source, /id="fgEmail"/);
  assert.match(source, /className="toasts auth-toasts"/);
  assert.match(source, /Demande prise en compte/);
  assert.doesNotMatch(source, /oubliFait/);
  assert.doesNotMatch(source, /📮/u);
  assert.doesNotMatch(source, /oubliErreur/);
});

test('le champ du modal est lisible sur la carte vitrée et les slogans ciblés sont retirés', () => {
  const css = read('app/prototype.css');
  assert.match(css, /\.modal-body \.inp\{background:#fff;color:var\(--txt\)/);
  assert.doesNotMatch(read('app/(auth)/connexion/page.tsx'), /lg-slogan/);
  assert.doesNotMatch(read('app/(auth)/inscription/page.tsx'), /lg-slogan/);
  assert.match(read('app/(auth)/transfert/page.tsx'), /lg-slogan/);
});

test('le lien d’invitation conserve son jeton jusqu’au formulaire', () => {
  const page = read('app/(auth)/inscription/page.tsx');
  const form = read('components/SignupForm.tsx');
  const verification = read('app/api/auth/verifier-achat/route.ts');
  const registration = read('app/api/auth/register/route.ts');
  assert.match(page, /searchParams/);
  assert.match(page, /SignupForm invitation=\{invitation\}/);
  assert.match(form, /\.\.\.\(invitation \? \{ invitation \} : \{\}\)/);
  assert.match(verification, /email_normalized = \?/);
  assert.match(registration, /Valider le lien avant de créer le compte/);
});

test('la limite des appareils est expliquée sans jargon de confiance', () => {
  const login = read('components/LoginForm.tsx');
  const empreinte = read('components/EmpreinteConnexion.tsx');
  const inventory = read('components/campus/GestionSessions.tsx');
  const logout = read('components/LogoutButton.tsx');
  const menu = read('components/campus/MenuCampus.tsx');
  const policy = read('AUTH-APPAREILS.md');
  assert.match(login, /votre premier appareil déjà connecté/);
  assert.match(empreinte, /votre premier appareil déjà connecté/);
  assert.match(inventory, /Appareils/);
  assert.match(inventory, /Appareil actuel/);
  assert.match(inventory, /Révoquer l’accès/);
  assert.match(inventory, /Ouvrez ce lien sur l’appareil à ajouter/);
  assert.match(inventory, /pairing-device-help/);
  assert.doesNotMatch(inventory, /Déconnecter/);
  assert.match(logout, /\/api\/auth\/logout/);
  assert.match(logout, /router\.replace\('\/connexion'\)/);
  assert.doesNotMatch(menu, /<LogoutButton/);
  assert.match(read('components/campus/UserMenu.tsx'), /<LogoutButton/);
  assert.doesNotMatch(login, /appareil de confiance/i);
  assert.doesNotMatch(empreinte, /appareil de confiance/i);
  assert.doesNotMatch(inventory, /appareil de confiance/i);
  assert.match(policy, /deux appareils enregistrés/);
  assert.match(policy, /QR est temporaire.*usage unique/);
  assert.match(policy, /contexte de navigation/);
});

test('le QR dure au plus 60 secondes, reste visible après expiration et se ferme après consommation', () => {
  const inventory = read('components/campus/GestionSessions.tsx');
  const core = read('lib/server/auth-core.ts');
  const pairingRoute = read('app/api/auth/appairage/route.ts');
  const nextConfig = read('next.config.ts');
  assert.ok(nextConfig.includes('source: "/sw.js"'));
  assert.ok(nextConfig.includes('source: "/manifest.webmanifest"'));
  assert.match(nextConfig, /Cache-Control.*no-store/);
  assert.match(core, /PAIRING_CHALLENGE_TTL_MS = 60 \* 1000/);
  assert.doesNotMatch(inventory, /60\s*secondes|valable au plus/i);
  assert.match(inventory, /Ce code QR a expiré/);
  assert.match(inventory, /aria-label="Actualiser le code QR"/);
  assert.match(inventory, /<Icon nom="refresh" taille=\{22\} \/>/);
  assert.match(inventory, /qrActualise/);
  assert.match(inventory, /className=\{`pairing-refresh mt12/);
  assert.match(read('app/prototype.css'), /\.pairing-refresh \{ width: 44px; height: 44px/);
  assert.match(read('app/prototype.css'), /\.pairing-refresh\.is-updated \.ic/);
  assert.match(inventory, /status === 'consumed'/);
  assert.match(pairingRoute, /export async function GET/);
  assert.match(pairingRoute, /status: 'consumed'/);
  assert.doesNotMatch(inventory, /compteur|décompte|temps restant/i);
});

test('un reset inconnu ne crée ni jeton ni lien et la réponse reste neutre', () => {
  const route = read('app/api/auth/mot-de-passe-oublie/route.ts');
  assert.match(route, /if \(!row\)/);
  assert.match(route, /aucun jeton ni lien n’est créé/);
  assert.match(route, /return jsonNoStore\(\{ ok: true \}\)/);
  assert.match(route, /reset\.inconnu\.notice\.(ip|email)/);
  assert.match(route, /sendUnknownPasswordResetNotice/);
  assert.doesNotMatch(route, /menace|emprisonnement|délit/i);
});

test('le routage après connexion est strict pour les trois rôles', () => {
  const route = read('lib/role-route.ts');
  assert.match(route, /role === 'student'.*\/campus/s);
  assert.match(route, /role === 'staff' \|\| role === 'admin'.*\/direction/s);
  assert.match(route, /return '\/connexion'/);
});

test('le Campus garde un seul espace Paramètres, sans écran personnel autonome', () => {
  const profile = read('components/campus/ProfilReglages.tsx');
  const settings = read('components/campus/NavigationParametres.tsx');
  const parametres = read('app/campus/parametres/page.tsx');
  const menu = read('components/campus/MenuCampus.tsx');
  assert.doesNotMatch(profile, /Préférences et sécurité|Ouvrir Paramètres/);
  assert.match(profile, /Signaler un problème/);
  assert.match(profile, /depart="report"/);
  assert.doesNotMatch(profile, /Mode sombre|Activer les notifications|Code secret actuel/);
  assert.match(settings, /ENTREES_PARAMETRES/);
  assert.match(settings, /Appareils/);
  assert.match(settings, /Sécurité/);
  const ancienLibelle = ['Paramètres', 'personnels'].join(' ');
  assert.doesNotMatch(settings, /signalement/);
  assert.equal(settings.includes(ancienLibelle), false);
  assert.match(parametres, /Tous vos réglages/);
  assert.equal(menu.includes(ancienLibelle), false);
});

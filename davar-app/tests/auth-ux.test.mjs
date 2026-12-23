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

test('la limite historique ne promet plus deux appareils physiques', () => {
  const login = read('components/LoginForm.tsx');
  const empreinte = read('components/EmpreinteConnexion.tsx');
  const policy = read('AUTH-APPAREILS.md');
  assert.doesNotMatch(login, /Deux appareils/);
  assert.doesNotMatch(empreinte, /Deux appareils/);
  assert.match(policy, /contexte de navigation/);
  assert.match(policy, /ne bloque donc pas/);
});

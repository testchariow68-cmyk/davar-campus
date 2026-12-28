import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSessionDevice, deviceCookieIsUsable } from '../lib/server/session-device.ts';

test('le libellé de contexte reste descriptif pour les navigateurs courants', () => {
  assert.deepEqual(
    describeSessionDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'),
    {
      name: 'Chrome sur Windows',
      browser: 'Chrome',
      operatingSystem: 'Windows',
      kind: 'browser',
    }
  );
  assert.equal(
    describeSessionDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1').name,
    'Safari sur iOS, iPhone'
  );
});

test('un cookie de contexte doit rester opaque et de longueur bornée', () => {
  assert.equal(deviceCookieIsUsable('a'.repeat(32)), true);
  assert.equal(deviceCookieIsUsable('a'.repeat(128)), true);
  assert.equal(deviceCookieIsUsable('a'.repeat(31)), false);
  assert.equal(deviceCookieIsUsable('cookie lisible'), false);
  assert.equal(deviceCookieIsUsable(undefined), false);
});

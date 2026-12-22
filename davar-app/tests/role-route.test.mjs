import test from 'node:test';
import assert from 'node:assert/strict';
import { routeApresConnexion } from '../lib/role-route.ts';

test('le rôle admin et le rôle staff ouvrent toujours la Direction', () => {
  assert.equal(routeApresConnexion('admin'), '/direction');
  assert.equal(routeApresConnexion('staff'), '/direction');
});

test('le rôle étudiant ouvre le Campus', () => {
  assert.equal(routeApresConnexion('student'), '/campus');
});

test('un rôle absent ou inconnu ne tombe jamais par défaut sur le Campus', () => {
  assert.throws(() => routeApresConnexion(undefined), /Rôle de session inconnu/);
  assert.throws(() => routeApresConnexion(null), /Rôle de session inconnu/);
  assert.throws(() => routeApresConnexion('coach'), /Rôle de session inconnu/);
});

/**
 * Point d'entrée après authentification dans l'organisation actuelle.
 *
 * Tant que DAVAR est mono-organisation, le rôle applicatif du compte suffit :
 * Direction pour le propriétaire et le staff, Campus pour l'étudiant. Un rôle
 * absent ou inconnu ne doit JAMAIS tomber silencieusement sur le Campus : ce
 * serait une confusion de fonction et potentiellement de périmètre.
 *
 * Quand les organisations seront introduites, l'appelant devra fournir le rôle
 * de l'adhésion active (`organization_members`) et non un rôle global de compte.
 */
export function routeApresConnexion(role: unknown): '/direction' | '/campus' {
  if (role === 'admin' || role === 'staff') return '/direction';
  if (role === 'student') return '/campus';
  throw new Error('Rôle de session inconnu : routage refusé');
}

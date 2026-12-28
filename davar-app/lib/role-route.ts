/**
 * Point d'entree apres authentification dans l'organisation actuelle.
 *
 * Tant que DAVAR est mono-organisation, le rôle du compte suffit : direction
 * pour le propriétaire et le staff, campus pour l'étudiant. Lorsque les
 * organisations seront introduites, cette décision devra utiliser le rôle de
 * l'adhésion active (organization_members) plutôt que le rôle global du compte.
 */
export function routeApresConnexion(role: unknown): '/direction' | '/campus' | '/connexion' {
  if (role === 'student') return '/campus';
  if (role === 'staff' || role === 'admin') return '/direction';
  // Aucun rôle inconnu ne doit être assimilé à un étudiant par défaut.
  return '/connexion';
}

/**
 * Politique de persistance des sessions.
 *
 * Une personne ne doit pas être sortie du Campus ou de la Direction après
 * quelques semaines d'inactivité apparente. La session reste donc persistante
 * pendant une très longue durée et se renouvelle lorsqu'elle est utilisée.
 *
 * Une déconnexion explicite, une suspension, un changement de code secret ou
 * une réinitialisation de mot de passe révoquent toujours la session ; cette
 * politique ne désactive aucun de ces verrous de sécurité.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Durée d'inactivité de secours : dix ans, renouvelée à l'utilisation. */
export const SESSION_IDLE_TTL_MS = 3650 * DAY_MS;
/** Plafond absolu de sécurité : dix ans pour éviter une session immortelle. */
export const SESSION_ABSOLUTE_TTL_MS = 3650 * DAY_MS;
/**
 * Le navigateur garde le cookie environ 400 jours. Le proxy le renouvelle à
 * chaque requête authentifiée afin qu'une personne active ne soit pas sortie.
 */
export const SESSION_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

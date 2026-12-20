/**
 * Politique commune de durée des sessions.
 *
 * Une utilisation normale renouvelle la session glissante après 24 heures,
 * mais aucune session ne peut dépasser le plafond absolu. Les invalidations
 * explicites (déconnexion, suspension, réinitialisation du mot de passe et
 * révocation) restent prioritaires sur ces durées.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Délai d'inactivité avant expiration, renouvelé lors d'une utilisation. */
export const SESSION_IDLE_TTL_MS = 30 * DAY_MS;
/** Plafond depuis la création : une session ne devient jamais immortelle. */
export const SESSION_ABSOLUTE_TTL_MS = 90 * DAY_MS;

/**
 * Attributs temporels à appliquer au cookie pour qu'il expire exactement avec
 * la ligne `sessions` correspondante. Garder cette conversion pure permet de
 * la tester sans dépendre de Next.js.
 */
export function sessionCookieTiming(expiresAtMs: number, now = Date.now()): {
  expiresAtMs: number;
  maxAgeSeconds: number;
} {
  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(now)) {
    throw new TypeError('Échéance de session invalide');
  }
  return {
    expiresAtMs,
    maxAgeSeconds: Math.max(0, Math.ceil((expiresAtMs - now) / 1000)),
  };
}

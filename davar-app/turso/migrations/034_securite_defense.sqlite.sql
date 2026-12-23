-- 034 — journal de défense et de validation anti-bot.
--
-- Additif uniquement : aucun compte, aucun secret et aucune donnée personnelle
-- n'est inséré. Les événements contiennent au plus un alias HMAC d'origine,
-- jamais l'adresse IP ou l'e-mail en clair. `prev_hash` et `event_hash` rendent
-- toute modification ou suppression visible lors d'une vérification de chaîne.
CREATE TABLE security_events (
  id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL UNIQUE CHECK (sequence > 0),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'honeypot', 'turnstile_missing', 'turnstile_failed',
    'turnstile_error', 'security_not_configured', 'passkey_failed'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high')),
  source TEXT NOT NULL,
  subject_hash TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  occurred_at_ms INTEGER NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_security_events_sequence ON security_events(sequence);
CREATE INDEX idx_security_events_at ON security_events(occurred_at_ms);

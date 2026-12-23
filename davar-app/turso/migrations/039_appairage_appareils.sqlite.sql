-- DAVAR Campus / migration 039 — appairage explicite des appareils.
--
-- Un appareil déjà connecté peut autoriser un second contexte par un code QR
-- très court et à usage unique. Le plafond porte sur les contextes actifs
-- regroupés par device_hash : deux contextes maximum, jamais un nombre déduit
-- d'un User-Agent. Une session révoquée ou déconnectée libère son emplacement.
-- Le code brut n'est jamais stocké : seule son empreinte est conservée.
CREATE TABLE device_pairing_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  source_session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL CHECK (expires_at_ms > created_at_ms),
  used_at_ms INTEGER,
  claimed_session_hash TEXT
);
CREATE INDEX idx_device_pairing_user ON device_pairing_challenges(user_id, created_at_ms);
CREATE INDEX idx_device_pairing_expiry ON device_pairing_challenges(expires_at_ms, used_at_ms);

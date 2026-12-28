-- DAVAR Campus / migration 036 — limitation globale à deux appareils.
--
-- Additif uniquement : les sessions existantes restent valides. Une session
-- créée par le code actuel porte désormais l'empreinte SHA-256 d'un cookie
-- d'appareil opaque ; le cookie brut ne quitte jamais le navigateur.
-- La règle de deux appareils est appliquée dans le noyau d'authentification,
-- pas par le navigateur, et les anciennes sessions NULL sont comptées comme
-- un appareil historique unique pendant la transition.
ALTER TABLE sessions ADD COLUMN device_hash TEXT;
CREATE INDEX idx_sessions_user_device ON sessions(user_id, device_hash);

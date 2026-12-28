-- 031_code_secret_annulation — retour sécurisé après un changement de code.
-- ADDITIVE UNIQUEMENT : l'ancien vérificateur reste chiffré/empreinté, jamais le code en clair.
-- Le lien est à usage unique, expirant, et ne fonctionne que si le code changé
-- est toujours celui qui avait été posé au moment de la demande.

CREATE TABLE code_change_rollbacks (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  previous_password_hash TEXT NOT NULL,
  expected_password_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL CHECK (expires_at_ms > created_at_ms),
  used_at_ms INTEGER
);
CREATE INDEX idx_code_change_rollbacks_user ON code_change_rollbacks(user_id, created_at_ms);
CREATE INDEX idx_code_change_rollbacks_expiry ON code_change_rollbacks(expires_at_ms);

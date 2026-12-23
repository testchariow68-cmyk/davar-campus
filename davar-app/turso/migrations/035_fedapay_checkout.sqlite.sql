-- DAVAR Campus / migration 035 — FedaPay et achats publics.
--
-- Les deux tables historiques sont conservées sous un nom *_legacy : SQLite ne
-- sait pas modifier une contrainte CHECK avec ALTER TABLE. On les renomme sans
-- supprimer aucune ligne, puis on recrée les tables opérationnelles avec
-- FedaPay et les coordonnées minimales d'un acheteur invité. Les lignes
-- historiques sont recopiées avant que la migration ne soit enregistrée.
-- Aucun paiement ni aucun accès n'est créé par cette migration.
PRAGMA foreign_keys = ON;

ALTER TABLE payment_events RENAME TO payment_events_legacy;
ALTER TABLE payment_intents RENAME TO payment_intents_legacy;

CREATE TABLE payment_intents (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  buyer_email_normalized TEXT,
  buyer_display_name TEXT,
  training_id TEXT NOT NULL REFERENCES trainings(id),
  provider TEXT NOT NULL CHECK (provider IN ('flutterwave','fedapay','moneyfusion','chariow_external')),
  provider_ref TEXT,
  amount_cfa INTEGER NOT NULL CHECK (amount_cfa > 0),
  currency TEXT NOT NULL CHECK (currency = 'XOF'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','failed','refunded')),
  created_at_ms INTEGER NOT NULL,
  UNIQUE (provider,provider_ref)
);

CREATE TABLE payment_events (
  provider TEXT NOT NULL CHECK (provider IN ('flutterwave','fedapay','moneyfusion','chariow_external')),
  event_id TEXT NOT NULL,
  intent_id TEXT NOT NULL REFERENCES payment_intents(id),
  received_at_ms INTEGER NOT NULL,
  PRIMARY KEY (provider,event_id)
);

INSERT INTO payment_intents(
  id, user_id, training_id, provider, provider_ref, amount_cfa, currency, status, created_at_ms
)
SELECT id, user_id, training_id, provider, provider_ref, amount_cfa, currency, status, created_at_ms
FROM payment_intents_legacy;

INSERT INTO payment_events(provider, event_id, intent_id, received_at_ms)
SELECT provider, event_id, intent_id, received_at_ms
FROM payment_events_legacy;

CREATE INDEX idx_payment_intents_buyer_email ON payment_intents(buyer_email_normalized);

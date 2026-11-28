-- 029_ressources_ordre_etudiant.sqlite.sql — ordre personnel de la bibliothèque.
--
-- « Tout » reste toujours automatique (avancement puis date d’ajout).
-- Dans les filtres Livres et Audios, l’étudiant peut choisir son propre ordre.
-- Une ligne ne contient aucune donnée de lecture : uniquement le rang choisi.

CREATE TABLE resource_user_order (
  user_id TEXT NOT NULL REFERENCES users(id),
  resource_id TEXT NOT NULL REFERENCES resources(id),
  kind TEXT NOT NULL CHECK (kind IN ('book','audio')),
  rank INTEGER NOT NULL CHECK (rank > 0),
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_id, resource_id)
);

CREATE INDEX idx_resource_user_order_user_kind
  ON resource_user_order(user_id, kind, rank);

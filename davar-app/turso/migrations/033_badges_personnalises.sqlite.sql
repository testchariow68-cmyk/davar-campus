-- 033 — Badges supplémentaires créés par le propriétaire.
--
-- Le catalogue du prototype reste dans `badge_defs` et n'est jamais remplacé.
-- Cette table additive porte uniquement les informations propres à un badge
-- ajouté ensuite : les règles sont saisies par l'utilisateur et conservées comme
-- texte, mais ne sont pas interprétées par le moteur automatique.
CREATE TABLE badge_custom_defs (
  badge_id TEXT PRIMARY KEY REFERENCES badge_defs(id),
  function_text TEXT NOT NULL,
  award_moment TEXT NOT NULL,
  conditions_text TEXT NOT NULL,
  asset_svg TEXT NOT NULL,
  asset_alt TEXT NOT NULL,
  generation_provider TEXT NOT NULL DEFAULT 'fallback' CHECK (generation_provider IN ('gemini','qwen','fallback')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_badge_custom_created ON badge_custom_defs(created_at_ms);

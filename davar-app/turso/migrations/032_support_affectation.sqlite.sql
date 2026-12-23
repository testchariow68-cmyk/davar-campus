-- 032_support_affectation — répartir les discussions directes entre les membres
-- Support actifs sans exposer tout le fil à toute l'équipe.
--
-- Une conversation ouverte ne porte qu'un seul membre Support à la fois.
-- L'affectation expire après une période d'inactivité ; le prochain message
-- peut alors choisir aléatoirement un membre actif, y compris le même.
-- Additif : aucune conversation ni aucun message existant n'est supprimé.

ALTER TABLE conversations ADD COLUMN support_staff_id TEXT REFERENCES users(id);
ALTER TABLE conversations ADD COLUMN support_assignment_until_ms INTEGER;
CREATE INDEX idx_conversations_support_assignment
  ON conversations(mode, support_staff_id, support_assignment_until_ms, resolved);

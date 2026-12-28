-- 030_certificats_annulation.sqlite.sql — annulation visible d’une demande en attente.
--
-- Le statut historique « refused » reste compatible avec le CHECK existant.
-- cancelled_at_ms distingue une annulation demandée par l’étudiant d’un refus de
-- la direction, sans réécrire la table ni supprimer de données historiques.

ALTER TABLE certificate_requests ADD COLUMN cancelled_at_ms INTEGER;

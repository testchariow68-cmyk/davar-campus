-- DAVAR Campus / migration 038 — contexte descriptif de navigation.
--
-- La production connue possède déjà v36 (device_hash + son index) et v37
-- (affectations du staff). Cette migration est donc séparée de v36 : elle ne
-- réintroduit pas une colonne existante et ne change pas la règle d'accès.
-- Ces champs décrivent un navigateur ou un profil pour aider l'utilisateur à
-- retrouver une session ; ils ne prouvent pas l'identité d'un appareil physique
-- et n'activent aucune limite « deux appareils ».
ALTER TABLE sessions ADD COLUMN device_name TEXT;
ALTER TABLE sessions ADD COLUMN browser_name TEXT;
ALTER TABLE sessions ADD COLUMN os_name TEXT;
ALTER TABLE sessions ADD COLUMN context_kind TEXT NOT NULL DEFAULT 'browser';

-- DAVAR Campus / migration 037 — périmètres étudiants du staff.
--
-- Additif uniquement : un membre de l'équipe ne voit les fiches et travaux
-- individuels que des étudiants qui lui sont affectés. Les agrégats propres à
-- son rôle peuvent rester calculés sur le périmètre autorisé, mais aucune URL
-- ne doit transformer un identifiant d'étudiant en accès transversal.
CREATE TABLE staff_student_assignments (
  staff_id TEXT NOT NULL REFERENCES users(id),
  student_id TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT REFERENCES users(id),
  assigned_at_ms INTEGER NOT NULL,
  PRIMARY KEY (staff_id, student_id),
  CHECK (staff_id <> student_id)
);
CREATE INDEX idx_staff_student_assignments_student
  ON staff_student_assignments(student_id, staff_id);

-- Berechtigungsrollen auf admin/user vereinheitlichen.
-- Nur bisherige teacher/student-Konten umstellen; job_title bleibt unveraendert.
-- Auch deaktivierte Konten werden umgestellt. Wiederholtes Ausfuehren ist folgenlos.
UPDATE `User`
SET `role` = 'user'
WHERE `role` IN ('teacher', 'student');

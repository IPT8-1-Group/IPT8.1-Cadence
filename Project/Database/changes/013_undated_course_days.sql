-- NULL bezeichnet einen logischen Planungstag ohne Kalenderdatum.
-- Bestehende Datumswerte bleiben erhalten.
ALTER TABLE Course_day MODIFY COLUMN `date` INT NULL DEFAULT NULL;

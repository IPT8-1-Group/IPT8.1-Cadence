-- Alte JWTs ohne Sitzungs-ID werden nach einem Passwortwechsel ungueltig.
ALTER TABLE `User` ADD COLUMN IF NOT EXISTS password_changed_at DATETIME NULL;

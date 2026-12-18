-- Mit der ausgewaehlten Cadence-Datenbank ausfuehren, z. B. cadence_db.
-- Vorausgesetzt: Schema und Migrationen bis einschliesslich 010.

DROP TEMPORARY TABLE IF EXISTS test_results;
-- ENGINE=MEMORY, damit das ROLLBACK weiter unten die Ergebnisse nicht löscht.
CREATE TEMPORARY TABLE test_results (
    id     INT AUTO_INCREMENT PRIMARY KEY,
    name   VARCHAR(150) NOT NULL,
    result VARCHAR(10)  NOT NULL,
    detail VARCHAR(2048) NULL
) ENGINE = MEMORY;

-- ===============================================================
-- A. Struktur
-- ===============================================================

INSERT INTO test_results (name, result)
SELECT 'Struktur: alle 7 Kerntabellen vorhanden',
       IF(COUNT(*) = 7, 'PASS', 'FAIL')
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('User', 'Token', 'Module', 'Course', 'Course_day',
                     'OutlinePlanning', 'DetailedPlanning');

INSERT INTO test_results (name, result)
SELECT 'Struktur: Course_day.date ist vom Typ INT (Unix-Timestamp)',
       IF(COUNT(*) = 1, 'PASS', 'FAIL')
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'Course_day'
  AND COLUMN_NAME = 'date'
  AND DATA_TYPE = 'int';

INSERT INTO test_results (name, result)
SELECT 'Struktur: 4 Kern-Fremdschlüssel mit ON DELETE CASCADE',
       IF(COUNT(*) = 4, 'PASS', 'FAIL')
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME IN ('fk_token_user', 'fk_course_module', 'fk_coursedate_course',
                          'fk_detail_courseday')
  AND DELETE_RULE = 'CASCADE';

INSERT INTO test_results (name, result)
SELECT 'Struktur: fk_detail_outline hat ON DELETE SET NULL',
       IF(COUNT(*) = 1, 'PASS', 'FAIL')
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME = 'fk_detail_outline'
  AND DELETE_RULE = 'SET NULL';

INSERT INTO test_results (name, result)
SELECT 'Struktur: Grobplanung gehoert verpflichtend zum Modul',
       IF(COUNT(*) = 1, 'PASS', 'FAIL')
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'OutlinePlanning'
  AND COLUMN_NAME = 'fk_module' AND IS_NULLABLE = 'NO';

INSERT INTO test_results (name, result)
SELECT 'Struktur: fk_outline_module schuetzt Modul vor Loeschen',
       IF(COUNT(*) = 1, 'PASS', 'FAIL')
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND CONSTRAINT_NAME = 'fk_outline_module'
  AND DELETE_RULE IN ('RESTRICT', 'NO ACTION');

-- ===============================================================
-- B. Daten (Seeds geladen, keine ungültigen Zustände)
-- ===============================================================

INSERT INTO test_results (name, result)
SELECT 'Daten: Seed-Daten sind geladen (Module vorhanden)',
       IF(COUNT(*) >= 1, 'PASS', 'FAIL')
FROM Module;

INSERT INTO test_results (name, result)
SELECT 'Daten: keine Kurse ohne Modul',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM Course c
LEFT JOIN Module m ON m.id = c.fk_module_id
WHERE m.id IS NULL;

INSERT INTO test_results (name, result)
SELECT 'Daten: keine Grobplanung ohne Modul',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM OutlinePlanning o
LEFT JOIN Module m ON m.id = o.fk_module
WHERE m.id IS NULL;

INSERT INTO test_results (name, result)
SELECT 'Daten: keine Kurstage ohne Kurs',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM Course_day cd
LEFT JOIN Course c ON c.id = cd.fk_course_id
WHERE c.id IS NULL;

INSERT INTO test_results (name, result)
SELECT 'Daten: keine Feinplanung ohne Kurstag',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM DetailedPlanning dp
LEFT JOIN Course_day cd ON cd.id = dp.fk_course_day
WHERE cd.id IS NULL;

INSERT INTO test_results (name, result)
SELECT 'Daten: Kurstage enden nach ihrem Beginn',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM Course_day
WHERE end_time <= start_time;

INSERT INTO test_results (name, result)
SELECT 'Daten: Dauer der Feinplanung ist größer als 0',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM DetailedPlanning
WHERE dur_min <= 0;

INSERT INTO test_results (name, result)
SELECT 'Daten: Feinplanung pro Tag nicht länger als der Kurstag',
       IF(COUNT(*) = 0, 'PASS', 'FAIL')
FROM (
    SELECT cd.id
    FROM Course_day cd
    JOIN DetailedPlanning dp ON dp.fk_course_day = cd.id
    GROUP BY cd.id, cd.start_time, cd.end_time
    HAVING SUM(dp.dur_min) > TIMESTAMPDIFF(MINUTE, cd.start_time, cd.end_time)
) AS zu_lang;

-- ===============================================================
-- C. Verhalten (Constraints und ON DELETE-Regeln)
-- Läuft in einer Transaktion, am Ende ROLLBACK.
-- ===============================================================

DROP PROCEDURE IF EXISTS run_schema_tests;

DELIMITER //

CREATE PROCEDURE run_schema_tests()
BEGIN
    DECLARE v INT DEFAULT 0;
    DECLARE test_user INT;
    DECLARE test_module INT;
    DECLARE test_course INT;
    DECLARE test_day INT;
    DECLARE test_outline INT;
    DECLARE test_detail INT;
    DECLARE test_email VARCHAR(50);
    DECLARE test_code VARCHAR(20);
    DECLARE missing_user INT;
    DECLARE missing_module INT;
    DECLARE missing_course INT;
    DECLARE missing_day INT;

    -- Auch bei unerwarteten SQL-Fehlern keine Testdaten zuruecklassen.
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SET test_email = CONCAT('dbtest-', LEFT(REPLACE(UUID(), '-', ''), 16), '@example.test');
    SET test_code = CONCAT('T', LEFT(REPLACE(UUID(), '-', ''), 16));

    INSERT INTO `User` (email, password_hash, `role`, active)
    VALUES (test_email, SHA2(UUID(), 256), 'user', TRUE);
    SET test_user = LAST_INSERT_ID();

    INSERT INTO Module (title, code) VALUES ('DB-Testmodul', test_code);
    SET test_module = LAST_INSERT_ID();
    INSERT INTO Course (title, fk_module_id) VALUES ('DB-Testkurs', test_module);
    SET test_course = LAST_INSERT_ID();
    INSERT INTO Course_day (`date`, start_time, end_time, fk_course_id)
    VALUES (UNIX_TIMESTAMP(CURDATE()), '08:00:00', '09:00:00', test_course);
    SET test_day = LAST_INSERT_ID();
    INSERT INTO OutlinePlanning (title, fk_module, day_index, position)
    VALUES ('DB-Testthema', test_module, 0, 0);
    SET test_outline = LAST_INSERT_ID();
    INSERT INTO DetailedPlanning (topic, dur_min, position, fk_course_day, fk_outline_planning)
    VALUES ('DB-Testlektion', 30, 1, test_day, test_outline);
    SET test_detail = LAST_INSERT_ID();

    -- Jeweils eine nicht vorhandene ID unterhalb der kleinsten gespeicherten ID.
    SELECT LEAST(0, MIN(id)) - 1 INTO missing_user FROM `User`;
    SELECT LEAST(0, MIN(id)) - 1 INTO missing_module FROM Module;
    SELECT LEAST(0, MIN(id)) - 1 INTO missing_course FROM Course;
    SELECT LEAST(0, MIN(id)) - 1 INTO missing_day FROM Course_day;

    -- C1. Ungueltige Eingaben werden mit dem erwarteten Fehler abgelehnt.
    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1062 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO `User` (email, password_hash, `role`)
        VALUES (test_email, SHA2(UUID(), 256), 'user');
        INSERT INTO test_results (name, result, detail)
        VALUES ('UNIQUE: doppelte E-Mail wird abgelehnt (1062)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1062 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO Module (title, code) VALUES ('Doppelt', test_code);
        INSERT INTO test_results (name, result, detail)
        VALUES ('UNIQUE: doppelter Modulcode wird abgelehnt (1062)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1048 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO Module (title, code) VALUES (NULL, CONCAT(test_code, 'N'));
        INSERT INTO test_results (name, result, detail)
        VALUES ('NOT NULL: Modul ohne Titel wird abgelehnt (1048)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1452 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO Course (title, fk_module_id) VALUES ('Ohne Modul', missing_module);
        INSERT INTO test_results (name, result, detail)
        VALUES ('FK: Kurs mit unbekanntem Modul wird abgelehnt (1452)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1452 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO OutlinePlanning (title, fk_module, day_index, position)
        VALUES ('Ohne Modul', missing_module, 0, 0);
        INSERT INTO test_results (name, result, detail)
        VALUES ('FK: Grobplanung mit unbekanntem Modul wird abgelehnt (1452)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1452 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO Token (public_key, expires_at, fk_user_id)
        VALUES ('test', NOW() + INTERVAL 1 DAY, missing_user);
        INSERT INTO test_results (name, result, detail)
        VALUES ('FK: Token mit unbekanntem User wird abgelehnt (1452)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1452 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO Course_day (`date`, start_time, end_time, fk_course_id)
        VALUES (UNIX_TIMESTAMP(CURDATE()), '08:00:00', '09:00:00', missing_course);
        INSERT INTO test_results (name, result, detail)
        VALUES ('FK: Kurstag mit unbekanntem Kurs wird abgelehnt (1452)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1452 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        INSERT INTO DetailedPlanning (topic, dur_min, position, fk_course_day)
        VALUES ('Ohne Kurstag', 30, 1, missing_day);
        INSERT INTO test_results (name, result, detail)
        VALUES ('FK: Feinplanung mit unbekanntem Kurstag wird abgelehnt (1452)',
                IF(expected AND NOT other, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    -- C2. Ein Modul mit Grobplanung darf nicht direkt geloescht werden.
    BEGIN
        DECLARE expected BOOL DEFAULT FALSE;
        DECLARE other BOOL DEFAULT FALSE;
        DECLARE error_number INT;
        DECLARE error_state CHAR(5);
        DECLARE error_message TEXT;
        DECLARE CONTINUE HANDLER FOR 1451 SET expected = TRUE;
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        BEGIN
            GET DIAGNOSTICS CONDITION 1
                error_number = MYSQL_ERRNO,
                error_state = RETURNED_SQLSTATE,
                error_message = MESSAGE_TEXT;
            SET other = TRUE;
        END;
        DELETE FROM Module WHERE id = test_module;
        SELECT COUNT(*) INTO v FROM Module WHERE id = test_module;
        INSERT INTO test_results (name, result, detail)
        VALUES ('RESTRICT: Modul mit Grobplanung bleibt erhalten (1451)',
                IF(expected AND NOT other AND v = 1, 'PASS', 'FAIL'),
                IF(other, CONCAT('SQL ', error_number, ' [', error_state, ']: ', error_message),
                   IF(expected, NULL, 'Der erwartete SQL-Fehler blieb aus.')));
    END;

    -- C3. User loeschen entfernt seine Tokens.
    INSERT INTO Token (public_key, expires_at, fk_user_id)
    VALUES ('test', NOW() + INTERVAL 1 DAY, test_user);
    DELETE FROM `User` WHERE id = test_user;
    SELECT COUNT(*) INTO v FROM Token WHERE fk_user_id = test_user;
    INSERT INTO test_results (name, result)
    VALUES ('CASCADE: User loeschen entfernt seine Tokens', IF(v = 0, 'PASS', 'FAIL'));

    -- C4. Zuerst die modulweite Grobplanung loeschen; Feinplanung bleibt bestehen.
    DELETE FROM OutlinePlanning WHERE fk_module = test_module;
    SELECT COUNT(*) INTO v FROM DetailedPlanning
    WHERE id = test_detail AND fk_outline_planning IS NULL;
    INSERT INTO test_results (name, result)
    VALUES ('SET NULL: Grobplanung loeschen behaelt Feinplanung ohne Themenverknuepfung',
            IF(v = 1, 'PASS', 'FAIL'));

    -- C5. Jetzt kann das Modul geloescht werden; die Kurskette wird kaskadiert.
    DELETE FROM Module WHERE id = test_module;
    SELECT (SELECT COUNT(*) FROM Module WHERE id = test_module)
         + (SELECT COUNT(*) FROM Course WHERE fk_module_id = test_module)
         + (SELECT COUNT(*) FROM Course_day WHERE fk_course_id = test_course)
         + (SELECT COUNT(*) FROM OutlinePlanning WHERE fk_module = test_module)
         + (SELECT COUNT(*) FROM DetailedPlanning WHERE fk_course_day = test_day)
    INTO v;
    INSERT INTO test_results (name, result)
    VALUES ('CASCADE: Modul ohne Grobplanung loeschen entfernt Kurse, Tage und Feinplanung',
            IF(v = 0, 'PASS', 'FAIL'));

    -- Alle Testdaten und Loeschungen zuruecknehmen.
    ROLLBACK;
END //

DELIMITER ;

CALL run_schema_tests();
DROP PROCEDURE run_schema_tests;

-- ===============================================================
-- D. Farbige Terminalausgabe
-- Client-Aufruf mit --batch --raw --skip-column-names.
-- Ohne --raw werden die ANSI-Steuerzeichen vom Client maskiert.
-- Optional vorab SET @test_color = 0; fuer Ausgabe ohne Farben.
-- ===============================================================

SET @test_color = COALESCE(@test_color, 1);
SET @test_reset = IF(@test_color, CONCAT(CHAR(27), '[0m'), '');
SET @test_green = IF(@test_color, CONCAT(CHAR(27), '[32m'), '');
SET @test_red = IF(@test_color, CONCAT(CHAR(27), '[31m'), '');
SET @test_heading = IF(@test_color, CONCAT(CHAR(27), '[1;36m'), '');

SELECT output_line
FROM (
    SELECT 0 AS section_order, 0 AS line_order,
           CONCAT(CHAR(10), @test_heading, 'DATENBANKTESTS | ', DATABASE(), @test_reset) AS output_line
    UNION ALL
    SELECT 1, 0, CONCAT(CHAR(10), @test_heading, 'STRUKTUR', @test_reset)
    UNION ALL
    SELECT 2, 0, CONCAT(CHAR(10), @test_heading, 'DATEN UND SEEDS', @test_reset)
    UNION ALL
    SELECT 3, 0, CONCAT(CHAR(10), @test_heading, 'CONSTRAINTS UND LOESCHREGELN', @test_reset)
    UNION ALL
    SELECT CASE
               WHEN name LIKE 'Struktur:%' THEN 1
               WHEN name LIKE 'Daten:%' THEN 2
               ELSE 3
           END,
           id,
           CONCAT(
               '  ', IF(result = 'PASS', @test_green, @test_red),
               '[', result, ']', @test_reset, ' ', LPAD(id, 2, '0'), '  ',
               CASE
                   WHEN name LIKE 'Struktur:%' OR name LIKE 'Daten:%'
                   THEN TRIM(SUBSTRING(name, LOCATE(':', name) + 1))
                   ELSE name
               END,
               IF(detail IS NULL OR detail = '', '',
                  CONCAT(CHAR(10), '             ', @test_red, detail, @test_reset))
           )
    FROM test_results
) AS formatted_results
ORDER BY section_order, line_order;

SELECT CONCAT(
    CHAR(10), @test_heading, 'ERGEBNIS', @test_reset, '  ',
    COUNT(*), ' Tests | ',
    @test_green, COALESCE(SUM(result = 'PASS'), 0), ' bestanden', @test_reset, ' | ',
    IF(COALESCE(SUM(result = 'FAIL'), 0) = 0, @test_green, @test_red),
    COALESCE(SUM(result = 'FAIL'), 0), ' fehlgeschlagen', @test_reset, CHAR(10)
) AS output_line
FROM test_results;

-- ===============================================================
-- E. Optionale Performance-Pruefung (separat ausfuehren)
-- EXPLAIN hat keine PASS/FAIL-Wertung und bleibt aus der Testausgabe heraus.
-- Bei sehr kleinen Tabellen kann ein Table Scan sinnvoll sein.
-- ===============================================================

-- EXPLAIN SELECT * FROM Course_day WHERE fk_course_id = 1;
-- EXPLAIN SELECT * FROM DetailedPlanning WHERE fk_course_day = 1;
-- EXPLAIN SELECT * FROM Course_day
-- WHERE `date` BETWEEN UNIX_TIMESTAMP(CURDATE())
--                   AND UNIX_TIMESTAMP(CURDATE() + INTERVAL 30 DAY);

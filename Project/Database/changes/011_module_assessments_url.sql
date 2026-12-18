ALTER TABLE Module
    ADD COLUMN IF NOT EXISTS external_url VARCHAR(2048) NULL,
    ADD COLUMN IF NOT EXISTS assessments JSON NULL;

DROP PROCEDURE IF EXISTS migrate_module_assessments;
DELIMITER //
CREATE PROCEDURE migrate_module_assessments()
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Course'
          AND COLUMN_NAME = 'assessment'
    ) THEN
        SET @copy_assessments = '
            UPDATE Module m
            INNER JOIN (
                SELECT fk_module_id,
                       JSON_ARRAYAGG(assessment ORDER BY first_course) AS assessments
                FROM (
                    SELECT fk_module_id, TRIM(assessment) AS assessment, MIN(id) AS first_course
                    FROM Course
                    WHERE assessment IS NOT NULL AND TRIM(assessment) <> ''''
                    GROUP BY fk_module_id, TRIM(assessment)
                ) distinct_assessments
                GROUP BY fk_module_id
            ) old_values ON old_values.fk_module_id = m.id
            SET m.assessments = old_values.assessments
            WHERE m.assessments IS NULL';
        PREPARE copy_statement FROM @copy_assessments;
        EXECUTE copy_statement;
        DEALLOCATE PREPARE copy_statement;
    END IF;
    UPDATE Module SET assessments = JSON_ARRAY() WHERE assessments IS NULL;
END //
DELIMITER ;
CALL migrate_module_assessments();
DROP PROCEDURE migrate_module_assessments;

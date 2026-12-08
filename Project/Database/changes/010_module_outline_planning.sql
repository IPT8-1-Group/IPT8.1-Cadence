DROP PROCEDURE IF EXISTS migrate_module_outline_planning;
DELIMITER //
CREATE PROCEDURE migrate_module_outline_planning()
BEGIN
    DECLARE lock_acquired INT DEFAULT 0;
    DECLARE invalid_topics INT DEFAULT 0;
    DECLARE constraint_count INT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        DROP TEMPORARY TABLE IF EXISTS cadence_migration_outline_order;
        DROP TEMPORARY TABLE IF EXISTS cadence_migration_course_days;
        IF lock_acquired = 1 THEN
            DO RELEASE_LOCK('cadence_module_outlines');
        END IF;
        RESIGNAL;
    END;

    SELECT GET_LOCK('cadence_module_outlines', 30) INTO lock_acquired;
    IF lock_acquired IS NULL OR lock_acquired <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Eine andere Modulplanungs-Migration laeuft.';
    END IF;

    ALTER TABLE OutlinePlanning
        ADD COLUMN IF NOT EXISTS fk_module INT NULL,
        ADD COLUMN IF NOT EXISTS day_index INT NULL,
        ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0;
    ALTER TABLE OutlinePlanning MODIFY COLUMN fk_course INT NULL;

    SELECT COUNT(*) INTO invalid_topics
    FROM OutlinePlanning o
    LEFT JOIN Course c ON c.id = o.fk_course
    LEFT JOIN Module m ON m.id = c.fk_module_id
    WHERE o.fk_module IS NULL AND m.id IS NULL;
    IF invalid_topics > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Mindestens ein altes Thema hat kein zuordenbares Modul.';
    END IF;

    DROP TEMPORARY TABLE IF EXISTS cadence_migration_course_days;
    CREATE TEMPORARY TABLE cadence_migration_course_days AS
    SELECT id, fk_course_id,
           ROW_NUMBER() OVER (PARTITION BY fk_course_id ORDER BY `date`, start_time, id) - 1 AS day_index
    FROM Course_day;

    DROP TEMPORARY TABLE IF EXISTS cadence_migration_outline_order;
    CREATE TEMPORARY TABLE cadence_migration_outline_order AS
    SELECT outline_id, day_index, position
    FROM (
        SELECT assignments.outline_id, days.day_index, assignments.position,
               ROW_NUMBER() OVER (
                   PARTITION BY assignments.outline_id
                   ORDER BY days.day_index, assignments.position, assignments.day_id
               ) AS selected_row
        FROM (
            SELECT fk_outline AS outline_id, fk_day AS day_id, position
            FROM OutlinePlanningDay
            UNION ALL
            SELECT fk_outline_planning AS outline_id, fk_course_day AS day_id, position
            FROM DetailedPlanning WHERE fk_outline_planning IS NOT NULL
        ) assignments
        INNER JOIN cadence_migration_course_days days ON days.id = assignments.day_id
        INNER JOIN OutlinePlanning topic ON topic.id = assignments.outline_id
            AND topic.fk_course = days.fk_course_id
        WHERE topic.fk_module IS NULL
    ) ranked
    WHERE selected_row = 1;

    START TRANSACTION;
    UPDATE OutlinePlanning topic
    INNER JOIN Course course ON course.id = topic.fk_course
    LEFT JOIN cadence_migration_outline_order old_order ON old_order.outline_id = topic.id
    SET topic.fk_module = course.fk_module_id,
        topic.day_index = old_order.day_index,
        topic.position = GREATEST(0, COALESCE(old_order.position, topic.id) - 1),
        topic.fk_course = NULL
    WHERE topic.fk_module IS NULL;
    COMMIT;

    ALTER TABLE OutlinePlanning MODIFY COLUMN fk_module INT NOT NULL;
    SELECT COUNT(*) INTO constraint_count
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'OutlinePlanning'
      AND COLUMN_NAME = 'fk_module' AND REFERENCED_TABLE_NAME = 'Module';
    IF constraint_count = 0 THEN
        ALTER TABLE OutlinePlanning
            ADD CONSTRAINT fk_outline_module FOREIGN KEY (fk_module)
                REFERENCES Module(id) ON DELETE RESTRICT;
    END IF;
    CREATE INDEX IF NOT EXISTS idx_outline_module_order
        ON OutlinePlanning (fk_module, day_index, position, id);

    DROP TEMPORARY TABLE cadence_migration_outline_order;
    DROP TEMPORARY TABLE cadence_migration_course_days;
    DO RELEASE_LOCK('cadence_module_outlines');
END //
DELIMITER ;

CALL migrate_module_outline_planning();
DROP PROCEDURE migrate_module_outline_planning;

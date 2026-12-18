-- In der Cadence-Datenbank ausfuehren, falls die Tabelle noch fehlt.
-- Bestehende Tabellen und Lernziele werden nicht veraendert.
-- fk_module verwendet wie Module.id einen vorzeichenbehafteten INT.
CREATE TABLE IF NOT EXISTS ModuleLearningObjective (
    id INT NOT NULL AUTO_INCREMENT,
    fk_module INT NOT NULL,
    objective TEXT NOT NULL,
    position INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_module_learning_objective_order (fk_module, position, id),
    CONSTRAINT fk_module_learning_objective_module
        FOREIGN KEY (fk_module) REFERENCES Module(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

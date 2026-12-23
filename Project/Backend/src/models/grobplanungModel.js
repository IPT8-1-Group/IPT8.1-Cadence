const pool = require('../config/database');
const dayOrder = require('../utils/courseDayOrder');

async function transaction(run) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await run(db);
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

const outlineColumns = 'id, title, `desc`, fk_course, fk_module, day_index, position';

async function getAllOutlines(courseId, moduleId, db = pool) {
  if (courseId) {
    const [rows] = await db.query(
      `SELECT ${outlineColumns} FROM OutlinePlanning WHERE fk_module =
       (SELECT fk_module_id FROM Course WHERE id = ?) ORDER BY position, id`, [courseId]);
    return rows;
  }
  const [rows] = await db.query(
    `SELECT ${outlineColumns} FROM OutlinePlanning ${moduleId ? 'WHERE fk_module = ?' : ''} ORDER BY position, id`,
    moduleId ? [moduleId] : []);
  return rows;
}

async function getOutlineById(id) {
  const [rows] = await pool.query(`SELECT ${outlineColumns} FROM OutlinePlanning WHERE id = ?`, [id]);
  return rows[0];
}

async function createOutline(title, desc, courseId, dayId, moduleId) {
  return transaction(async db => {
    if (courseId) {
      const [courses] = await db.query('SELECT fk_module_id FROM Course WHERE id = ?', [courseId]);
      if (!courses.length || (moduleId && moduleId !== courses[0].fk_module_id)) return null;
      moduleId = courses[0].fk_module_id;
    }
    const [modules] = await db.query('SELECT id FROM Module WHERE id = ? FOR UPDATE', [moduleId]);
    if (!modules.length) return null;
    let dayIndex = null;
    if (dayId != null) {
      if (!courseId || !await lockDays(db, courseId, [dayId])) return null;
      const [days] = await db.query(`SELECT id FROM Course_day WHERE fk_course_id = ? ORDER BY ${dayOrder}`, [courseId]);
      dayIndex = days.findIndex(day => day.id === dayId);
    }
    const [[{ nextPosition }]] = await db.query(
      'SELECT COALESCE(MAX(position), -1) + 1 AS nextPosition FROM OutlinePlanning WHERE fk_module = ?', [moduleId]);
    const [result] = await db.query(
      'INSERT INTO OutlinePlanning (title, `desc`, fk_module, fk_course, day_index, position) VALUES (?, ?, ?, NULL, ?, ?)',
      [title, desc, moduleId, dayIndex, nextPosition]);
    return result.insertId;
  });
}

// The logical day and order belong to the module, independently of class dates.
async function saveModuleLayout(moduleId, positions) {
  return transaction(async db => {
    const [modules] = await db.query('SELECT id FROM Module WHERE id = ? FOR UPDATE', [moduleId]);
    if (!modules.length) return 'not_found';
    const topics = await getAllOutlines(null, moduleId, db);
    const expected = new Set(topics.map(topic => topic.id));
    if (positions.length !== expected.size || !positions.every(item => expected.delete(item.outlineId))) return 'changed';
    for (const item of positions) {
      await db.query('UPDATE OutlinePlanning SET day_index = ?, position = ? WHERE id = ? AND fk_module = ?',
        [item.dayIndex, item.position, item.outlineId, moduleId]);
    }
    return 'saved';
  });
}

async function lockCourse(db, courseId) {
  const [rows] = await db.query('SELECT id FROM Course WHERE id = ? FOR UPDATE', [courseId]);
  return rows.length > 0;
}

async function lockDays(db, courseId, ids) {
  if (!ids.length) return true;
  const [rows] = await db.query(
    'SELECT id FROM Course_day WHERE fk_course_id = ? AND id IN (?) ORDER BY id FOR UPDATE',
    [courseId, ids]
  );
  return rows.length === new Set(ids).size;
}

async function getPlacements(courseId, db = pool) {
  // Existing lessons keep appearing in the overview even if the topic was
  // attached in the detailed plan, where an explicit placement is optional.
  const [items] = await db.query(
    `SELECT topic.id AS outlineId, day.id AS dayId, p.position, COUNT(d.id) AS linkedCount
     FROM OutlinePlanning topic
     INNER JOIN Course course ON course.fk_module_id = topic.fk_module
     INNER JOIN Course_day day ON day.fk_course_id = course.id
     LEFT JOIN OutlinePlanningDay p ON p.fk_day = day.id AND p.fk_outline = topic.id
     LEFT JOIN DetailedPlanning d ON d.fk_course_day = day.id AND d.fk_outline_planning = topic.id
     WHERE course.id = ? AND ((p.fk_outline IS NOT NULL AND p.position > 0) OR d.id IS NOT NULL)
     GROUP BY topic.id, day.id, p.position
     ORDER BY day.id, p.position IS NULL, p.position, MIN(d.position), topic.id`,
    [courseId]
  );
  const [days] = await db.query(`SELECT id FROM Course_day WHERE fk_course_id = ? ORDER BY ${dayOrder}`, [courseId]);
  const topics = await getAllOutlines(courseId, null, db);
  // Position 0 marks an explicit class-specific removal; normal positions start at 1.
  const [removed] = await db.query(`SELECT p.fk_outline FROM OutlinePlanningDay p
    INNER JOIN Course_day day ON day.id = p.fk_day WHERE day.fk_course_id = ? AND p.position = 0`, [courseId]);
  const suppressed = new Set(removed.map(item => item.fk_outline));
  // Explicit class assignments and existing detailed plans take precedence.
  const explicit = new Set(items.map(item => item.outlineId));
  for (const topic of topics) {
    if (topic.day_index !== null && !explicit.has(topic.id) && !suppressed.has(topic.id) && days[topic.day_index]) {
      items.push({ outlineId: topic.id, dayId: days[topic.day_index].id, position: topic.position + 1, linkedCount: 0 });
    }
  }
  return items.sort((a, b) => a.dayId - b.dayId || (a.position ?? 0) - (b.position ?? 0));
}

async function writePosition(db, outlineId, dayId, position) {
  await db.query(
    `INSERT INTO OutlinePlanningDay (fk_outline, fk_day, position) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE position = VALUES(position)`,
    [outlineId, dayId, position]
  );
}

async function placeOutline(courseId, { outlineId, fromDayId, targetDayId, orderedIds }) {
  return transaction(async db => {
    if (!await lockCourse(db, courseId)) return 'not_found';
    const ids = [fromDayId, targetDayId].filter(id => id !== null);
    if (!await lockDays(db, courseId, ids)) return 'not_found';

    const [topics] = await db.query(
      'SELECT id FROM OutlinePlanning WHERE id = ? AND fk_module = (SELECT fk_module_id FROM Course WHERE id = ?) FOR UPDATE',
      [outlineId, courseId]
    );
    if (!topics.length) return 'not_found';

    const placements = await getPlacements(courseId, db);
    const existing = placements.filter(item => item.outlineId === outlineId);
    const source = existing.find(item => item.dayId === fromDayId);
    if (fromDayId === null ? existing.length > 0 : !source) return 'changed';
    if (source?.linkedCount && targetDayId === null) return 'linked';

    if (targetDayId !== null) {
      const expected = new Set(placements.filter(item => item.dayId === targetDayId).map(item => item.outlineId));
      if (targetDayId !== fromDayId && expected.has(outlineId)) return 'changed';
      expected.add(outlineId);
      if (expected.size !== orderedIds.length || !orderedIds.every(id => expected.delete(id))) return 'changed';
    }

    if (fromDayId !== null && targetDayId !== fromDayId) {
      await db.query(
        'DELETE FROM OutlinePlanningDay WHERE fk_outline = ? AND fk_day = ?',
        [outlineId, fromDayId]
      );
      if (source.linkedCount) {
        const [last] = await db.query(
          'SELECT position FROM DetailedPlanning WHERE fk_course_day = ? ORDER BY position DESC LIMIT 1 FOR UPDATE',
          [targetDayId]
        );
        const [details] = await db.query(
          'SELECT id FROM DetailedPlanning WHERE fk_course_day = ? AND fk_outline_planning = ? ORDER BY position, id FOR UPDATE',
          [fromDayId, outlineId]
        );
        let position = last[0]?.position ?? 0;
        for (const detail of details) {
          position += 1;
          await db.query('UPDATE DetailedPlanning SET fk_course_day = ?, position = ? WHERE id = ?', [
            targetDayId, position, detail.id
          ]);
        }
      }
    }

    if (targetDayId === null && fromDayId !== null) await writePosition(db, outlineId, fromDayId, 0);
    if (targetDayId !== null) {
      await db.query(`DELETE p FROM OutlinePlanningDay p INNER JOIN Course_day day ON day.id = p.fk_day
        WHERE day.fk_course_id = ? AND p.fk_outline = ? AND p.position = 0`, [courseId, outlineId]);
      for (const [index, id] of orderedIds.entries()) {
        await writePosition(db, id, targetDayId, index + 1);
      }
    }
    return 'saved';
  });
}

async function updateOutline(id, title, desc) {
  await pool.query('UPDATE OutlinePlanning SET title = ?, `desc` = ? WHERE id = ?', [title, desc, id]);
  return getOutlineById(id);
}

async function deleteOutline(id) {
  return transaction(async db => {
    // Do not destroy detailed planning when deleting a shared module topic.
    const [topics] = await db.query('SELECT id FROM OutlinePlanning WHERE id = ? FOR UPDATE', [id]);
    if (!topics.length) return 'not_found';
    const [linked] = await db.query('SELECT id FROM DetailedPlanning WHERE fk_outline_planning = ? LIMIT 1', [id]);
    if (linked.length) return 'linked';
    await db.query('DELETE FROM OutlinePlanningDay WHERE fk_outline = ?', [id]);
    await db.query('DELETE FROM OutlinePlanning WHERE id = ?', [id]);
    return 'deleted';
  });
}

async function moveOutline() {
  // A shared module topic cannot be transferred by changing a class ID.
  return null;
}

module.exports = {
  getAllOutlines,
  saveModuleLayout,
  getPlacements,
  placeOutline,
  getOutlineById,
  createOutline,
  updateOutline,
  deleteOutline,
  moveOutline,
};

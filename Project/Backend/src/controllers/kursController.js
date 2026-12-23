const kursModel = require('../models/kursModel');
const sendError = require('../utils/apiError');
const { validId } = require('../middlewares/validateIds');
const pool = require('../config/database');
const validCourse = (title, desc) => typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 100 &&
  (desc == null || (typeof desc === 'string' && desc.length <= 255));
function dateValue(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === value && ms > 0 && ms / 1000 <= 2147483647 ? ms / 1000 : null;
}
function dayFields(body, current = {}) {
  const date = body.date === undefined
    ? (Object.hasOwn(current, 'date') ? current.date : Math.floor(Date.now()/1000))
    : (body.date === null ? null : dateValue(body.date));
  const startTime = body.startTime ?? body.start_time ?? current.startTime ?? '08:15:00';
  const endTime = body.endTime ?? body.end_time ?? current.endTime ?? '16:45:00';
  const time = v => typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v);
  const seconds = v => v.split(':').reduce((n, s, i) => n + Number(s) * [3600,60,1][i], 0);
  if ((body.date !== undefined && body.date !== null && date === null) || !time(startTime) || !time(endTime) || seconds(endTime) <= seconds(startTime)) return null;
  return {date, startTime, endTime};
}

async function getCourses(req, res) {
  try {
    const courses = await kursModel.getAllCourses();
    res.json(courses);
  } catch {
    sendError(res, 500, 'COURSES_LOAD_FAILED', 'Die Kurse konnten nicht geladen werden. Bitte versuchen Sie es später erneut.');
  }
}

async function getCourse(req, res) {
  try {
    const course = await kursModel.getCourseById(req.params.id);
    if (!course) {
      return sendError(res, 404, 'COURSE_NOT_FOUND', 'Der Kurs wurde nicht gefunden.');
    }
    res.json(course);
  } catch {
    sendError(res, 500, 'COURSE_LOAD_FAILED', 'Der Kurs konnte nicht geladen werden. ');
  }
}

async function createCourse(req, res) {
  const { title, desc, fk_module_id, moduleId } = req.body || {};
  const modId = fk_module_id || moduleId;

  if (!title || !modId) {
    return sendError(res, 400, 'REQUIRED_FIELDS_MISSING', 'Titel und Modul sind erforderlich.');
  }

  try {
    if (!validCourse(title, desc) || !validId(modId)) return sendError(res, 400, 'INVALID_COURSE', 'Ungültige Kursangaben.');
    const [modules] = await pool.query('SELECT id FROM Module WHERE id = ?', [modId]);
    if (!modules.length) return sendError(res, 404, 'MODULE_NOT_FOUND', 'Modul nicht gefunden.');
    const id = await kursModel.createCourse(title.trim(), desc || null, modId);
    res.status(201).json({ id, title, desc: desc || null, fk_module_id: modId });
  } catch {
    sendError(res, 500, 'COURSE_CREATE_FAILED', 'Der Kurs konnte nicht erstellt werden.');
  }
}

async function updateCourse(req, res) {
  const { title, desc } = req.body || {};
  if (!validCourse(title, desc)) return sendError(res, 400, 'INVALID_COURSE', 'Ungültige Kursangaben.');
  try {
    const current = await kursModel.getCourseById(req.params.id);
    if (!current) return sendError(res, 404, 'COURSE_NOT_FOUND', 'Kurs nicht gefunden.');
    const updated = await kursModel.updateCourse(req.params.id, title.trim(), desc === undefined ? current.desc : desc);
    if (!updated) {
      return sendError(res, 404, 'COURSE_NOT_FOUND', 'Der Kurs wurde nicht gefunden.');
    }
    res.json(updated);
  } catch {
    sendError(res, 500, 'COURSE_UPDATE_FAILED', 'Der Kurs konnte nicht aktualisiert werden.');
  }
}

async function deleteCourse(req, res) {
  try {
    await kursModel.deleteCourse(req.params.id);
    res.status(204).send();
  } catch {
    sendError(res, 500, 'COURSE_DELETE_FAILED', 'Der Kurs konnte nicht gelöcht werden. Bite versuchen Sie es später erneut.');
  }
}

// Kurstage (Course_day)
async function getCourseDays(req, res) {
  const courseId = req.params.courseId || req.params.id;
  try {
    const days = await kursModel.getDaysByCourseId(courseId);
    res.json(days);
  } catch {
    sendError(res, 500, 'COURSE_DAYS_LOAD_FAILED', 'Fehler beim Laden der Kurstage');
  }
}

async function getCourseDay(req, res) {
  const dayId = req.params.dayId || req.params.id;
  try {
    const day = await kursModel.getDayById(dayId);
    if (!day) {
      return sendError(res, 404, 'COURSE_DAY_NOT_FOUND', 'Kurstag nicht gefunden');
    }
    res.json(day);
  } catch {
    sendError(res, 500, 'COURSE_DAY_LOAD_FAILED', 'Fehler beim Laden des Kurstags');
  }
}

async function addCourseDay(req, res) {
  const courseId = req.params.courseId || req.params.id;
  const fields = dayFields(req.body || {});
  if (!fields) return sendError(res, 400, 'INVALID_DAY', 'Ungültiges Datum oder Zeitintervall.');

  try {
    const course = await kursModel.getCourseById(courseId);
    if (!course) {
      return sendError(res, 404, 'COURSE_NOT_FOUND', 'Kurs nicht gefunden');
    }

    const day = await kursModel.createDay(
      courseId,
      fields.date,
      fields.startTime,
      fields.endTime
    );
    res.status(201).json(day);
  } catch {
    sendError(res, 500, 'COURSE_DAY_CREATE_FAILED', 'Fehler beim Anlegen des Kurstags');
  }
}

async function updateCourseDay(req, res) {
  const dayId = req.params.dayId || req.params.id;
  try {
    const current = await kursModel.getDayById(dayId);
    if (!current || (req.params.courseId && Number(req.params.courseId) !== current.courseId)) return sendError(res, 404, 'COURSE_DAY_NOT_FOUND', 'Kurstag nicht gefunden');
    const fields = dayFields(req.body || {}, current);
    if (!fields) return sendError(res, 400, 'INVALID_DAY', 'Ungültiges Datum oder Zeitintervall.');
    const updated = await kursModel.updateDay(dayId, fields);
    if (!updated) {
      return sendError(res, 404, 'COURSE_DAY_NOT_FOUND', 'Kurstag nicht gefunden');
    }
    res.json(updated);
  } catch {
    sendError(res, 500, 'COURSE_DAY_UPDATE_FAILED', 'Fehler beim Aktualisieren des Kurstags');
  }
}

async function deleteCourseDay(req, res) {
  const dayId = req.params.dayId || req.params.id;
  try {
    const current = await kursModel.getDayById(dayId);
    if (current && req.params.courseId && Number(req.params.courseId) !== current.courseId) return sendError(res, 404, 'COURSE_DAY_NOT_FOUND', 'Kurstag nicht gefunden');
    await kursModel.deleteDay(dayId);
    res.status(204).send();
  } catch {
    sendError(res, 500, 'COURSE_DAY_DELETE_FAILED', 'Fehler beim Löschen des Kurstags');
  }
}

module.exports = {
  getCourses,
  getCourse,
  createCourse,
  updateCourse,
  deleteCourse,
  getCourseDays,
  getCourseDay,
  addCourseDay,
  updateCourseDay,
  deleteCourseDay,
};

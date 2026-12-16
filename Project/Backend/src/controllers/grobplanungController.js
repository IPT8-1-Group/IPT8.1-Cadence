const grobplanungModel = require('../models/grobplanungModel');
const sendError = require('../utils/apiError');

async function getOutlines(req, res) {
  for (const key of ['courseId', 'moduleId']) {
    if (req.query[key] !== undefined && !/^[1-9]\d*$/.test(String(req.query[key])))
      return sendError(res, 400, 'INVALID_FILTER', 'Ungültige Kurs- oder Modul-ID.');
  }
  if (req.query.courseId && req.query.moduleId) return sendError(res, 400, 'INVALID_FILTER', 'Nur einen Filter verwenden.');
  try {
    const outlines = await grobplanungModel.getAllOutlines(req.query.courseId, req.query.moduleId);
    res.json(outlines);
  } catch {
    sendError(res, 500, 'OUTLINES_LOAD_FAILED', 'Die Grobplanung konnte nicht geladen werden. Bitte versuchen Sie es später erneut.');
  }
}

async function getPlacements(req, res) {
  const courseId = Number(req.params.courseId);
  if (!Number.isSafeInteger(courseId) || courseId <= 0) {
    return sendError(res, 400, 'INVALID_COURSE_ID', 'Die Kurs-ID ist ungültig.');
  }
  try {
    res.json(await grobplanungModel.getPlacements(courseId));
  } catch {
    sendError(res, 500, 'PLACEMENTS_LOAD_FAILED', 'Die Themenzuordnung konnte nicht geladen werden.');
  }
}

async function placeOutline(req, res) {
  const courseId = Number(req.params.courseId);
  const { outlineId, fromDayId, targetDayId, orderedIds = [] } = req.body ?? {};
  const validId = id => Number.isSafeInteger(id) && id > 0;
  if (!validId(courseId) || !validId(outlineId) ||
      (fromDayId !== null && !validId(fromDayId)) ||
      (targetDayId !== null && !validId(targetDayId)) ||
      !Array.isArray(orderedIds) || !orderedIds.every(validId) ||
      new Set(orderedIds).size !== orderedIds.length) {
    return sendError(res, 400, 'INVALID_PLACEMENT', 'Prüfe Thema, Kurstage und Reihenfolge.');
  }
  try {
    const result = await grobplanungModel.placeOutline(courseId, {
      outlineId, fromDayId, targetDayId, orderedIds,
    });
    if (result === 'not_found') {
      return sendError(res, 404, 'PLACEMENT_NOT_FOUND', 'Kurs, Thema oder Kurstag wurde nicht gefunden.');
    }
    if (result === 'changed') {
      return sendError(res, 409, 'PLACEMENT_CHANGED', 'Die Zuordnung wurde verändert. Bitte lade die Planung neu.');
    }
    if (result === 'linked') {
      return sendError(res, 409, 'PLACEMENT_LINKED', 'Das Thema ist mit einer Feinplanung verknüpft und kann nicht vom Kurstag entfernt werden.');
    }
    if (result !== 'saved') throw new Error('Unexpected placement result');
    res.json({ status: 'saved' });
  } catch {
    sendError(res, 500, 'PLACEMENT_SAVE_FAILED', 'Die Themenzuordnung konnte nicht gespeichert werden.');
  }
}

async function getOutline(req, res) {
  try {
    const item = await grobplanungModel.getOutlineById(req.params.id);
    if (!item) {
      return sendError(res, 404, 'OUTLINE_NOT_FOUND', 'Der Grobplanungseintrag wurde nicht gefunden.');
    }
    res.json(item);
  } catch {
    sendError(res, 500, 'OUTLINE_LOAD_FAILED', 'Der Grobplanungseintrag konnte nicht geladen werden. Bitte versuchen Sie es später erneut.');
  }
}

async function createOutline(req, res) {
  const { title, desc, fk_course, courseId, fk_module, moduleId, dayId = null } = req.body ?? {};
  const cId = Number(fk_course ?? courseId) || null;
  const mId = Number(fk_module ?? moduleId) || null;
  const validId = id => Number.isSafeInteger(id) && id > 0;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      (desc != null && (typeof desc !== 'string' || desc.length > 255)) ||
      (!validId(cId) && !validId(mId)) || (cId !== null && !validId(cId)) ||
      (mId !== null && !validId(mId)) || (dayId !== null && !validId(dayId))) {
    return sendError(res, 400, 'INVALID_OUTLINE', 'Titel und gültiges Modul sind erforderlich.');
  }
  try {
    const id = await grobplanungModel.createOutline(title.trim(), desc || null, cId, dayId, mId);
    if (!id) return sendError(res, 404, 'MODULE_OR_DAY_NOT_FOUND', 'Modul, Kurs oder Kurstag nicht gefunden.');
    res.status(201).json(await grobplanungModel.getOutlineById(id));
  } catch {
    sendError(res, 500, 'OUTLINE_CREATE_FAILED', 'Das Thema konnte nicht erstellt werden.');
  }
}

async function saveModuleLayout(req, res) {
  const moduleId = Number(req.params.moduleId);
  const positions = req.body?.positions;
  if (!Number.isSafeInteger(moduleId) || moduleId < 1 || !Array.isArray(positions) ||
      !positions.every(item => item && Number.isSafeInteger(item.outlineId) && item.outlineId > 0 &&
        (item.dayIndex === null || (Number.isInteger(item.dayIndex) && item.dayIndex >= 0 && item.dayIndex < 365)) &&
        Number.isInteger(item.position) && item.position >= 0) ||
      new Set(positions.map(item => item.outlineId)).size !== positions.length) {
    return sendError(res, 400, 'INVALID_LAYOUT', 'Ungültige Themenanordnung.');
  }
  try {
    const result = await grobplanungModel.saveModuleLayout(moduleId, positions);
    if (result === 'not_found') return sendError(res, 404, 'MODULE_NOT_FOUND', 'Modul nicht gefunden.');
    if (result === 'changed') return sendError(res, 409, 'LAYOUT_CHANGED', 'Die Themenliste wurde verändert. Bitte neu laden.');
    res.json({ status: 'saved' });
  } catch {
    sendError(res, 500, 'LAYOUT_SAVE_FAILED', 'Die Themenanordnung konnte nicht gespeichert werden.');
  }
}

async function updateOutline(req, res) {
  const { title, desc } = req.body ?? {};
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      (desc != null && (typeof desc !== 'string' || desc.length > 255))) {
    return sendError(res, 400, 'INVALID_OUTLINE', 'Prüfe Titel und Beschreibung.');
  }
  try {
    const updated = await grobplanungModel.updateOutline(req.params.id, title.trim(), desc ?? null);
    if (!updated) {
      return sendError(res, 404, 'OUTLINE_NOT_FOUND', 'Der Grobplanungseintrag wurde nicht gefunden.');
    }
    res.json(updated);
  } catch {
    sendError(res, 500, 'OUTLINE_UPDATE_FAILED', 'Der Grobplanungseintrag konnte nicht aktuallisiert werden. Bitte versuchen Sie es später erneut.');
  }
}

async function deleteOutline(req, res) {
  try {
    const result = await grobplanungModel.deleteOutline(req.params.id);
    if (result === 'linked') return sendError(res, 409, 'OUTLINE_LINKED', 'Das Thema wird in einer Feinplanung verwendet und kann nicht gelöscht werden.');
    if (result === 'not_found') return sendError(res, 404, 'OUTLINE_NOT_FOUND', 'Thema nicht gefunden.');
    res.status(204).send();
  } catch {
    sendError(res, 500, 'OUTLINE_DELETE_FAILED', 'Der Grobplanungseintrag konnte nicht gelöscht werden. Bitte versuchen Sie es später erneut.');
  }
}

async function moveOutline(req, res) {
  return sendError(res, 409, 'MODULE_TOPIC_SHARED', 'Themen gehören zum Modul und können nicht in eine andere Klasse verschoben werden.');
}

module.exports = {
  getOutlines,
  saveModuleLayout,
  getPlacements,
  placeOutline,
  getOutline,
  createOutline,
  updateOutline,
  deleteOutline,
  moveOutline,
};

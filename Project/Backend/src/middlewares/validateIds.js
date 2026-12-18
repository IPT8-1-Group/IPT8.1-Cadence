const sendError = require('../utils/apiError');
function validId(value) {
  return (typeof value === 'number' || typeof value === 'string') &&
    /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
}
function validateId(req, res, next, value) {
  if (!validId(value)) return sendError(res, 400, 'INVALID_ID', 'Ungültige ID.');
  next();
}
module.exports = { validId, validateId };

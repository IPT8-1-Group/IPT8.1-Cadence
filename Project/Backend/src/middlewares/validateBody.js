const sendError = require('../utils/apiError');
module.exports = function validateBody(req, res, next) {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return next();
  if (/^\/access-requests\/[^/]+\/(approve|reject)\/?$/.test(req.path)) return next();
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return sendError(res, 400, 'INVALID_BODY', 'Die Anfrage muss ein JSON-Objekt enthalten.');
  }
  next();
};

const authModel = require('../models/authModel');
const sendError = require('../utils/apiError');

async function getUsers(req, res) {
  try {
    const users = await authModel.getAllUsers();
    res.json(users);
  } catch {
    sendError(res, 500, 'USERS_LOAD_FAILED', 'Die Benutzer konnten nicht geladen werden.');
  }
}

async function getUserById(req, res) {
  const { id } = req.params;
  const user = await authModel.findUserById(id);

  if (!user) {
    return sendError(res, 404, 'USER_NOT_FOUND', 'Das Benutzerkonto wurde nicht gefunden.');
  }

  res.json(user);
}

async function updateUser(req, res) {
  const { id } = req.params;
  const { role, active, firstName, lastName, institution } = req.body;
  const jobTitle = req.body.jobTitle !== undefined ? req.body.jobTitle : (req.body.job_title !== undefined ? req.body.job_title : (req.body.funktion !== undefined ? req.body.funktion : req.body.function));

  const user = await authModel.findUserById(id);
  if (!user) {
    return sendError(res, 404, 'USER_NOT_FOUND', 'Das Benutzerkonto wurde nicht gefunden.');
  }

  if (Number(id) === req.user.id && active !== undefined && Boolean(active) !== Boolean(user.active)) {
    return sendError(res, 400, 'SELF_DEACTIVATION_FORBIDDEN', 'Der eigene Aktivstatus kann nicht geändert werden.');
  }

  if ((active !== undefined && typeof active !== 'boolean') ||
      (role !== undefined && !['admin', 'user', 'teacher', 'student'].includes(role))) return sendError(res, 400, 'INVALID_USER', 'Ungültige Rolle oder Aktivstatus.');
  for (const [value, limit] of [[firstName,100], [lastName,100], [institution,150], [jobTitle,100]]) {
    if (value !== undefined && (typeof value !== 'string' || value.length > limit)) return sendError(res, 400, 'INVALID_PROFILE', 'Ungültige Profilangaben.');
  }
  // Wenn ein Konto deaktiviert wird, muessen aktive Sitzungen sofort beendet werden
  const updated = await authModel.transaction(async () => {
    if (active === false) await authModel.deleteTokensForUser(id);
    return authModel.updateUser(id, { role, active, firstName, lastName, institution, jobTitle });
  });

  res.json(updated);
}

module.exports = {
  getUsers,
  getUserById,
  updateUser,
};


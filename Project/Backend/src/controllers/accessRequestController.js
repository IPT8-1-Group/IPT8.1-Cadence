const authModel = require('../models/authModel');
const authService = require('../services/authService');
const { isValidEmail } = require('../utils/validators');
const sendError = require('../utils/apiError');
const mailService = require('../services/mailService');
const crypto = require('node:crypto');
const lockName = (email) => 'cadence-request-' + crypto.createHash('sha256').update(String(process.env.DB_NAME) + ':' + email.toLowerCase()).digest('hex').slice(0, 40);


async function trySendApprovalMail(request, resetToken) {
  try {
    await mailService.sendAccessApprovedMail({
      email: request.email,
      firstName: request.first_name,
      lastName: request.last_name,
      token: resetToken,
    });
    return { emailSent: true };
  } catch (err) {
    console.error(`Freigabe-Mail an ${request.email} fehlgeschlagen:`, err.message);
    return { emailSent: false, emailError: 'Die E-Mail konnte nicht versendet werden.Bitte den Link manuell weitergeben.' };
  }
}

async function submitRequest(req, res) {
  const body = req.body || {};
  const { firstName, lastName, institution, additionalInformation } = body;
  const email = typeof body.email === 'string' ? body.email.trim() : body.email;
  const jobTitleValue = body.jobTitle || body.job_title || body.funktion || body.function || '';
  const jobTitle = typeof jobTitleValue === 'string' ? jobTitleValue.trim() : '';

  if ([firstName, lastName, email, institution, jobTitle].some((value) => typeof value !== 'string' || !value.trim())) {
    return sendError(res, 400, 'REQUIRED_FIELDS_MISSING', 'Bitte fülen Sie Vorname, Nachname, E-Mail, institution und Funktion/Berufsbezeichnung aus.');
  }

  if (!isValidEmail(email)) {
    return sendError(res, 400, 'INVALID_EMAIL', 'Bitte geben Sie eine gültige E-Mail-Adresse ein.');
  }

  if (firstName.length > 100 || lastName.length > 100 || institution.length > 150 || jobTitle.length > 100 ||
      (typeof additionalInformation === 'string' && Buffer.byteLength(additionalInformation) > 65535)) {
    return sendError(res, 400, 'INVALID_FIELDS', 'Die Angaben überschreiten die erlaubten Feldlängen.');
  }
  try {
    const outcome = await authModel.serialized(lockName(email), async () => {
      if (await authModel.findUserByEmail(email)) return { status: 409, code: 'EMAIL_ALREADY_REGISTERED' };
      if (await authModel.findPendingAccessRequestByEmail(email)) return { status: 409, code: 'REQUEST_ALREADY_PENDING' };
      const id = await authModel.createAccessRequest({
        firstName: firstName.trim(), lastName: lastName.trim(), email,
        institution: institution.trim(), jobTitle,
        additionalInfo: typeof additionalInformation === 'string' ? additionalInformation.trim() : '',
      });
      return { id };
    });
    if (outcome.code) return sendError(res, outcome.status, outcome.code, 'Für diese E-Mail-Adresse besteht bereits ein Konto oder eine offene Anfrage.');
    res.status(201).json({ message: 'Zugangsanfrage erfolgreich eingereicht', id: outcome.id });
  } catch {
    sendError(res, 500, 'ACCESS_REQUEST_CREATE_FAILED', 'Die Zugangsanfrage konnte nicht gespeichert werden.');
  }
}

async function listRequests(req, res) {
  try {
    const requests = await authModel.getAllAccessRequests();
    res.json(requests);
  } catch {
    sendError(res, 500, 'ACCESS_REQUESTS_LOAD_FAILED', 'Die Zugangsanfragen konnten nicht geladen werden. Bitte versuchen Sie es später erneut.');
  }
}

async function approveRequest(req, res) {
  const request = await authModel.getAccessRequestById(req.params.id);
  if (!request) return sendError(res, 404, 'ACCESS_REQUEST_NOT_FOUND', 'Die Zugangsanfrage wurde nicht gefunden.');
  const outcome = await authModel.serialized(lockName(request.email), async () => {
    const current = await authModel.getAccessRequestById(req.params.id);
    if (!current || current.status !== 'pending') return { status: 409, code: 'ACCESS_REQUEST_ALREADY_PROCESSED' };
    const user = await authModel.findUserByEmail(current.email);
    let userId;
    if (user) {
      const expired = user.reset_token && user.reset_token_expires && new Date(user.reset_token_expires) < new Date();
      if (!expired) {
        await authModel.updateAccessRequestStatus(current.id, 'approved');
        return { status: 409, code: 'EMAIL_ALREADY_REGISTERED' };
      }
      userId = user.id;
    } else {
      userId = await authService.registerUser({
        email: current.email, password: crypto.randomBytes(32).toString('hex'), role: 'user',
        firstName: current.first_name, lastName: current.last_name, institution: current.institution,
        jobTitle: current.job_title || '',
      });
    }
    const resetToken = await authService.createPasswordResetToken(userId);
    await authModel.updateAccessRequestStatus(current.id, 'approved');
    return { request: current, resetToken };
  });
  if (outcome.code) return sendError(res, outcome.status, outcome.code, 'Die Anfrage wurde bereits bearbeitet oder ein Konto existiert bereits.');
  const mailResult = await trySendApprovalMail(outcome.request, outcome.resetToken);
  res.json({
    message: 'Zugangsanfrage genehmigt und Passwort-Link erstellt', ...mailResult,
    setPasswordToken: outcome.resetToken, setPasswordLink: mailService.buildSetPasswordLink(outcome.resetToken),
  });
}

async function rejectRequest(req, res) {
  const { id } = req.params;
  const request = await authModel.getAccessRequestById(id);

  if (!request) {
    return sendError(res, 404, 'ACCESS_REQUEST_NOT_FOUND', 'Die Zugangsanfrage wurde nicht gefunden.');
  }

  const changed = await authModel.serialized(lockName(request.email), async () => {
    const current = await authModel.getAccessRequestById(id);
    if (!current || current.status !== 'pending') return false;
    await authModel.updateAccessRequestStatus(id, 'rejected');
    return true;
  });
  if (!changed) return sendError(res, 409, 'ACCESS_REQUEST_ALREADY_PROCESSED', 'Die Zugangsanfrage wurde bereits bearbeitet.');
  res.json({ message: 'Zugangsanfrage abgelehnt' });
}

module.exports = {
  submitRequest,
  listRequests,
  approveRequest,
  rejectRequest,
};

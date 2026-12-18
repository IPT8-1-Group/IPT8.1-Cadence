const express = require('express');
const router = express.Router();
const { validateId } = require('../middlewares/validateIds');
for (const name of ['id', 'courseId', 'dayId', 'moduleId']) router.param(name, validateId);
const adminController = require('../controllers/adminController');
const { registerAdmin } = require('../controllers/authController');
const accessRequestController = require('../controllers/accessRequestController');
const { requireAuth, requireAdmin } = require('../middlewares/authMiddleware');

// Alle Admin-Routen erfordern Anmeldung und Admin-Rolle
router.use(requireAuth, requireAdmin);
router.use(require('../middlewares/validateBody'));

// Benutzerverwaltung
router.get('/users', adminController.getUsers);
router.post('/users', registerAdmin);
router.get('/users/:id', adminController.getUserById);
router.patch('/users/:id', adminController.updateUser);

// Zugangsanfragen verwalten
router.get('/access-requests', accessRequestController.listRequests);
router.post('/access-requests/:id/approve', accessRequestController.approveRequest);
router.post('/access-requests/:id/reject', accessRequestController.rejectRequest);

module.exports = router;


const express = require('express');
const router = express.Router();
router.use(require('../middlewares/validateBody'));
const { validateId } = require('../middlewares/validateIds');
router.param('id', validateId);
const grobplanungController = require('../controllers/grobplanungController');

router.get('/', grobplanungController.getOutlines);
router.get('/course/:courseId/placements', grobplanungController.getPlacements);
router.put('/course/:courseId/placements', grobplanungController.placeOutline);
router.put('/module/:moduleId/layout', grobplanungController.saveModuleLayout);
router.get('/:id', grobplanungController.getOutline);
router.post('/', grobplanungController.createOutline);
router.put('/:id', grobplanungController.updateOutline);
router.delete('/:id', grobplanungController.deleteOutline);
router.post('/:id/move', grobplanungController.moveOutline);

module.exports = router;

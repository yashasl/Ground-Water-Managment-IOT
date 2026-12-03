const express = require('express');
const penaltyController = require('../controllers/penaltyController');
const authenticate = require('../middleware/authMiddleware');
const requireAdmin = require('../middleware/adminMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { generatePenaltyValidation } = require('../validators/penaltyValidator');

const router = express.Router();

router.use(authenticate);

router.get('/', penaltyController.listPenalties);
router.get('/:id', penaltyController.getPenalty);
router.post('/generate', requireAdmin, generatePenaltyValidation, validateRequest, penaltyController.generatePenalty);
router.put('/:id/pay', requireAdmin, penaltyController.markPenaltyPaid);
router.put('/:id/waive', requireAdmin, penaltyController.markPenaltyWaived);

module.exports = router;

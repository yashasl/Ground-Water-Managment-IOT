const express = require('express');
const waterController = require('../controllers/waterController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { ingestReadingValidation, historyValidation } = require('../validators/waterValidator');

const router = express.Router();

router.use(authenticate);

router.get('/summary', waterController.getSummary);
router.get('/entitlement', waterController.getEntitlement);
router.get('/history', historyValidation, validateRequest, waterController.getHistory);
router.get('/readings', historyValidation, validateRequest, waterController.listReadings);
router.post('/readings', ingestReadingValidation, validateRequest, waterController.ingestReading);

module.exports = router;

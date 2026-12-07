const express = require('express');
const waterPurchaseController = require('../controllers/waterPurchaseController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  createWaterOrderValidation,
  verifyWaterPurchaseValidation,
} = require('../validators/waterPurchaseValidator');

const router = express.Router();

router.use(authenticate);

router.get('/options', waterPurchaseController.getOptions);
router.post('/orders', createWaterOrderValidation, validateRequest, waterPurchaseController.createOrder);
router.post('/verify', verifyWaterPurchaseValidation, validateRequest, waterPurchaseController.verifyPurchase);
router.get('/', waterPurchaseController.listPurchases);

module.exports = router;

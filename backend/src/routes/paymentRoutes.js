const express = require('express');
const paymentController = require('../controllers/paymentController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  createPaymentValidation,
  verifyPaymentValidation,
} = require('../validators/paymentValidator');

const router = express.Router();

router.use(authenticate);

router.get('/config', paymentController.getPaymentConfig);
router.post('/create-order', createPaymentValidation, validateRequest, paymentController.createOrder);
router.post('/verify', verifyPaymentValidation, validateRequest, paymentController.verifyPayment);
router.get('/outstanding', paymentController.getOutstandingPenalty);
router.get('/history', paymentController.listPaymentHistory);
router.get('/summary', paymentController.getPaymentSummary);
router.get('/', paymentController.listPayments);

// Backward-compatible alias. Amount is always recalculated from SQLite.
router.post('/', createPaymentValidation, validateRequest, paymentController.createPayment);
router.get('/:id', paymentController.getPayment);

module.exports = router;

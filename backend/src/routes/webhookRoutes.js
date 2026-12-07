const express = require('express');
const waterPurchaseController = require('../controllers/waterPurchaseController');

// Razorpay signs the exact request bytes, so this router is mounted before the
// global JSON parser and receives the body as a Buffer. It is not behind
// authentication: the HMAC signature (RAZORPAY_WEBHOOK_SECRET) is the check.
const router = express.Router();

router.post(
  '/payments/webhook',
  express.raw({ type: '*/*', limit: '1mb' }),
  waterPurchaseController.handleWebhook,
);

module.exports = router;

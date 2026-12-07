const { body } = require('express-validator');

const createWaterOrderValidation = [
  body('pack_id')
    .customSanitizer((value, { req }) => value || req.body.packId)
    .isString()
    .withMessage('Pack ID is required.')
    .bail()
    .trim()
    .matches(/^[A-Za-z0-9_-]{1,32}$/)
    .withMessage('Pack ID is invalid.'),
  // Any client-supplied price, amount, or litres value is ignored: the
  // backend reads them from WATER_PACKS.
];

const verifyWaterPurchaseValidation = [
  body('order_id')
    .custom((value, { req }) => Boolean(value || req.body.orderId))
    .withMessage('Order ID is required.'),
  body('payment_id')
    .custom((value, { req }) => Boolean(value || req.body.paymentId))
    .withMessage('Payment ID is required.'),
  body('signature').notEmpty().withMessage('Signature is required.'),
];

module.exports = {
  createWaterOrderValidation,
  verifyWaterPurchaseValidation,
};

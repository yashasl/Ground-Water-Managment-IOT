const { body } = require('express-validator');

const createWaterOrderValidation = [
  // Detailed litre rules (range, step, format) are enforced by
  // waterPurchaseService.parseLitres so there is one source of truth. Any
  // client-supplied amount or price is ignored.
  body('litres')
    .custom((value) => value !== undefined && value !== null && String(value).trim() !== '')
    .withMessage('Enter the number of litres to buy.'),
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

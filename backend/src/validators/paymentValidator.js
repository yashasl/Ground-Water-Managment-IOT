const { body } = require('express-validator');

const createPaymentValidation = [
  body('penalty_id')
    .customSanitizer((value, { req }) => value || req.body.penaltyId)
    .notEmpty()
    .withMessage('Penalty ID is required.')
    .isUUID()
    .withMessage('Penalty ID must be a valid UUID.'),
  // Amount is intentionally accepted but ignored. The backend always reads
  // the payable amount from the stored penalty.
  body('amount')
    .optional()
    .isNumeric()
    .withMessage('Amount must be a number when supplied.'),
  body('currency')
    .optional({ checkFalsy: true })
    .isLength({ min: 3, max: 3 })
    .isUppercase()
    .withMessage('Currency must be a 3-letter uppercase code.'),
];

const verifyPaymentValidation = [
  body('order_id')
    .custom((value, { req }) => Boolean(value || req.body.orderId))
    .withMessage('Order ID is required.'),
  body('payment_id')
    .custom((value, { req }) => Boolean(value || req.body.paymentId))
    .withMessage('Payment ID is required.'),
  body('signature')
    .notEmpty()
    .withMessage('Signature is required.'),
];

module.exports = {
  createPaymentValidation,
  verifyPaymentValidation,
};

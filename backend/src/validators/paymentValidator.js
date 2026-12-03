const { body } = require('express-validator');

const createPaymentValidation = [
  body('penalty_id')
    .notEmpty()
    .isUUID()
    .withMessage('Valid penalty ID is required.'),
  body('amount')
    .isNumeric()
    .withMessage('Amount must be a number.')
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be positive.'),
  body('currency')
    .optional({ checkFalsy: true })
    .isLength({ min: 3, max: 3 })
    .isUppercase()
    .withMessage('Currency must be a 3-letter uppercase code.'),
];

const verifyPaymentValidation = [
  body('order_id').notEmpty().withMessage('Order ID is required.'),
  body('payment_id').notEmpty().withMessage('Payment ID is required.'),
  body('signature').notEmpty().withMessage('Signature is required.'),
];

module.exports = {
  createPaymentValidation,
  verifyPaymentValidation,
};

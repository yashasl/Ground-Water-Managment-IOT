const { body } = require('express-validator');

const generatePenaltyValidation = [
  body('user_id')
    .notEmpty()
    .isUUID()
    .withMessage('Valid user ID is required.'),
  body('allowance_id')
    .optional({ checkFalsy: true })
    .isUUID()
    .withMessage('Valid allowance ID is required.'),
  body('billing_month')
    .isInt({ min: 1, max: 12 })
    .withMessage('Billing month must be between 1 and 12.'),
  body('billing_year')
    .isInt({ min: 2000, max: 2100 })
    .withMessage('Billing year must be between 2000 and 2100.'),
];

module.exports = {
  generatePenaltyValidation,
};

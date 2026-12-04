const { body } = require('express-validator');

const setAccountStatusValidation = [
  body('account_status')
    .isIn(['active', 'inactive', 'suspended'])
    .withMessage('Account status must be active, inactive, or suspended.'),
];

const setAllowanceAdminValidation = [
  body('monthly_allowance_litres')
    .isNumeric()
    .withMessage('Monthly allowance must be a number.')
    .isFloat({ gt: 0 })
    .withMessage('Monthly allowance must be greater than zero.'),
  body('penalty_rate_per_litre')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Penalty rate must be a number.')
    .isFloat({ min: 0 })
    .withMessage('Penalty rate must be non-negative.'),
  body('warning_threshold_percent')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Warning threshold must be a number.')
    .isFloat({ min: 0, max: 100 })
    .withMessage('Warning threshold must be between 0 and 100.'),
  body('effective_month')
    .isInt({ min: 1, max: 12 })
    .withMessage('Effective month must be between 1 and 12.'),
  body('effective_year')
    .isInt({ min: 2000, max: 2100 })
    .withMessage('Effective year must be between 2000 and 2100.'),
];

module.exports = {
  setAccountStatusValidation,
  setAllowanceAdminValidation,
};

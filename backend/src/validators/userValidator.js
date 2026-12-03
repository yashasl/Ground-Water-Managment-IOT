const { body } = require('express-validator');

const updateProfileValidation = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Full name must be between 2 and 120 characters.'),
  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[+]?[0-9 -]{7,20}$/)
    .withMessage('Phone number must contain 7 to 20 valid characters.'),
  body('address')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Address cannot exceed 500 characters.'),
];

module.exports = {
  updateProfileValidation,
};

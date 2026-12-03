const { body, query } = require('express-validator');

const ingestReadingValidation = [
  body('device_id')
    .notEmpty()
    .withMessage('Device ID is required.'),
  body('event_id')
    .optional({ checkFalsy: true })
    .trim()
    .notEmpty()
    .withMessage('Event ID must not be empty.'),
  body('sequence_number')
    .optional({ checkFalsy: true })
    .isInt({ min: 0 })
    .withMessage('Sequence number must be a non-negative integer.'),
  body('delta_litres')
    .isNumeric()
    .withMessage('Delta litres must be a number.')
    .isFloat({ min: 0 })
    .withMessage('Delta litres must be non-negative.'),
  body('cumulative_litres')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Cumulative litres must be a number.'),
  body('device_timestamp')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Device timestamp must be ISO 8601.'),
];

const historyValidation = [
  query('start_date').optional().isISO8601().withMessage('Start date must be ISO 8601.'),
  query('end_date').optional().isISO8601().withMessage('End date must be ISO 8601.'),
  query('limit').optional().isInt({ min: 1, max: 1000 }).withMessage('Limit must be between 1 and 1000.'),
  query('offset').optional().isInt({ min: 0 }).withMessage('Offset must be a non-negative integer.'),
];

module.exports = {
  ingestReadingValidation,
  historyValidation,
};

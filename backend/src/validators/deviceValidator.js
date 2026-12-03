const { body } = require('express-validator');

const createDeviceValidation = [
  body('device_name')
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Device name must be between 2 and 120 characters.'),
  body('device_identifier')
    .trim()
    .matches(/^[A-Za-z0-9_-]{3,64}$/)
    .withMessage('Device identifier must be 3 to 64 alphanumeric characters, underscores, or hyphens.'),
  body('mqtt_client_id')
    .optional({ checkFalsy: true })
    .trim()
    .notEmpty()
    .withMessage('MQTT client ID must not be empty.'),
];

const updateDeviceStatusValidation = [
  body('connection_status')
    .isIn(['online', 'offline', 'unknown'])
    .withMessage('Connection status must be online, offline, or unknown.'),
  body('last_seen')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Last seen must be ISO 8601.'),
];

const pumpCommandValidation = [
  body('reason')
    .trim()
    .isLength({ min: 1, max: 80 })
    .withMessage('Reason must be between 1 and 80 characters.'),
  body('expires_at')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Expires at must be ISO 8601.'),
];

module.exports = {
  createDeviceValidation,
  updateDeviceStatusValidation,
  pumpCommandValidation,
};

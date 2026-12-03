const { randomUUID } = require('crypto');

const generateReadingId = (prefix = 'reading') => `${prefix}_${randomUUID()}`;

module.exports = { generateReadingId };

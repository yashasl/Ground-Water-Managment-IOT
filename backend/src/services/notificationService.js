const logger = require('../utils/logger');

const sendPaymentConfirmation = async (userId, paymentId, payload = {}) => {
  logger.info('Demo payment confirmation notification.', {
    userId,
    paymentId,
    payload,
  });
  return { sent: true, channel: 'demo' };
};

const sendPenaltyNotice = async (userId, penaltyId, payload = {}) => {
  logger.info('Demo penalty notice notification.', {
    userId,
    penaltyId,
    payload,
  });
  return { sent: true, channel: 'demo' };
};

module.exports = {
  sendPaymentConfirmation,
  sendPenaltyNotice,
};

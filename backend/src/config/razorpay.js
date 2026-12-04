const Razorpay = require('razorpay');
const { config } = require('./env');

const isConfigured = Boolean(config.razorpay.keyId && config.razorpay.keySecret);

const client = isConfigured
  ? new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    })
  : null;

module.exports = {
  client,
  isConfigured,
  keyId: config.razorpay.keyId,
  keySecret: config.razorpay.keySecret,
  currency: config.razorpay.currency,
  testMode: isConfigured ? config.razorpay.keyId.startsWith('rzp_test_') : null,
};

const crypto = require('crypto');
const razorpayConfig = require('../config/razorpay');
const AppError = require('../utils/AppError');

const amountToPaise = (amount) => Math.round(Number(amount || 0) * 100);

const assertConfigured = () => {
  if (!razorpayConfig.client) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }
};

const createOrder = async ({ amount, currency = razorpayConfig.currency, receipt, notes = {} }) => {
  assertConfigured();

  return razorpayConfig.client.orders.create({
    amount: amountToPaise(amount),
    currency,
    receipt,
    notes,
  });
};

const fetchPayment = async (paymentId) => {
  assertConfigured();
  return razorpayConfig.client.payments.fetch(paymentId);
};

const safeEqual = (expected, received) => {
  if (typeof expected !== 'string' || typeof received !== 'string') {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(received, 'utf8');

  if (expectedBuffer.length !== receivedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
};

const verifySignature = ({ orderId, paymentId, signature, secret = razorpayConfig.keySecret }) => {
  if (!secret) {
    throw new AppError('Razorpay key secret is not configured.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  return safeEqual(expected, signature);
};

module.exports = {
  amountToPaise,
  createOrder,
  fetchPayment,
  verifySignature,
  client: razorpayConfig.client,
  isConfigured: razorpayConfig.isConfigured,
  keyId: razorpayConfig.keyId,
  currency: razorpayConfig.currency,
  testMode: razorpayConfig.testMode,
};

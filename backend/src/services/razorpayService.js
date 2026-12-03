const Razorpay = require('razorpay');
const crypto = require('crypto');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');

const client =
  config.razorpayKeyId && config.razorpayKeySecret
    ? new Razorpay({
        key_id: config.razorpayKeyId,
        key_secret: config.razorpayKeySecret,
      })
    : null;

const createOrder = async ({ amount, currency = 'INR', receipt, notes = {} }) => {
  if (!client) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  return client.orders.create({
    amount: Math.round(Number(amount) * 100),
    currency,
    receipt,
    notes,
  });
};

const verifySignature = ({ orderId, paymentId, signature, secret = config.razorpayKeySecret }) => {
  if (!secret) {
    throw new AppError('Razorpay webhook secret is not configured.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return expected === signature;
};

module.exports = {
  createOrder,
  verifySignature,
  client,
};

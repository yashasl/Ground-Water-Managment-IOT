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

// Water packs are priced in integer paise, so no rupee conversion is applied.
const createOrderPaise = async ({ amountPaise, currency = razorpayConfig.currency, receipt, notes = {} }) => {
  assertConfigured();
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new AppError('Order amount must be an integer of at least 100 paise.', 400, 'INVALID_ORDER_AMOUNT');
  }

  return razorpayConfig.client.orders.create({
    amount: amountPaise,
    currency,
    receipt,
    notes,
  });
};

const fetchPayment = async (paymentId) => {
  assertConfigured();
  return razorpayConfig.client.payments.fetch(paymentId);
};

// Accounts set to manual capture leave a successful Checkout payment in the
// 'authorized' state. Capture it here, but only when it is for exactly the
// amount the backend expects; anything else is returned unchanged and is
// then rejected by the caller's 'captured' check.
const captureIfAuthorized = async (payment, expectedPaise) => {
  if (!payment || payment.status !== 'authorized') {
    return payment;
  }
  if (Number(payment.amount) !== Number(expectedPaise)) {
    return payment;
  }

  assertConfigured();
  try {
    return await razorpayConfig.client.payments.capture(payment.id, Number(payment.amount), payment.currency);
  } catch (error) {
    throw new AppError('Razorpay could not capture the authorized payment.', 502, 'RAZORPAY_CAPTURE_FAILED', {
      message: error?.error?.description || error.message,
    });
  }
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
  createOrderPaise,
  fetchPayment,
  captureIfAuthorized,
  verifySignature,
  client: razorpayConfig.client,
  isConfigured: razorpayConfig.isConfigured,
  keyId: razorpayConfig.keyId,
  currency: razorpayConfig.currency,
  testMode: razorpayConfig.testMode,
};

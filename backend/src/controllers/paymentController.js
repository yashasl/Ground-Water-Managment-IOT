const paymentService = require('../services/paymentService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const razorpayService = require('../services/razorpayService');

const createOrder = asyncHandler(async (req, res) => {
  const result = await paymentService.createOrder({
    userId: req.user.id,
    penaltyId: req.body.penalty_id || req.body.penaltyId,
    currency: req.body.currency,
  });
  return sendSuccess(res, {
    status: 201,
    message: 'Razorpay order created.',
    data: result,
  });
});

const createPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.createPayment({
    userId: req.user.id,
    penaltyId: req.body.penalty_id || req.body.penaltyId,
    currency: req.body.currency,
  });
  return sendSuccess(res, { status: 201, message: 'Payment order created.', data: { payment } });
});

const verifyPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.verifyPayment({
    userId: req.user.id,
    orderId: req.body.order_id || req.body.orderId,
    paymentId: req.body.payment_id || req.body.paymentId,
    signature: req.body.signature,
  });
  return sendSuccess(res, {
    message: result.verified ? 'Payment verified.' : 'Payment verification failed.',
    data: result,
  });
});

const listPayments = asyncHandler(async (req, res) => {
  const payments = await paymentService.listPayments(req.user.id, {
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Payments.', data: { payments } });
});

const getPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.getPayment(req.params.id, {
    userId: req.user.id,
    isAdmin: req.user.role === 'admin',
  });
  return sendSuccess(res, { message: 'Payment.', data: { payment } });
});

const getOutstandingPenalty = asyncHandler(async (req, res) => {
  const penalty = await paymentService.getOutstandingPenalty(req.user.id);
  return sendSuccess(res, { message: 'Outstanding penalty.', data: { penalty } });
});

const listPaymentHistory = asyncHandler(async (req, res) => {
  const payments = await paymentService.listPaymentHistory(req.user.id, {
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Payment history.', data: { payments } });
});

const getPaymentSummary = asyncHandler(async (req, res) => {
  const summary = await paymentService.getPaymentSummary(req.user.id);
  return sendSuccess(res, { message: 'Payment summary.', data: { summary } });
});

const getPaymentConfig = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Payment configuration.',
    data: {
      configured: razorpayService.isConfigured,
      testMode: razorpayService.testMode,
      keyId: razorpayService.keyId || null,
      currency: razorpayService.currency,
    },
  });
});

module.exports = {
  createOrder,
  createPayment,
  verifyPayment,
  listPayments,
  getPayment,
  getOutstandingPenalty,
  listPaymentHistory,
  getPaymentSummary,
  getPaymentConfig,
};

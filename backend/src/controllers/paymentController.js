const paymentService = require('../services/paymentService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const createPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.createPayment(req.body);
  return sendSuccess(res, { status: 201, message: 'Payment order created.', data: { payment } });
});

const createDemoOrder = asyncHandler(async (req, res) => {
  const order = await paymentService.createDemoOrder(req.body);
  return sendSuccess(res, { status: 201, message: 'Demo payment order created.', data: { order } });
});

const verifyPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.verifyPayment(req.body);
  return sendSuccess(res, {
    message: result.verified ? 'Payment verified.' : 'Payment verification failed.',
    data: { payment: result.payment, verified: result.verified },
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
  const payment = await paymentService.getPayment(req.params.id);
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

module.exports = {
  createPayment,
  createDemoOrder,
  verifyPayment,
  listPayments,
  getPayment,
  getOutstandingPenalty,
  listPaymentHistory,
  getPaymentSummary,
};

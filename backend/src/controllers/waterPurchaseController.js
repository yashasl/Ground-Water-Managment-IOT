const waterPurchaseService = require('../services/waterPurchaseService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const getOptions = asyncHandler(async (req, res) => {
  const options = await waterPurchaseService.getOptions(req.user.id);
  return sendSuccess(res, { message: 'Additional-water purchase options.', data: options });
});

const createOrder = asyncHandler(async (req, res) => {
  const result = await waterPurchaseService.createOrder({
    userId: req.user.id,
    packId: req.body.pack_id || req.body.packId,
  });
  return sendSuccess(res, { status: 201, message: 'Razorpay order created.', data: result });
});

const verifyPurchase = asyncHandler(async (req, res) => {
  const result = await waterPurchaseService.verifyPurchase({
    userId: req.user.id,
    orderId: req.body.order_id || req.body.orderId,
    paymentId: req.body.payment_id || req.body.paymentId,
    signature: req.body.signature,
  });
  return sendSuccess(res, {
    message: result.credited ? 'Payment verified and water credited.' : 'Payment already verified.',
    data: result,
  });
});

const listPurchases = asyncHandler(async (req, res) => {
  const purchases = await waterPurchaseService.listPurchases(req.user.id, {
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Water purchases.', data: { purchases } });
});

// Mounted with express.raw(): req.body is the exact signed Buffer.
const handleWebhook = asyncHandler(async (req, res) => {
  const result = await waterPurchaseService.handleWebhook({
    rawBody: req.body,
    signature: req.get('x-razorpay-signature'),
    eventIdHeader: req.get('x-razorpay-event-id'),
  });
  return sendSuccess(res, { message: 'Webhook received.', data: result });
});

module.exports = {
  getOptions,
  createOrder,
  verifyPurchase,
  listPurchases,
  handleWebhook,
};

const paymentService = require('../services/paymentService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

const handleRazorpayWebhook = asyncHandler(async (req, res) => {
  const payload = req.body.payload?.payment?.entity || req.body;
  const orderId = payload.order_id || req.body.order_id;
  const paymentId = payload.payment_id || req.body.payment_id;
  const signature = req.body.razorpay_signature || req.headers['x-razorpay-signature'];

  if (!orderId) {
    throw new AppError('Invalid webhook payload.', 400, 'INVALID_WEBHOOK');
  }

  const result = await paymentService.verifyPayment({
    orderId,
    paymentId,
    signature,
  });

  return sendSuccess(res, {
    message: 'Webhook processed.',
    data: { verified: result.verified },
  });
});

module.exports = {
  handleRazorpayWebhook,
};

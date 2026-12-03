const crypto = require('crypto');
const { verifyRazorpaySignature } = require('../../src/utils/verifyRazorpaySignature');

test('verifies a valid Razorpay signature', () => {
  const orderId = 'order_123';
  const paymentId = 'pay_123';
  const secret = 'test_secret';
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  expect(verifyRazorpaySignature({ orderId, paymentId, signature, secret })).toBe(true);
});

test('rejects an invalid Razorpay signature', () => {
  expect(
    verifyRazorpaySignature({
      orderId: 'order_123',
      paymentId: 'pay_123',
      signature: 'invalid_signature',
      secret: 'test_secret',
    }),
  ).toBe(false);
});

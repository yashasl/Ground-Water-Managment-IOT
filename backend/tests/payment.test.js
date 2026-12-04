const crypto = require('crypto');

process.env.RAZORPAY_KEY_ID = 'rzp_test_signature_suite';
process.env.RAZORPAY_KEY_SECRET = 'test_key_secret';

const razorpayService = require('../src/services/razorpayService');

const signPayment = (orderId, paymentId, secret = 'test_key_secret') =>
  crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

test('uses Razorpay test mode and exposes only the public key ID', () => {
  expect(razorpayService.isConfigured).toBe(true);
  expect(razorpayService.testMode).toBe(true);
  expect(razorpayService.keyId).toBe('rzp_test_signature_suite');
  expect(razorpayService).not.toHaveProperty('keySecret');
});

test('verifies a valid checkout signature', () => {
  const orderId = 'order_test_1';
  const paymentId = 'pay_test_1';

  expect(
    razorpayService.verifySignature({
      orderId,
      paymentId,
      signature: signPayment(orderId, paymentId),
    }),
  ).toBe(true);
});

test('rejects a tampered checkout signature', () => {
  expect(
    razorpayService.verifySignature({
      orderId: 'order_test_1',
      paymentId: 'pay_test_1',
      signature: signPayment('order_test_1', 'pay_other'),
    }),
  ).toBe(false);
});

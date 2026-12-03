const { body } = require('express-validator');
const { validationResult } = require('express-validator');
const { createPaymentValidation, verifyPaymentValidation } = require('../../src/validators/paymentValidator');

const runValidation = async (validations, data) => {
  const req = { body: data };
  await Promise.all(validations.map((validation) => validation.run(req)));
  return validationResult(req);
};

test('validates a valid payment creation payload', async () => {
  const result = await runValidation(createPaymentValidation, {
    penalty_id: '11111111-1111-4111-8111-111111111111',
    amount: 70,
    currency: 'INR',
  });
  expect(result.isEmpty()).toBe(true);
});

test('rejects invalid payment creation payload', async () => {
  const result = await runValidation(createPaymentValidation, {
    penalty_id: 'not-a-uuid',
    amount: -5,
    currency: 'inr',
  });
  expect(result.isEmpty()).toBe(false);
  const fields = result.array().map((error) => error.path);
  expect(fields).toContain('penalty_id');
  expect(fields).toContain('amount');
});

test('validates payment verification payload', async () => {
  const result = await runValidation(verifyPaymentValidation, {
    order_id: 'order_123',
    payment_id: 'pay_123',
    signature: 'signature',
  });
  expect(result.isEmpty()).toBe(true);
});

test('rejects missing verification fields', async () => {
  const result = await runValidation(verifyPaymentValidation, {});
  expect(result.isEmpty()).toBe(false);
  expect(result.array().map((error) => error.path)).toEqual(
    expect.arrayContaining(['order_id', 'payment_id', 'signature']),
  );
});

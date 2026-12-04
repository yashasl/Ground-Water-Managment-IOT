const { validationResult } = require('express-validator');
const { createPaymentValidation, verifyPaymentValidation } = require('../../src/validators/paymentValidator');

const runValidation = async (validations, data) => {
  const req = { body: { ...data } };
  await Promise.all(validations.map((validation) => validation.run(req)));
  return { result: validationResult(req), req };
};

test('validates a payment creation payload without accepting a client amount', async () => {
  const { result, req } = await runValidation(createPaymentValidation, {
    penalty_id: '11111111-1111-4111-8111-111111111111',
    amount: 1,
    currency: 'INR',
  });

  expect(result.isEmpty()).toBe(true);
  expect(req.body.penalty_id).toBe('11111111-1111-4111-8111-111111111111');
});

test('accepts camelCase penalty IDs and normalizes them for the controller', async () => {
  const { result, req } = await runValidation(createPaymentValidation, {
    penaltyId: '11111111-1111-4111-8111-111111111111',
  });

  expect(result.isEmpty()).toBe(true);
  expect(req.body.penalty_id).toBe('11111111-1111-4111-8111-111111111111');
});

test('rejects invalid penalty and currency values', async () => {
  const { result } = await runValidation(createPaymentValidation, {
    penalty_id: 'not-a-uuid',
    currency: 'inr',
  });

  expect(result.isEmpty()).toBe(false);
  const fields = result.array().map((error) => error.path);
  expect(fields).toContain('penalty_id');
  expect(fields).toContain('currency');
});

test('validates payment verification payloads with snake_case or camelCase IDs', async () => {
  const snake = await runValidation(verifyPaymentValidation, {
    order_id: 'order_123',
    payment_id: 'pay_123',
    signature: 'signature',
  });
  const camel = await runValidation(verifyPaymentValidation, {
    orderId: 'order_123',
    paymentId: 'pay_123',
    signature: 'signature',
  });

  expect(snake.result.isEmpty()).toBe(true);
  expect(camel.result.isEmpty()).toBe(true);
});

test('reports each missing verification field', async () => {
  const { result } = await runValidation(verifyPaymentValidation, {});

  expect(result.isEmpty()).toBe(false);
  expect(result.array().map((error) => error.path)).toEqual(
    expect.arrayContaining(['order_id', 'payment_id', 'signature']),
  );
});

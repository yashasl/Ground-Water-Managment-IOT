jest.mock('../../src/config/db', () => ({
  withTransaction: jest.fn(async (callback) => callback({ query: jest.fn() })),
  isUniqueConstraintError: (error) => error?.code === 'SQLITE_CONSTRAINT_UNIQUE',
}));

jest.mock('../../src/services/razorpayService', () => ({
  isConfigured: true,
  keyId: 'rzp_test_unit',
  currency: 'INR',
  testMode: true,
  amountToPaise: (amount) => Math.round(Number(amount || 0) * 100),
  createOrder: jest.fn(),
  fetchPayment: jest.fn(),
  captureIfAuthorized: jest.fn(async (payment) => payment),
  verifySignature: jest.fn(),
}));

jest.mock('../../src/services/pumpAuthorizationService', () => ({
  evaluateAfterPayment: jest.fn(),
  getPumpStatusForUser: jest.fn(),
}));

jest.mock('../../src/services/notificationService', () => ({
  sendPaymentConfirmation: jest.fn(),
}));

jest.mock('../../src/models/paymentModel', () => ({
  createPayment: jest.fn(),
  getActivePaymentByPenalty: jest.fn(),
  getPaymentByOrderId: jest.fn(),
  updatePaymentStatus: jest.fn(),
}));

jest.mock('../../src/models/penaltyModel', () => ({
  getPenaltyById: jest.fn(),
  markPenaltyPaid: jest.fn(),
  countUnpaidPenalties: jest.fn(),
  getPenaltiesByUser: jest.fn(),
}));

jest.mock('../../src/models/auditLogModel', () => ({
  createAuditLog: jest.fn(),
}));

const razorpayService = require('../../src/services/razorpayService');
const pumpAuthorizationService = require('../../src/services/pumpAuthorizationService');
const notificationService = require('../../src/services/notificationService');
const paymentModel = require('../../src/models/paymentModel');
const penaltyModel = require('../../src/models/penaltyModel');
const auditLogModel = require('../../src/models/auditLogModel');
const paymentService = require('../../src/services/paymentService');

const penaltyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const otherUserId = '33333333-3333-4333-8333-333333333333';

const penalty = {
  id: penaltyId,
  user_id: userId,
  billing_month: 12,
  billing_year: 2026,
  allowed_litres: 10000,
  consumed_litres: 11400,
  excess_litres: 1400,
  penalty_rate: 0.05,
  penalty_amount: 70,
  payment_status: 'unpaid',
};

const pendingPayment = {
  id: '44444444-4444-4444-8444-444444444444',
  user_id: userId,
  penalty_id: penaltyId,
  razorpay_order_id: 'order_test_1',
  razorpay_payment_id: null,
  amount: 70,
  currency: 'INR',
  payment_status: 'created',
  signature_verified: false,
  paid_at: null,
  created_at: new Date().toISOString(),
};

const paidPayment = {
  ...pendingPayment,
  razorpay_payment_id: 'pay_test_1',
  payment_status: 'paid',
  signature_verified: true,
  paid_at: new Date().toISOString(),
};

beforeEach(() => {
  paymentModel.getActivePaymentByPenalty.mockResolvedValue(null);
  paymentModel.createPayment.mockResolvedValue(pendingPayment);
  paymentModel.getPaymentByOrderId.mockResolvedValue(pendingPayment);
  paymentModel.updatePaymentStatus.mockResolvedValue(paidPayment);
  penaltyModel.getPenaltyById.mockResolvedValue(penalty);
  penaltyModel.markPenaltyPaid.mockResolvedValue({ ...penalty, payment_status: 'paid' });
  pumpAuthorizationService.evaluateAfterPayment.mockResolvedValue({ pumpStatus: 'allowed' });
  pumpAuthorizationService.getPumpStatusForUser.mockResolvedValue({ status: 'allowed', devices: [] });
  notificationService.sendPaymentConfirmation.mockResolvedValue({ sent: true });
  auditLogModel.createAuditLog.mockResolvedValue({});
  razorpayService.verifySignature.mockReturnValue(true);
});

test('creates an order from the stored penalty amount, never the client amount', async () => {
  razorpayService.createOrder.mockResolvedValue({
    id: 'order_test_1',
    amount: 7000,
    currency: 'INR',
    status: 'created',
  });

  const result = await paymentService.createOrder({
    userId,
    penaltyId,
    amount: 1,
    currency: 'INR',
  });

  expect(razorpayService.createOrder).toHaveBeenCalledWith(
    expect.objectContaining({
      amount: 70,
      currency: 'INR',
      receipt: expect.stringMatching(/^pen_/),
    }),
  );
  expect(razorpayService.createOrder.mock.calls[0][0].receipt.length).toBeLessThanOrEqual(40);
  expect(result.order.amount).toBe(7000);
  expect(result.keyId).toBe('rzp_test_unit');
  expect(result.mode).toBe('test');
});

test('reuses an existing active order for the same penalty', async () => {
  paymentModel.getActivePaymentByPenalty.mockResolvedValue(pendingPayment);

  const result = await paymentService.createOrder({ userId, penaltyId });

  expect(razorpayService.createOrder).not.toHaveBeenCalled();
  expect(result.order.id).toBe(pendingPayment.razorpay_order_id);
  expect(result.order.amount).toBe(7000);
});

test('retires a stale active order when the penalty amount has changed', async () => {
  penaltyModel.getPenaltyById.mockResolvedValue({ ...penalty, penalty_amount: 60 });
  paymentModel.getActivePaymentByPenalty.mockResolvedValue(pendingPayment);
  razorpayService.createOrder.mockResolvedValue({
    id: 'order_test_2',
    amount: 6000,
    currency: 'INR',
    status: 'created',
  });

  const result = await paymentService.createOrder({ userId, penaltyId });

  expect(paymentModel.updatePaymentStatus).toHaveBeenCalledWith({
    orderId: pendingPayment.razorpay_order_id,
    status: 'failed',
  });
  expect(razorpayService.createOrder).toHaveBeenCalledWith(
    expect.objectContaining({ amount: 60 }),
  );
  expect(result.order.id).toBe('order_test_2');
  expect(result.order.amount).toBe(6000);
});

test('rejects another household penalty', async () => {
  penaltyModel.getPenaltyById.mockResolvedValue({ ...penalty, user_id: otherUserId });

  await expect(paymentService.createOrder({ userId, penaltyId })).rejects.toMatchObject({
    code: 'PENALTY_NOT_FOUND',
  });
  expect(razorpayService.createOrder).not.toHaveBeenCalled();
});

test('rejects paid, waived, and non-payable penalties', async () => {
  penaltyModel.getPenaltyById.mockResolvedValueOnce({ ...penalty, payment_status: 'paid' });
  await expect(paymentService.createOrder({ userId, penaltyId })).rejects.toMatchObject({
    code: 'PENALTY_ALREADY_PAID',
  });

  penaltyModel.getPenaltyById.mockResolvedValueOnce({ ...penalty, payment_status: 'waived' });
  await expect(paymentService.createOrder({ userId, penaltyId })).rejects.toMatchObject({
    code: 'PENALTY_WAIVED',
  });

  penaltyModel.getPenaltyById.mockResolvedValueOnce({ ...penalty, penalty_amount: 0 });
  await expect(paymentService.createOrder({ userId, penaltyId })).rejects.toMatchObject({
    code: 'INVALID_PENALTY_AMOUNT',
  });
});

test('rejects a client currency that differs from the backend currency', async () => {
  await expect(
    paymentService.createOrder({ userId, penaltyId, currency: 'USD' }),
  ).rejects.toMatchObject({ code: 'CURRENCY_MISMATCH' });
  expect(razorpayService.createOrder).not.toHaveBeenCalled();
});

test('verifies the signature and captured gateway amount before clearing one penalty', async () => {
  razorpayService.fetchPayment.mockResolvedValue({
    id: 'pay_test_1',
    order_id: 'order_test_1',
    amount: 7000,
    currency: 'INR',
    status: 'captured',
  });

  const result = await paymentService.verifyPayment({
    userId,
    orderId: 'order_test_1',
    paymentId: 'pay_test_1',
    signature: 'valid',
  });

  expect(razorpayService.verifySignature).toHaveBeenCalledWith({
    orderId: 'order_test_1',
    paymentId: 'pay_test_1',
    signature: 'valid',
  });
  expect(paymentModel.updatePaymentStatus).toHaveBeenCalledWith(
    expect.objectContaining({
      orderId: 'order_test_1',
      paymentId: 'pay_test_1',
      status: 'paid',
      signatureVerified: true,
    }),
    expect.objectContaining({ client: expect.anything() }),
  );
  expect(penaltyModel.markPenaltyPaid).toHaveBeenCalledWith(
    penaltyId,
    expect.objectContaining({ client: expect.anything() }),
  );
  expect(pumpAuthorizationService.evaluateAfterPayment).toHaveBeenCalledWith(userId);
  expect(notificationService.sendPaymentConfirmation).toHaveBeenCalled();
  expect(result.verified).toBe(true);
  expect(result.payment.payment_status).toBe('paid');
});

test('does not trust an invalid signature, even for an existing paid order', async () => {
  razorpayService.verifySignature.mockReturnValue(false);
  paymentModel.getPaymentByOrderId.mockResolvedValue(paidPayment);

  await expect(
    paymentService.verifyPayment({
      userId,
      orderId: 'order_test_1',
      paymentId: 'pay_test_1',
      signature: 'forged',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_PAYMENT_SIGNATURE' });

  expect(paymentModel.updatePaymentStatus).not.toHaveBeenCalled();
  expect(penaltyModel.markPenaltyPaid).not.toHaveBeenCalled();
});

test('rejects a captured amount that differs from the stored order amount', async () => {
  razorpayService.fetchPayment.mockResolvedValue({
    id: 'pay_test_1',
    order_id: 'order_test_1',
    amount: 100,
    currency: 'INR',
    status: 'captured',
  });

  await expect(
    paymentService.verifyPayment({
      userId,
      orderId: 'order_test_1',
      paymentId: 'pay_test_1',
      signature: 'valid',
    }),
  ).rejects.toMatchObject({ code: 'AMOUNT_MISMATCH' });

  expect(paymentModel.updatePaymentStatus).not.toHaveBeenCalled();
});

test('rejects a payment that Razorpay has not captured', async () => {
  razorpayService.fetchPayment.mockResolvedValue({
    id: 'pay_test_1',
    order_id: 'order_test_1',
    amount: 7000,
    currency: 'INR',
    status: 'authorized',
  });

  await expect(
    paymentService.verifyPayment({
      userId,
      orderId: 'order_test_1',
      paymentId: 'pay_test_1',
      signature: 'valid',
    }),
  ).rejects.toMatchObject({ code: 'PAYMENT_NOT_CAPTURED' });
});

test('captures an authorized payment for the exact amount, then clears the penalty', async () => {
  razorpayService.fetchPayment.mockResolvedValue({
    id: 'pay_test_1',
    order_id: 'order_test_1',
    amount: 7000,
    currency: 'INR',
    status: 'authorized',
  });
  razorpayService.captureIfAuthorized.mockImplementationOnce(async (payment) => ({ ...payment, status: 'captured' }));

  const result = await paymentService.verifyPayment({
    userId,
    orderId: 'order_test_1',
    paymentId: 'pay_test_1',
    signature: 'valid',
  });

  expect(razorpayService.captureIfAuthorized).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'authorized' }),
    7000,
  );
  expect(result.verified).toBe(true);
});

test('returns an idempotent success for an already verified payment without double-processing', async () => {
  paymentModel.getPaymentByOrderId.mockResolvedValue(paidPayment);
  paymentModel.updatePaymentStatus.mockResolvedValue(paidPayment);
  penaltyModel.getPenaltyById.mockResolvedValue({ ...penalty, payment_status: 'paid' });

  const result = await paymentService.verifyPayment({
    userId,
    orderId: 'order_test_1',
    paymentId: 'pay_test_1',
    signature: 'valid',
  });

  expect(result.verified).toBe(true);
  expect(result.alreadyProcessed).toBe(true);
  expect(paymentModel.updatePaymentStatus).not.toHaveBeenCalled();
  expect(penaltyModel.markPenaltyPaid).not.toHaveBeenCalled();
  expect(notificationService.sendPaymentConfirmation).not.toHaveBeenCalled();
  expect(pumpAuthorizationService.getPumpStatusForUser).toHaveBeenCalledWith(userId);
});

test('rejects a different successful payment ID on the same order', async () => {
  paymentModel.getPaymentByOrderId.mockResolvedValue(paidPayment);
  razorpayService.verifySignature.mockReturnValue(true);

  await expect(
    paymentService.verifyPayment({
      userId,
      orderId: 'order_test_1',
      paymentId: 'pay_different',
      signature: 'valid',
    }),
  ).rejects.toMatchObject({ code: 'PAYMENT_ID_MISMATCH' });
});

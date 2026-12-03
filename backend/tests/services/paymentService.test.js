process.env.RAZORPAY_KEY_ID = 'test_key_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

jest.mock('../../src/services/razorpayService', () => ({
  createOrder: jest.fn(),
  verifySignature: jest.fn(),
}));
jest.mock('../../src/services/pumpControlService', () => ({
  authorizePumpForUser: jest.fn(),
}));
jest.mock('../../src/services/notificationService', () => ({
  sendPaymentConfirmation: jest.fn(),
}));
jest.mock('../../src/models/paymentModel', () => ({
  createPayment: jest.fn(),
  getPaymentByOrderId: jest.fn(),
  updatePaymentStatus: jest.fn(),
}));
jest.mock('../../src/models/penaltyModel', () => ({
  getPenaltyById: jest.fn(),
  markPenaltyPaid: jest.fn(),
}));
jest.mock('../../src/models/auditLogModel', () => ({
  createAuditLog: jest.fn(),
}));

const razorpayService = require('../../src/services/razorpayService');
const pumpControlService = require('../../src/services/pumpControlService');
const notificationService = require('../../src/services/notificationService');
const paymentModel = require('../../src/models/paymentModel');
const penaltyModel = require('../../src/models/penaltyModel');
const auditLogModel = require('../../src/models/auditLogModel');
const paymentService = require('../../src/services/paymentService');

const penaltyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  jest.clearAllMocks();
});

test('creates a Razorpay payment order for an unpaid penalty', async () => {
  penaltyModel.getPenaltyById.mockResolvedValue({
    id: penaltyId,
    user_id: userId,
    payment_status: 'unpaid',
    penalty_amount: 70,
  });
  razorpayService.createOrder.mockResolvedValue({ id: 'order_demo_1', status: 'created' });
  paymentModel.createPayment.mockResolvedValue({
    id: 'payment_1',
    penalty_id: penaltyId,
    razorpay_order_id: 'order_demo_1',
    amount: 70,
    currency: 'INR',
    payment_status: 'created',
  });

  const payment = await paymentService.createPayment({
    userId,
    penaltyId,
    amount: 70,
    currency: 'INR',
  });

  expect(razorpayService.createOrder).toHaveBeenCalledWith(
    expect.objectContaining({
      amount: 70,
      currency: 'INR',
      receipt: `penalty_${penaltyId}`,
    }),
  );
  expect(payment.razorpay_order_id).toBe('order_demo_1');
});

test('throws when penalty is already paid', async () => {
  penaltyModel.getPenaltyById.mockResolvedValue({
    id: penaltyId,
    payment_status: 'paid',
    penalty_amount: 70,
  });

  await expect(
    paymentService.createPayment({ userId, penaltyId, amount: 70 }),
  ).rejects.toMatchObject({ code: 'PENALTY_ALREADY_PAID' });
});

test('throws when amount does not match penalty', async () => {
  penaltyModel.getPenaltyById.mockResolvedValue({
    id: penaltyId,
    payment_status: 'unpaid',
    penalty_amount: 70,
  });

  await expect(
    paymentService.createPayment({ userId, penaltyId, amount: 50 }),
  ).rejects.toMatchObject({ code: 'AMOUNT_MISMATCH' });
});

test('verifies a successful Razorpay payment and marks penalty paid', async () => {
  const orderId = 'order_demo_1';
  const paymentId = 'pay_demo_1';
  const signature = 'valid_signature';

  paymentModel.getPaymentByOrderId.mockResolvedValue({
    id: 'payment_1',
    user_id: userId,
    penalty_id: penaltyId,
    razorpay_order_id: orderId,
  });
  razorpayService.verifySignature.mockReturnValue(true);
  paymentModel.updatePaymentStatus.mockResolvedValue({
    id: 'payment_1',
    payment_status: 'paid',
    signature_verified: true,
  });
  penaltyModel.markPenaltyPaid.mockResolvedValue({
    id: penaltyId,
    payment_status: 'paid',
  });
  pumpControlService.authorizePumpForUser.mockResolvedValue([]);
  notificationService.sendPaymentConfirmation.mockResolvedValue({ sent: true });
  auditLogModel.createAuditLog.mockResolvedValue({});

  const result = await paymentService.verifyPayment({ orderId, paymentId, signature });

  expect(result.verified).toBe(true);
  expect(result.payment.payment_status).toBe('paid');
  expect(penaltyModel.markPenaltyPaid).toHaveBeenCalledWith(penaltyId);
  expect(pumpControlService.authorizePumpForUser).toHaveBeenCalled();
});

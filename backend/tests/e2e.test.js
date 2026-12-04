const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../src/services/paymentService', () => ({
  createOrder: jest.fn(),
  createPayment: jest.fn(),
  createDemoOrder: jest.fn(),
  verifyPayment: jest.fn(),
  listPayments: jest.fn(),
  getPayment: jest.fn(),
  getOutstandingPenalty: jest.fn(),
  listPaymentHistory: jest.fn(),
  getPaymentSummary: jest.fn(),
}));

jest.mock('../src/models/userModel', () => ({
  findById: jest.fn(),
}));

const paymentService = require('../src/services/paymentService');
const userModel = require('../src/models/userModel');
const { config } = require('../src/config/env');
const app = require('../src/app');

const penaltyId = '11111111-1111-4111-8111-111111111111';
const user = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Test Household',
  role: 'user',
  account_status: 'active',
};
const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
  algorithm: 'HS256',
  issuer: 'groundwater-management-system',
  expiresIn: '5m',
});

beforeEach(() => {
  userModel.findById.mockResolvedValue(user);
  paymentService.createOrder.mockResolvedValue({
    orderId: 'order_test_1',
    keyId: 'rzp_test_public',
    amount: 70,
    currency: 'INR',
    mode: 'test',
  });
  paymentService.verifyPayment.mockResolvedValue({
    verified: true,
    payment: { id: 'payment-1', payment_status: 'paid' },
  });
});

test('exposes a public health endpoint', async () => {
  const response = await request(app).get('/health').expect(200);

  expect(response.body).toMatchObject({ success: true, data: { status: 'ok' } });
});

test('requires authentication for payment APIs', async () => {
  const response = await request(app).post('/api/payments/create-order').send({ penalty_id: penaltyId });

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ success: false, code: 'AUTH_REQUIRED' });
  expect(paymentService.createOrder).not.toHaveBeenCalled();
});

test('creates an order through the API without forwarding a client amount', async () => {
  const response = await request(app)
    .post('/api/payments/create-order')
    .set('Authorization', `Bearer ${token}`)
    .send({ penalty_id: penaltyId, amount: 1, currency: 'INR' })
    .expect(201);

  expect(response.body).toMatchObject({
    success: true,
    data: { orderId: 'order_test_1', keyId: 'rzp_test_public', amount: 70 },
  });
  expect(paymentService.createOrder).toHaveBeenCalledWith({
    userId: user.id,
    penaltyId,
    currency: 'INR',
  });
});

test('validates the penalty ID before calling the payment service', async () => {
  const response = await request(app)
    .post('/api/payments/create-order')
    .set('Authorization', `Bearer ${token}`)
    .send({ penalty_id: 'not-a-uuid' })
    .expect(422);

  expect(response.body).toMatchObject({
    success: false,
    code: 'VALIDATION_ERROR',
    details: expect.arrayContaining([expect.objectContaining({ field: 'penalty_id' })]),
  });
  expect(paymentService.createOrder).not.toHaveBeenCalled();
});

test('verifies a checkout payment through the API', async () => {
  const response = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${token}`)
    .send({
      order_id: 'order_test_1',
      payment_id: 'pay_test_1',
      signature: 'signature',
    })
    .expect(200);

  expect(response.body).toMatchObject({
    success: true,
    data: { verified: true },
  });
  expect(paymentService.verifyPayment).toHaveBeenCalledWith({
    userId: user.id,
    orderId: 'order_test_1',
    paymentId: 'pay_test_1',
    signature: 'signature',
  });
});

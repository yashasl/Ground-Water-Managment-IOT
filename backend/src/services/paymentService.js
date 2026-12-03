const paymentModel = require('../models/paymentModel');
const penaltyModel = require('../models/penaltyModel');
const razorpayService = require('../services/razorpayService');
const pumpControlService = require('../services/pumpControlService');
const notificationService = require('../services/notificationService');
const auditLogModel = require('../models/auditLogModel');
const AppError = require('../utils/AppError');
const { config } = require('../config/env');
const { randomUUID } = require('crypto');

const createPayment = async ({ userId, penaltyId, amount, currency = 'INR' }) => {
  const penalty = await penaltyModel.getPenaltyById(penaltyId);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }

  if (penalty.payment_status === 'paid') {
    throw new AppError('Penalty already paid.', 409, 'PENALTY_ALREADY_PAID');
  }

  if (Number(penalty.penalty_amount) !== Number(amount)) {
    throw new AppError('Amount does not match penalty amount.', 400, 'AMOUNT_MISMATCH');
  }

  const order = await razorpayService.createOrder({
    amount,
    currency,
    receipt: `penalty_${penalty.id}`,
  });

  return paymentModel.createPayment({
    userId,
    penaltyId,
    orderId: order.id,
    amount,
    currency,
    status: order.status || 'created',
  });
};

const createDemoOrder = async ({ amount, currency = 'INR' } = {}) => {
  const orderId = `order_demo_${randomUUID().slice(0, 8)}`;
  return {
    orderId,
    amount: Number(amount) || 0,
    currency,
    status: 'created',
    mode: 'demo',
  };
};

const verifyPayment = async ({ orderId, paymentId, signature }) => {
  const payment = await paymentModel.getPaymentByOrderId(orderId);
  if (!payment) {
    throw new AppError('Payment order not found.', 404, 'PAYMENT_NOT_FOUND');
  }

  const verified = razorpayService.verifySignature({
    orderId,
    paymentId,
    signature,
    secret: config.razorpayKeySecret,
  });

  const paidAt = verified ? new Date().toISOString() : null;
  const updated = await paymentModel.updatePaymentStatus({
    orderId,
    paymentId,
    status: verified ? 'paid' : 'failed',
    signatureVerified: verified,
    paidAt,
  });

  if (!updated) {
    throw new AppError('Payment record not found.', 404, 'PAYMENT_NOT_FOUND');
  }

  if (verified) {
    await penaltyModel.markPenaltyPaid(payment.penalty_id);
    await pumpControlService.authorizePumpForUser(
      payment.user_id,
      'Penalty paid',
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    );
    await notificationService.sendPaymentConfirmation(payment.user_id, payment.id);
    await auditLogModel.createAuditLog({
      userId: payment.user_id,
      action: 'payment_verified',
      entityType: 'payment',
      entityId: payment.id,
      details: { orderId, paymentId, amount: payment.amount },
    });
  }

  return { payment: updated, verified };
};

const listPayments = async (userId, { limit, offset } = {}) => {
  return paymentModel.listPaymentsByUser(userId, { limit, offset });
};

const getPayment = async (id) => {
  const payment = await paymentModel.getPaymentById(id);
  if (!payment) {
    throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
  }
  return payment;
};

const getOutstandingPenalty = async (userId) => {
  const penalties = await penaltyModel.getPenaltiesByUser(userId, { status: 'unpaid' });
  if (!penalties.length) {
    return null;
  }

  const penalty = penalties[0];
  return {
    id: penalty.id,
    penaltyId: penalty.id,
    period: `${penalty.billing_year}-${String(penalty.billing_month).padStart(2, '0')}`,
    allowedLitres: Number(penalty.allowed_litres || 0),
    consumedLitres: Number(penalty.consumed_litres || 0),
    excessLitres: Number(penalty.excess_litres || 0),
    rate: Number(penalty.penalty_rate || 0),
    amount: Number(penalty.penalty_amount || 0),
    status: penalty.payment_status,
    createdAt: penalty.created_at,
  };
};

const listPaymentHistory = async (userId, { limit = 100, offset = 0 } = {}) => {
  return paymentModel.listPaymentsByUser(userId, { limit, offset });
};

const getPaymentSummary = async (userId) => {
  const payments = await paymentModel.listPaymentsByUser(userId, { limit: 1000, offset: 0 });
  const paidPayments = payments.filter((payment) => payment.payment_status === 'paid');
  const totalPaid = paidPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const now = new Date();
  const paidThisYear = paidPayments.filter((payment) => {
    const created = new Date(payment.created_at);
    return created.getFullYear() === now.getFullYear();
  }).length;

  const unpaidPenalties = await penaltyModel.getPenaltiesByUser(userId, { status: 'unpaid' });
  const outstanding = unpaidPenalties.reduce((sum, penalty) => sum + Number(penalty.penalty_amount || 0), 0);

  const lastPayment = paidPayments
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];

  return {
    totalPaid,
    paidThisYear,
    lastPaymentAmount: lastPayment ? Number(lastPayment.amount) : 0,
    lastPaymentDate: lastPayment ? lastPayment.created_at : null,
    outstanding,
    nextDue: null,
  };
};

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

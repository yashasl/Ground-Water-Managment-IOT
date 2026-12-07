const paymentModel = require('../models/paymentModel');
const penaltyModel = require('../models/penaltyModel');
const razorpayService = require('./razorpayService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const notificationService = require('./notificationService');
const auditLogModel = require('../models/auditLogModel');
const { withTransaction, isUniqueConstraintError } = require('../config/db');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const realtimeService = require('./realtimeService');


const normalizePaymentStatus = (status) => {
  if (['created', 'pending', 'paid', 'failed', 'refunded'].includes(status)) {
    return status;
  }
  return 'created';
};

const formatPenaltyForClient = (penalty) => {
  if (!penalty) {
    return null;
  }

  const billingMonth = Number(penalty.billing_month);
  const billingYear = Number(penalty.billing_year);
  const period = `${billingYear}-${String(billingMonth).padStart(2, '0')}`;
  const dueDate = new Date(billingYear, billingMonth, 0);

  return {
    id: penalty.id,
    penaltyId: penalty.id,
    period,
    cycleLabel: period,
    allowance: Number(penalty.allowed_litres || 0),
    allowedLitres: Number(penalty.allowed_litres || 0),
    consumed: Number(penalty.consumed_litres || 0),
    consumedLitres: Number(penalty.consumed_litres || 0),
    excess: Number(penalty.excess_litres || 0),
    excessLitres: Number(penalty.excess_litres || 0),
    rate: Number(penalty.penalty_rate || 0),
    amount: Number(penalty.penalty_amount || 0),
    status: penalty.payment_status,
    dueDate: dueDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    generatedOn: penalty.created_at
      ? new Date(penalty.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : null,
    createdAt: penalty.created_at,
  };
};

const orderResponse = (payment, order, penalty) => ({
  payment,
  order: {
    id: order.id,
    amount: Number(order.amount),
    amountPaise: Number(order.amount),
    currency: order.currency,
    status: order.status,
  },
  orderId: order.id,
  keyId: razorpayService.keyId,
  amount: Number(penalty.penalty_amount),
  currency: order.currency,
  mode: razorpayService.testMode ? 'test' : 'live',
  penalty: formatPenaltyForClient(penalty),
});

// Razorpay limits receipts to 40 characters. Keep a readable penalty prefix and
// add a time suffix so a retry after a failed order does not reuse a receipt.
const orderReceipt = (penaltyId) =>
  `pen_${String(penaltyId).replace(/-/g, '').slice(0, 20)}_${Date.now().toString(36)}`;

const createOrder = async ({ userId, penaltyId, currency }) => {
  if (!razorpayService.isConfigured) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const orderCurrency = String(currency || razorpayService.currency).toUpperCase();
  if (orderCurrency !== String(razorpayService.currency).toUpperCase()) {
    throw new AppError('Currency does not match the configured Razorpay currency.', 400, 'CURRENCY_MISMATCH');
  }

  const penalty = await penaltyModel.getPenaltyById(penaltyId);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }

  if (penalty.user_id !== userId) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }

  if (penalty.payment_status === 'paid') {
    throw new AppError('Penalty already paid.', 409, 'PENALTY_ALREADY_PAID');
  }

  if (penalty.payment_status === 'waived') {
    throw new AppError('Penalty has been waived.', 409, 'PENALTY_WAIVED');
  }

  const amount = Number(penalty.penalty_amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Penalty amount is not payable.', 400, 'INVALID_PENALTY_AMOUNT');
  }

  const existingPayment = await paymentModel.getActivePaymentByPenalty(penalty.id);
  if (existingPayment) {
    const existingAmountPaise = razorpayService.amountToPaise(existingPayment.amount);
    const expectedAmountPaise = razorpayService.amountToPaise(amount);
    const sameCurrency =
      String(existingPayment.currency).toUpperCase() === String(orderCurrency).toUpperCase();

    if (existingAmountPaise === expectedAmountPaise && sameCurrency) {
      return orderResponse(existingPayment, {
        id: existingPayment.razorpay_order_id,
        amount: existingAmountPaise,
        currency: existingPayment.currency,
        status: existingPayment.payment_status,
      }, penalty);
    }

    // The penalty was recalculated after this order was created. A Razorpay
    // order amount is immutable, so retire the stale active row and create a
    // fresh order for the current stored penalty amount.
    await paymentModel.updatePaymentStatus({
      orderId: existingPayment.razorpay_order_id,
      status: 'failed',
    });
  }

  const order = await razorpayService.createOrder({
    amount,
    currency: orderCurrency,
    receipt: orderReceipt(penalty.id),
    notes: {
      userId,
      penaltyId: penalty.id,
    },
  });

  const persisted = await (async () => {
    try {
      const payment = await paymentModel.createPayment({
        userId,
        penaltyId: penalty.id,
        orderId: order.id,
        amount,
        currency: orderCurrency,
        status: normalizePaymentStatus(order.status || 'created'),
      });
      return { payment, order };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const concurrentPayment = await paymentModel.getActivePaymentByPenalty(penalty.id);
        if (concurrentPayment) {
          return {
            payment: concurrentPayment,
            order: {
              id: concurrentPayment.razorpay_order_id,
              amount: razorpayService.amountToPaise(concurrentPayment.amount),
              currency: concurrentPayment.currency,
              status: concurrentPayment.payment_status,
            },
          };
        }
      }
      throw error;
    }
  })();

  return orderResponse(persisted.payment, persisted.order, penalty);
};

const createPayment = async ({ userId, penaltyId, currency }) => {
  const result = await createOrder({ userId, penaltyId, currency });
  return result.payment;
};

const processCapturedPayment = async ({
  orderId,
  paymentId,
  amountPaise,
  currency,
  signatureVerified = true,
  source = 'verify',
}) => {
  const result = await withTransaction(async (client) => {
    const payment = await paymentModel.getPaymentByOrderId(orderId, { client, forUpdate: true });
    if (!payment) {
      throw new AppError('Payment order not found.', 404, 'PAYMENT_NOT_FOUND');
    }

    if (payment.payment_status === 'paid') {
      if (payment.razorpay_payment_id && paymentId && payment.razorpay_payment_id !== paymentId) {
        throw new AppError(
          'This order already has a different successful payment.',
          409,
          'PAYMENT_ID_MISMATCH',
        );
      }
      const penalty = await penaltyModel.getPenaltyById(payment.penalty_id, { client });
      return { payment, penalty, alreadyProcessed: true };
    }

    if (payment.payment_status === 'refunded') {
      throw new AppError('A refunded payment cannot be captured again.', 409, 'PAYMENT_ALREADY_REFUNDED');
    }

    const expectedPaise = razorpayService.amountToPaise(payment.amount);
    if (Number(amountPaise) !== expectedPaise) {
      throw new AppError('Payment amount does not match the stored order amount.', 400, 'AMOUNT_MISMATCH');
    }

    if (currency && String(currency).toUpperCase() !== String(payment.currency).toUpperCase()) {
      throw new AppError('Payment currency does not match the stored order currency.', 400, 'CURRENCY_MISMATCH');
    }

    const existingPenalty = await penaltyModel.getPenaltyById(payment.penalty_id, { client, forUpdate: true });
    if (!existingPenalty) {
      throw new AppError('Penalty linked to this payment was not found.', 404, 'PENALTY_NOT_FOUND');
    }
    if (!['unpaid', 'paid'].includes(existingPenalty.payment_status)) {
      throw new AppError('The linked penalty is no longer payable.', 409, 'PENALTY_NOT_PAYABLE', {
        status: existingPenalty.payment_status,
      });
    }

    const updated = await paymentModel.updatePaymentStatus(
      {
        orderId,
        paymentId,
        status: 'paid',
        signatureVerified,
        paidAt: new Date().toISOString(),
      },
      { client },
    );

    const penalty =
      existingPenalty.payment_status === 'unpaid'
        ? await penaltyModel.markPenaltyPaid(payment.penalty_id, { client })
        : existingPenalty;

    if (!penalty) {
      throw new AppError('Penalty could not be marked paid.', 409, 'PENALTY_UPDATE_FAILED');
    }

    return { payment: updated, penalty, alreadyProcessed: false };
  });

  let pumpStatus = null;
  if (!result.alreadyProcessed) {
    realtimeService.notifyUser(result.payment.user_id, 'payment');
    try {
      pumpStatus = await pumpAuthorizationService.evaluateAfterPayment(result.payment.user_id);
    } catch (error) {
      logger.error('Payment succeeded but pump authorization re-evaluation failed.', {
        paymentId: result.payment.id,
        message: error.message,
      });
    }

    try {
      await notificationService.sendPaymentConfirmation(result.payment.user_id, result.payment.id);
    } catch (error) {
      logger.warn('Payment confirmation notification failed.', { message: error.message });
    }

    try {
      await auditLogModel.createAuditLog({
        userId: result.payment.user_id,
        action: 'payment_verified',
        entityType: 'payment',
        entityId: result.payment.id,
        details: {
          orderId,
          paymentId,
          amount: result.payment.amount,
          source,
        },
      });
    } catch (error) {
      logger.warn('Payment audit log failed.', { message: error.message });
    }
  } else {
    try {
      pumpStatus = await pumpAuthorizationService.getPumpStatusForUser(result.payment.user_id);
    } catch (error) {
      logger.warn('Could not read pump status for idempotent payment.', { message: error.message });
    }
  }

  return {
    verified: true,
    payment: result.payment,
    penalty: formatPenaltyForClient(result.penalty),
    pumpStatus,
    alreadyProcessed: result.alreadyProcessed,
  };
};

const verifyPayment = async ({ userId, orderId, order_id, paymentId, payment_id, signature }) => {
  const effectiveOrderId = orderId || order_id;
  const effectivePaymentId = paymentId || payment_id;

  if (!effectiveOrderId || !effectivePaymentId || !signature) {
    throw new AppError('Order ID, payment ID, and signature are required.', 400, 'INVALID_PAYMENT_VERIFICATION');
  }

  if (!razorpayService.isConfigured) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const payment = await paymentModel.getPaymentByOrderId(effectiveOrderId);
  if (!payment) {
    throw new AppError('Payment order not found.', 404, 'PAYMENT_NOT_FOUND');
  }

  if (userId && payment.user_id !== userId) {
    throw new AppError('Payment order not found.', 404, 'PAYMENT_NOT_FOUND');
  }

  // Always verify the signature, including idempotent retries. A stored
  // "paid" row must not make an arbitrary verification request succeed.
  const signatureValid = razorpayService.verifySignature({
    orderId: effectiveOrderId,
    paymentId: effectivePaymentId,
    signature,
  });

  if (!signatureValid) {
    throw new AppError('Payment signature verification failed.', 400, 'INVALID_PAYMENT_SIGNATURE');
  }

  if (payment.payment_status === 'paid') {
    if (payment.razorpay_payment_id && payment.razorpay_payment_id !== effectivePaymentId) {
      throw new AppError(
        'This order already has a different successful payment.',
        409,
        'PAYMENT_ID_MISMATCH',
      );
    }

    const result = await processCapturedPayment({
      orderId: effectiveOrderId,
      paymentId: payment.razorpay_payment_id || effectivePaymentId,
      amountPaise: razorpayService.amountToPaise(payment.amount),
      currency: payment.currency,
      signatureVerified: true,
      source: 'verify-idempotent',
    });
    return result;
  }

  if (payment.payment_status === 'refunded') {
    throw new AppError('This payment was refunded and cannot be verified again.', 409, 'PAYMENT_ALREADY_REFUNDED');
  }

  let gatewayPayment;
  try {
    gatewayPayment = await razorpayService.fetchPayment(effectivePaymentId);
  } catch (error) {
    throw new AppError('Unable to verify the payment with Razorpay.', 502, 'RAZORPAY_VERIFICATION_FAILED', {
      message: error.message,
    });
  }

  if (gatewayPayment.order_id !== effectiveOrderId) {
    throw new AppError('Razorpay payment does not belong to this order.', 400, 'PAYMENT_ORDER_MISMATCH');
  }

  gatewayPayment = await razorpayService.captureIfAuthorized(
    gatewayPayment,
    razorpayService.amountToPaise(payment.amount),
  );

  if (gatewayPayment.status !== 'captured') {
    throw new AppError('Payment has not been captured by Razorpay.', 409, 'PAYMENT_NOT_CAPTURED', {
      status: gatewayPayment.status,
    });
  }

  return processCapturedPayment({
    orderId: effectiveOrderId,
    paymentId: effectivePaymentId,
    amountPaise: gatewayPayment.amount,
    currency: gatewayPayment.currency,
    signatureVerified: true,
    source: 'checkout-verify',
  });
};

const listPayments = async (userId, { limit, offset } = {}) => {
  return paymentModel.listPaymentsByUser(userId, { limit, offset });
};

const getPayment = async (id, { userId, isAdmin = false } = {}) => {
  const payment = await paymentModel.getPaymentById(id);
  if (!payment) {
    throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
  }
  if (!isAdmin && userId && payment.user_id !== userId) {
    throw new AppError('Payment not found.', 404, 'PAYMENT_NOT_FOUND');
  }
  return payment;
};

const getOutstandingPenalty = async (userId) => {
  const penalties = await penaltyModel.getPenaltiesByUser(userId, { status: 'unpaid', limit: 100, offset: 0 });
  if (!penalties.length) {
    return null;
  }

  const penalty = penalties
    .slice()
    .sort((a, b) => a.billing_year - b.billing_year || a.billing_month - b.billing_month)[0];

  return formatPenaltyForClient(penalty);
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

  const unpaid = await penaltyModel.countUnpaidPenalties(userId);
  const lastPayment = paidPayments
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
  const outstandingPenalty = await getOutstandingPenalty(userId);

  return {
    totalPaid,
    paidThisYear,
    lastPaymentAmount: lastPayment ? Number(lastPayment.amount) : 0,
    lastPaymentDate: lastPayment ? lastPayment.created_at : null,
    outstanding: Number(unpaid.amount || 0),
    unpaidCount: Number(unpaid.total || 0),
    nextDue: outstandingPenalty?.dueDate || null,
  };
};

module.exports = {
  createOrder,
  createPayment,
  verifyPayment,
  processCapturedPayment,
  listPayments,
  getPayment,
  getOutstandingPenalty,
  listPaymentHistory,
  getPaymentSummary,
  formatPenaltyForClient,
};

const crypto = require('crypto');
const waterPurchaseModel = require('../models/waterPurchaseModel');
const paymentModel = require('../models/paymentModel');
const webhookEventModel = require('../models/webhookEventModel');
const auditLogModel = require('../models/auditLogModel');
const razorpayService = require('./razorpayService');
const entitlementService = require('./entitlementService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const { withTransaction } = require('../config/db');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const realtimeService = require('./realtimeService');


// Additional-water purchases (CLAUDE.md section 7). The browser sends only the
// number of litres; the price per litre and the amount always come from the
// backend configuration. Litres are credited once, inside a transaction,
// after either a verified Checkout signature plus gateway fetch, or a signed
// webhook.

const pricing = () => config.entitlement.waterPurchase;

const decimalsOf = (value) => {
  const text = String(value);
  return text.includes('.') ? text.split('.')[1].length : 0;
};

// Strict litre parser. Accepts a JSON number or a plain decimal string such as
// "5" or "2.5". Rejects empty, zero, negative, exponent ("1e3"), letters,
// values outside the configured range, and precision finer than the step.
const parseLitres = (raw) => {
  const { minLitres, maxLitres, litreStep } = pricing();
  const invalid = (message) => new AppError(message, 400, 'INVALID_LITRES');

  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    throw invalid('Enter the number of litres to buy.');
  }
  if (typeof raw !== 'number' && typeof raw !== 'string') {
    throw invalid('Litres must be a number.');
  }
  const text = String(raw).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw invalid('Litres must be a positive number using digits only (for example 5).');
  }
  const litres = Number(text);
  if (!Number.isFinite(litres) || litres <= 0) {
    throw invalid('Litres must be greater than 0.');
  }
  if (litres < minLitres) {
    throw invalid(`The minimum purchase is ${minLitres} L.`);
  }
  if (litres > maxLitres) {
    throw invalid(`The maximum purchase is ${maxLitres} L at a time.`);
  }
  // Compare in integer units of the step's precision to avoid float error.
  const scale = 10 ** Math.max(decimalsOf(litreStep), decimalsOf(text));
  if (Math.round(litres * scale) % Math.round(litreStep * scale) !== 0) {
    throw invalid(
      litreStep === 1 ? 'Enter whole litres only (no decimals).' : `Litres must be a multiple of ${litreStep} L.`,
    );
  }
  return litres;
};

// Authoritative amount in integer paise.
const amountForLitres = (litres) => Math.round(litres * pricing().pricePerLitrePaise);

const getOptions = async (userId) => {
  const entitlement = await entitlementService.getEntitlement(userId);
  const { pricePerLitrePaise, minLitres, maxLitres, litreStep } = pricing();
  return {
    purchasesEnabled: pricePerLitrePaise > 0 && razorpayService.isConfigured,
    pricingConfigured: pricePerLitrePaise > 0,
    razorpayConfigured: razorpayService.isConfigured,
    testMode: razorpayService.testMode,
    currency: razorpayService.currency,
    keyId: razorpayService.keyId || null,
    pricing: {
      pricePerLitrePaise,
      pricePerLitre: pricePerLitrePaise / 100,
      minLitres,
      maxLitres,
      litreStep,
    },
    entitlement,
  };
};

const formatPurchase = (purchase) =>
  purchase && {
    id: purchase.id,
    litres: Number(purchase.litres),
    pricePerLitrePaise: purchase.price_per_litre_paise === null || purchase.price_per_litre_paise === undefined
      ? null
      : Number(purchase.price_per_litre_paise),
    amountPaise: Number(purchase.amount_paise),
    amount: Number(purchase.amount_paise) / 100,
    currency: purchase.currency,
    orderId: purchase.razorpay_order_id,
    paymentId: purchase.razorpay_payment_id,
    status: purchase.status,
    signatureVerified: Boolean(purchase.signature_verified),
    creditSource: purchase.credit_source,
    paidAt: purchase.paid_at,
    createdAt: purchase.created_at,
  };

const createOrder = async ({ userId, litres: rawLitres }) => {
  const { pricePerLitrePaise } = pricing();
  if (!(pricePerLitrePaise > 0)) {
    throw new AppError(
      'Additional-water purchases are not configured (WATER_PRICE_PER_LITRE_PAISE is 0).',
      503,
      'WATER_PURCHASE_NOT_CONFIGURED',
    );
  }
  if (!razorpayService.isConfigured) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const litres = parseLitres(rawLitres);
  const amountPaise = amountForLitres(litres);
  if (amountPaise < 100) {
    throw new AppError('The order amount is below the Razorpay minimum of INR 1.', 400, 'INVALID_LITRES');
  }

  const currency = String(razorpayService.currency).toUpperCase();
  const order = await razorpayService.createOrderPaise({
    amountPaise,
    currency,
    receipt: `wtr_${litres}L_${Date.now().toString(36)}`.slice(0, 40),
    notes: { userId, purpose: 'water_purchase', litres: String(litres), pricePerLitrePaise: String(pricePerLitrePaise) },
  });

  if (Number(order.amount) !== amountPaise) {
    throw new AppError('Razorpay returned an unexpected order amount.', 502, 'RAZORPAY_ORDER_MISMATCH');
  }

  const purchase = await waterPurchaseModel.createPurchase({
    userId,
    packId: 'per_litre',
    litres,
    amountPaise,
    pricePerLitrePaise,
    currency,
    orderId: order.id,
  });

  return {
    purchase: formatPurchase(purchase),
    order: { id: order.id, amount: Number(order.amount), amountPaise: Number(order.amount), currency: order.currency },
    orderId: order.id,
    keyId: razorpayService.keyId,
    mode: razorpayService.testMode ? 'test' : 'live',
    litres,
    amountPaise,
    pricePerLitrePaise,
  };
};

// Credits litres exactly once. Safe to call from Checkout verify and from the
// webhook for the same order, in any order and any number of times.
const creditPurchase = async ({ orderId, paymentId, amountPaise, currency, source, signatureVerified = true }) => {
  const result = await withTransaction(async (client) => {
    const purchase = await waterPurchaseModel.getPurchaseByOrderId(orderId, { client });
    if (!purchase) {
      throw new AppError('Water purchase order not found.', 404, 'WATER_PURCHASE_NOT_FOUND');
    }

    if (purchase.status === 'paid') {
      if (purchase.razorpay_payment_id && paymentId && purchase.razorpay_payment_id !== paymentId) {
        throw new AppError('This order already has a different successful payment.', 409, 'PAYMENT_ID_MISMATCH');
      }
      return { purchase, credited: false };
    }

    if (Number(amountPaise) !== Number(purchase.amount_paise)) {
      throw new AppError('Payment amount does not match the stored order amount.', 400, 'AMOUNT_MISMATCH');
    }
    if (currency && String(currency).toUpperCase() !== String(purchase.currency).toUpperCase()) {
      throw new AppError('Payment currency does not match the stored order currency.', 400, 'CURRENCY_MISMATCH');
    }

    const updated = await waterPurchaseModel.markPurchasePaid(
      { orderId, paymentId, signatureVerified, creditSource: source },
      { client },
    );
    if (!updated) {
      throw new AppError('Water purchase could not be marked paid.', 409, 'WATER_PURCHASE_UPDATE_FAILED');
    }
    return { purchase: updated, credited: true };
  });

  let pump = null;
  if (result.credited) {
    realtimeService.notifyUser(result.purchase.user_id, 'payment');
    try {
      pump = await pumpAuthorizationService.evaluateAfterWaterPurchase(result.purchase.user_id);
    } catch (error) {
      logger.error('Water credited but pump re-evaluation failed.', {
        purchaseId: result.purchase.id,
        message: error.message,
      });
    }

    try {
      await auditLogModel.createAuditLog({
        userId: result.purchase.user_id,
        action: 'water_purchase_credited',
        entityType: 'water_purchase',
        entityId: result.purchase.id,
        details: { orderId, paymentId, litres: Number(result.purchase.litres), amountPaise: Number(amountPaise), source },
      });
    } catch (error) {
      logger.warn('Water purchase audit log failed.', { message: error.message });
    }

    logger.info('Additional water credited.', {
      purchaseId: result.purchase.id,
      litres: Number(result.purchase.litres),
      source,
    });
  }

  return {
    credited: result.credited,
    alreadyProcessed: !result.credited,
    purchase: formatPurchase(result.purchase),
    pump,
    entitlement: await entitlementService.getEntitlement(result.purchase.user_id),
  };
};

const verifyPurchase = async ({ userId, orderId, paymentId, signature }) => {
  if (!orderId || !paymentId || !signature) {
    throw new AppError('Order ID, payment ID, and signature are required.', 400, 'INVALID_PAYMENT_VERIFICATION');
  }
  if (!razorpayService.isConfigured) {
    throw new AppError('Razorpay is not configured on the backend.', 503, 'RAZORPAY_NOT_CONFIGURED');
  }

  const purchase = await waterPurchaseModel.getPurchaseByOrderId(orderId);
  if (!purchase || purchase.user_id !== userId) {
    throw new AppError('Water purchase order not found.', 404, 'WATER_PURCHASE_NOT_FOUND');
  }

  // The browser callback alone is not proof of payment: check the signature
  // and then confirm the captured payment with Razorpay.
  if (!razorpayService.verifySignature({ orderId, paymentId, signature })) {
    throw new AppError('Payment signature verification failed.', 400, 'INVALID_PAYMENT_SIGNATURE');
  }

  if (purchase.status === 'paid') {
    return creditPurchase({
      orderId,
      paymentId: purchase.razorpay_payment_id || paymentId,
      amountPaise: purchase.amount_paise,
      currency: purchase.currency,
      source: 'checkout',
    });
  }

  let gatewayPayment;
  try {
    gatewayPayment = await razorpayService.fetchPayment(paymentId);
  } catch (error) {
    throw new AppError('Unable to verify the payment with Razorpay.', 502, 'RAZORPAY_VERIFICATION_FAILED', {
      message: error.message,
    });
  }

  if (gatewayPayment.order_id !== orderId) {
    throw new AppError('Razorpay payment does not belong to this order.', 400, 'PAYMENT_ORDER_MISMATCH');
  }

  gatewayPayment = await razorpayService.captureIfAuthorized(gatewayPayment, Number(purchase.amount_paise));
  if (gatewayPayment.status !== 'captured') {
    throw new AppError('Payment has not been captured by Razorpay.', 409, 'PAYMENT_NOT_CAPTURED', {
      status: gatewayPayment.status,
    });
  }

  return creditPurchase({
    orderId,
    paymentId,
    amountPaise: gatewayPayment.amount,
    currency: gatewayPayment.currency,
    source: 'checkout',
  });
};

const listPurchases = async (userId, { limit, offset } = {}) => {
  const purchases = await waterPurchaseModel.listPurchasesByUser(userId, { limit, offset });
  return purchases.map(formatPurchase);
};

// ---- Razorpay webhook -------------------------------------------------------

const verifyWebhookSignature = (rawBody, signature) => {
  const secret = config.razorpay.webhookSecret;
  if (!secret) {
    throw new AppError('Razorpay webhook secret is not configured.', 503, 'WEBHOOK_NOT_CONFIGURED');
  }
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !signature) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(signature, 'utf8');
  return expectedBuffer.length === receivedBuffer.length && crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
};

const CAPTURE_EVENTS = new Set(['payment.captured', 'order.paid']);

const handleWebhook = async ({ rawBody, signature, eventIdHeader }) => {
  if (!verifyWebhookSignature(rawBody, signature)) {
    throw new AppError('Invalid webhook signature.', 400, 'INVALID_WEBHOOK_SIGNATURE');
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new AppError('Webhook body is not valid JSON.', 400, 'INVALID_JSON');
  }

  const paymentEntity = event?.payload?.payment?.entity || {};
  const orderEntity = event?.payload?.order?.entity || {};
  const eventType = String(event?.event || 'unknown');
  const orderId = paymentEntity.order_id || orderEntity.id || null;
  const paymentId = paymentEntity.id || null;
  // Razorpay sends a unique x-razorpay-event-id header per event. Fall back to
  // a hash of the signed body so a replay is still recognised.
  const eventId =
    eventIdHeader || `body_${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 40)}`;

  const recorded = await webhookEventModel.recordEvent({ eventId, eventType, orderId, paymentId });
  if (!recorded) {
    const previous = await webhookEventModel.getEvent(eventId);
    // Only finished events are short-circuited. An event left in 'received'
    // (process stopped mid-handling) or 'failed' is processed again; the
    // credit itself is idempotent.
    if (previous && ['processed', 'ignored'].includes(previous.processing_status)) {
      return { duplicate: true, eventId, status: previous.processing_status };
    }
  }

  const finish = async (status, errorMessage) => {
    await webhookEventModel.finishEvent(eventId, { status, errorMessage });
    return { duplicate: false, eventId, status };
  };

  if (!CAPTURE_EVENTS.has(eventType)) {
    if (eventType === 'payment.failed' && orderId) {
      const failedPurchase = await waterPurchaseModel.markPurchaseFailed(orderId);
      if (failedPurchase) realtimeService.notifyUser(failedPurchase.user_id, 'payment');
    }
    return finish('ignored');
  }

  if (!orderId || !paymentId) {
    return finish('ignored', 'Event has no order or payment ID.');
  }
  if (paymentEntity.status && paymentEntity.status !== 'captured') {
    return finish('ignored', `Payment status is ${paymentEntity.status}.`);
  }

  try {
    const purchase = await waterPurchaseModel.getPurchaseByOrderId(orderId);
    if (purchase) {
      await creditPurchase({
        orderId,
        paymentId,
        amountPaise: paymentEntity.amount,
        currency: paymentEntity.currency,
        source: 'webhook',
      });
      return finish('processed');
    }

    // Penalty payments are also confirmed by a signed webhook when Checkout's
    // browser callback never reaches the backend.
    const penaltyPayment = await paymentModel.getPaymentByOrderId(orderId);
    if (penaltyPayment) {
      // Required lazily to avoid a circular import through paymentService.
      const paymentService = require('./paymentService');
      await paymentService.processCapturedPayment({
        orderId,
        paymentId,
        amountPaise: paymentEntity.amount,
        currency: paymentEntity.currency,
        signatureVerified: true,
        source: 'webhook',
      });
      return finish('processed');
    }

    return finish('ignored', 'Order is not known to this backend.');
  } catch (error) {
    logger.error('Razorpay webhook processing failed.', { eventId, eventType, message: error.message });
    await finish('failed', error.message);
    // A business-rule rejection (amount mismatch, unknown penalty state) will
    // not succeed on retry, so acknowledge it. Unexpected errors are rethrown
    // so Razorpay retries the delivery.
    if (error instanceof AppError && error.statusCode < 500) {
      return { duplicate: false, eventId, status: 'failed', code: error.code };
    }
    throw error;
  }
};

module.exports = {
  parseLitres,
  amountForLitres,
  getOptions,
  createOrder,
  verifyPurchase,
  creditPurchase,
  listPurchases,
  handleWebhook,
  verifyWebhookSignature,
};

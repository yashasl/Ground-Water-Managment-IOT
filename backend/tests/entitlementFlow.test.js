// End-to-end backend flow on a real in-memory SQLite database built from
// database/schema.sql. Only the two external edges are replaced: the MQTT
// publish call (captured instead of sent) and the Razorpay HTTP client.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

process.env.FREE_ALLOWANCE_LITRES = '2';
process.env.ALLOWANCE_PERIOD = 'daily';
process.env.ALLOWANCE_TIMEZONE = 'Asia/Kolkata';
// Owner-decided price: INR 2 per litre (200 paise), whole litres, 1-500 L.
process.env.WATER_PRICE_PER_LITRE_PAISE = '200';
process.env.RAZORPAY_KEY_ID = 'rzp_test_flowtest';
process.env.RAZORPAY_KEY_SECRET = 'flow-test-key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'flow-test-webhook-secret';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const { executeScript, query } = require('../src/config/db');
const { config } = require('../src/config/env');
const razorpayConfig = require('../src/config/razorpay');
const mqttService = require('../src/services/mqttService');
const telemetryService = require('../src/services/telemetryService');
const entitlementService = require('../src/services/entitlementService');
const app = require('../src/app');

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEVICE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEVICE = 'GW-FLOW-T1';
const published = [];
const token = jwt.sign({ sub: USER_ID, role: 'user' }, config.jwtSecret, {
  algorithm: 'HS256',
  issuer: 'groundwater-management-system',
  expiresIn: '10m',
});

const auth = (req) => req.set('Authorization', `Bearer ${token}`);
const telemetry = (payload) => telemetryService.handleMessage(`groundwater/${DEVICE}/telemetry`, payload);
const lastCommand = () => published[published.length - 1]?.payload;
const entitlement = () => entitlementService.getEntitlement(USER_ID);

const signWebhook = (body) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');

const capturedEvent = ({ orderId, paymentId, amount }) =>
  JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'captured' },
      },
    },
  });

beforeAll(async () => {
  executeScript(fs.readFileSync(path.resolve(__dirname, '../../database/schema.sql'), 'utf8'));
  await query(
    `INSERT INTO users (id, name, email, password_hash, role, account_status)
     VALUES (?, 'Flow Test Household', 'flow@test.local', 'x', 'user', 'active')`,
    [USER_ID],
  );
  await query(
    `INSERT INTO devices (id, user_id, device_name, device_identifier) VALUES (?, ?, 'Flow meter', ?)`,
    [DEVICE_ID, USER_ID, DEVICE],
  );

  jest.spyOn(mqttService, 'publish').mockImplementation(async (topic, payload, options) => {
    published.push({ topic, payload, options });
  });
  jest.spyOn(razorpayConfig.client.orders, 'create').mockImplementation(async (body) => ({
    id: `order_flow_${published.length}_${Date.now()}`,
    amount: body.amount,
    currency: body.currency,
    status: 'created',
  }));
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe('2-litre free allowance, purchase and pump authorization', () => {
  let orderId;

  test('first reading inside the free allowance is stored and authorizes the pump', async () => {
    const result = await telemetry({ deviceId: DEVICE, eventId: 'flow-1', sequence: 1, deltaLitres: 1.5 });

    expect(result).toMatchObject({ accepted: true, duplicate: false });
    expect(published).toHaveLength(1);
    expect(published[0].topic).toBe(`groundwater/${DEVICE}/command`);
    expect(published[0].options.retain).toBe(false);
    expect(lastCommand()).toMatchObject({ deviceId: DEVICE, authorized: true, reason: 'WITHIN_FREE_ALLOWANCE' });
    expect(new Date(lastCommand().expiresAt).getTime()).toBeGreaterThan(Date.now());

    expect(await entitlement()).toMatchObject({ consumedLitres: 1.5, remainingFreeLitres: 0.5, exhausted: false });
  });

  test('a replayed QoS 1 message is stored once', async () => {
    const result = await telemetry({ deviceId: DEVICE, eventId: 'flow-1', sequence: 1, deltaLitres: 1.5 });

    expect(result).toMatchObject({ accepted: true, duplicate: true });
    expect((await entitlement()).consumedLitres).toBe(1.5);
    expect(published).toHaveLength(1);
  });

  test('a reading crossing 2 L is recorded in full and revokes the pump', async () => {
    await telemetry({ deviceId: DEVICE, eventId: 'flow-2', sequence: 2, deltaLitres: 0.75 });

    expect(await entitlement()).toMatchObject({
      consumedLitres: 2.25,
      remainingFreeLitres: 0,
      overdrawnLitres: 0.25,
      exhausted: true,
      reason: 'FREE_ALLOWANCE_EXHAUSTED',
    });
    expect(lastCommand()).toMatchObject({ authorized: false, reason: 'FREE_ALLOWANCE_EXHAUSTED' });
  });

  test('further readings while restricted do not spam duplicate revokes', async () => {
    const before = published.length;
    await telemetry({ deviceId: DEVICE, eventId: 'flow-3', sequence: 3, deltaLitres: 0.1 });
    expect(published).toHaveLength(before);
  });

  test('a CLAUDE.md status acknowledgement is recorded against the command', async () => {
    const commandId = lastCommand().commandId;
    await telemetryService.handleMessage(`groundwater/${DEVICE}/status`, {
      deviceId: DEVICE,
      status: 'online',
      pumpState: 'off',
      lastCommandId: commandId,
      acknowledged: true,
    });

    const result = await query('SELECT acknowledgement_status FROM pump_commands WHERE command_id = ?', [commandId]);
    expect(result.rows[0].acknowledgement_status).toBe('acknowledged');
  });

  test('the REST API reports the exhausted entitlement and the pump as restricted', async () => {
    const response = await auth(request(app).get('/api/water/entitlement')).expect(200);
    expect(response.body.data.entitlement).toMatchObject({ exhausted: true, freeAllowanceLitres: 2 });

    const dashboard = await auth(request(app).get('/api/dashboard/user')).expect(200);
    expect(dashboard.body.data.entitlement.exhausted).toBe(true);
    expect(dashboard.body.data.alerts.map((alert) => alert.id)).toContain('entitlement-exhausted');
    expect(dashboard.body.data.device.pumpStatus).toBe('restricted');
  });

  test('purchase options come from configuration (INR 2 per litre)', async () => {
    const response = await auth(request(app).get('/api/water-purchases/options')).expect(200);
    expect(response.body.data).toMatchObject({
      purchasesEnabled: true,
      pricing: { pricePerLitrePaise: 200, pricePerLitre: 2, minLitres: 1, maxLitres: 500, litreStep: 1 },
    });
  });

  test('order amount is litres x INR 2 and ignores any client-supplied price', async () => {
    const response = await auth(request(app).post('/api/water-purchases/orders'))
      .send({ litres: 5, amount: 1, pricePaise: 1, price: 0.01 })
      .expect(201);

    orderId = response.body.data.orderId;
    expect(response.body.data.order.amount).toBe(1000);
    expect(razorpayConfig.client.orders.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 1000 }));
    expect((await entitlement()).purchasedLitres).toBe(0);
  });

  test.each([
    ['empty', ''],
    ['missing', undefined],
    ['zero', 0],
    ['negative', -5],
    ['letters', '5abc'],
    ['exponent', '1e3'],
    ['too large', 501],
    ['decimal not allowed by the 1 L step', 2.5],
  ])('rejects %s litres', async (_label, litres) => {
    const before = (razorpayConfig.client.orders.create.mock.calls || []).length;
    const body = litres === undefined ? {} : { litres };
    const response = await auth(request(app).post('/api/water-purchases/orders')).send(body);
    expect([400, 422]).toContain(response.status);
    expect(razorpayConfig.client.orders.create.mock.calls.length).toBe(before);
  });

  test.each([[1, 200], [2, 400], [10, 2000], [20, 4000], [500, 100000]])(
    'charges %s L at %s paise',
    async (litres, paise) => {
      const response = await auth(request(app).post('/api/water-purchases/orders')).send({ litres }).expect(201);
      expect(response.body.data).toMatchObject({ litres, amountPaise: paise, pricePerLitrePaise: 200 });
      expect(response.body.data.purchase).toMatchObject({ status: 'created', pricePerLitrePaise: 200 });
    },
  );

  test('a webhook with a bad signature credits nothing', async () => {
    const body = capturedEvent({ orderId, paymentId: 'pay_flow_1', amount: 1000 });
    await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'not-a-valid-signature')
      .set('X-Razorpay-Event-Id', 'evt_bad')
      .send(body)
      .expect(400);
    expect((await entitlement()).purchasedLitres).toBe(0);
  });

  test('a webhook with a wrong amount credits nothing', async () => {
    const body = capturedEvent({ orderId, paymentId: 'pay_flow_1', amount: 100 });
    const response = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(body))
      .set('X-Razorpay-Event-Id', 'evt_wrong_amount')
      .send(body)
      .expect(200);
    expect(response.body.data).toMatchObject({ status: 'failed', code: 'AMOUNT_MISMATCH' });
    expect((await entitlement()).purchasedLitres).toBe(0);
  });

  test('a signed captured webhook credits the pack once and re-authorizes the pump', async () => {
    const body = capturedEvent({ orderId, paymentId: 'pay_flow_1', amount: 1000 });
    const response = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(body))
      .set('X-Razorpay-Event-Id', 'evt_captured_1')
      .send(body)
      .expect(200);

    expect(response.body.data).toMatchObject({ status: 'processed', duplicate: false });
    expect(await entitlement()).toMatchObject({
      purchasedLitres: 5,
      paidUsedLitres: 0.35,
      remainingPaidLitres: 4.65,
      totalAvailableLitres: 4.65,
      exhausted: false,
    });
    expect(lastCommand()).toMatchObject({ authorized: true, reason: 'WATER_PURCHASE_CONFIRMED' });
  });

  test('a replayed webhook does not credit water twice', async () => {
    const body = capturedEvent({ orderId, paymentId: 'pay_flow_1', amount: 1000 });
    const response = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(body))
      .set('X-Razorpay-Event-Id', 'evt_captured_1')
      .send(body)
      .expect(200);

    expect(response.body.data.duplicate).toBe(true);
    expect((await entitlement()).purchasedLitres).toBe(5);
  });

  test('a Checkout verify for the same order after the webhook does not credit twice', async () => {
    const signature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|pay_flow_1`)
      .digest('hex');

    const response = await auth(request(app).post('/api/water-purchases/verify'))
      .send({ order_id: orderId, payment_id: 'pay_flow_1', signature })
      .expect(200);

    expect(response.body.data).toMatchObject({ credited: false, alreadyProcessed: true });
    expect((await entitlement()).purchasedLitres).toBe(5);
  });

  test('a Checkout verify with a forged signature is refused', async () => {
    await auth(request(app).post('/api/water-purchases/verify'))
      .send({ order_id: orderId, payment_id: 'pay_flow_1', signature: 'forged' })
      .expect(400);
  });

  test('paid usage is tracked and the pump stops again when purchased water runs out', async () => {
    await telemetry({ deviceId: DEVICE, eventId: 'flow-4', sequence: 4, deltaLitres: 4.65 });

    expect(await entitlement()).toMatchObject({
      remainingPaidLitres: 0,
      exhausted: true,
      reason: 'TOTAL_WATER_BALANCE_EXHAUSTED',
    });
    expect(lastCommand()).toMatchObject({ authorized: false, reason: 'TOTAL_WATER_BALANCE_EXHAUSTED' });
    // Consumption is never reset by a payment.
    expect((await entitlement()).consumedLitres).toBe(7);
  });

  test('purchase history lists the credited purchase', async () => {
    const response = await auth(request(app).get('/api/water-purchases')).expect(200);
    const paid = response.body.data.purchases.filter((purchase) => purchase.status === 'paid');
    expect(paid).toEqual([
      expect.objectContaining({ litres: 5, amountPaise: 1000, pricePerLitrePaise: 200, creditSource: 'webhook' }),
    ]);
  });

  test('the webhook refuses every event when no webhook secret is configured', async () => {
    const saved = config.razorpay.webhookSecret;
    config.razorpay.webhookSecret = '';
    try {
      await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', 'anything')
        .send('{}')
        .expect(503);
    } finally {
      config.razorpay.webhookSecret = saved;
    }
  });
});

describe('Checkout verify path (the only credit path when no webhook secret is set)', () => {
  const newOrder = async () => {
    const response = await auth(request(app).post('/api/water-purchases/orders'))
      .send({ litres: 5 })
      .expect(201);
    return response.body.data.orderId;
  };
  const checkoutSignature = (orderId, paymentId) =>
    crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  const verify = (orderId, paymentId) =>
    auth(request(app).post('/api/water-purchases/verify')).send({
      order_id: orderId,
      payment_id: paymentId,
      signature: checkoutSignature(orderId, paymentId),
    });

  test('a failed payment is refused and credits nothing', async () => {
    const orderId = await newOrder();
    const before = (await entitlement()).purchasedLitres;
    jest.spyOn(razorpayConfig.client.payments, 'fetch').mockResolvedValueOnce({
      id: 'pay_failed', order_id: orderId, amount: 1000, currency: 'INR', status: 'failed',
    });

    const response = await verify(orderId, 'pay_failed').expect(409);
    expect(response.body.code).toBe('PAYMENT_NOT_CAPTURED');
    expect((await entitlement()).purchasedLitres).toBe(before);
  });

  test('an authorized payment for a wrong amount is not captured and credits nothing', async () => {
    const orderId = await newOrder();
    const before = (await entitlement()).purchasedLitres;
    jest.spyOn(razorpayConfig.client.payments, 'fetch').mockResolvedValueOnce({
      id: 'pay_wrong_amt', order_id: orderId, amount: 100, currency: 'INR', status: 'authorized',
    });
    const capture = jest.spyOn(razorpayConfig.client.payments, 'capture');

    await verify(orderId, 'pay_wrong_amt').expect(409);
    expect(capture).not.toHaveBeenCalled();
    expect((await entitlement()).purchasedLitres).toBe(before);
  });

  test('an authorized payment (manual-capture account) is captured by the backend and credited', async () => {
    const orderId = await newOrder();
    const before = (await entitlement()).purchasedLitres;
    jest.spyOn(razorpayConfig.client.payments, 'fetch').mockResolvedValueOnce({
      id: 'pay_manual_cap', order_id: orderId, amount: 1000, currency: 'INR', status: 'authorized',
    });
    const capture = jest.spyOn(razorpayConfig.client.payments, 'capture').mockResolvedValueOnce({
      id: 'pay_manual_cap', order_id: orderId, amount: 1000, currency: 'INR', status: 'captured',
    });

    const response = await verify(orderId, 'pay_manual_cap').expect(200);
    expect(capture).toHaveBeenCalledWith('pay_manual_cap', 1000, 'INR');
    expect(response.body.data).toMatchObject({ credited: true });
    expect((await entitlement()).purchasedLitres).toBe(before + 5);
  });

  test('a payment belonging to a different order is refused', async () => {
    const orderId = await newOrder();
    jest.spyOn(razorpayConfig.client.payments, 'fetch').mockResolvedValueOnce({
      id: 'pay_other', order_id: 'order_someone_else', amount: 1000, currency: 'INR', status: 'captured',
    });

    const response = await verify(orderId, 'pay_other').expect(400);
    expect(response.body.code).toBe('PAYMENT_ORDER_MISMATCH');
  });

  test('a captured payment is credited once and a repeated verify does not credit again', async () => {
    const orderId = await newOrder();
    const before = (await entitlement()).purchasedLitres;
    jest.spyOn(razorpayConfig.client.payments, 'fetch').mockResolvedValue({
      id: 'pay_checkout_ok', order_id: orderId, amount: 1000, currency: 'INR', status: 'captured',
    });

    const first = await verify(orderId, 'pay_checkout_ok').expect(200);
    expect(first.body.data).toMatchObject({ credited: true, purchase: { status: 'paid', creditSource: 'checkout' } });
    expect((await entitlement()).purchasedLitres).toBe(before + 5);
    expect(lastCommand()).toMatchObject({ authorized: true, reason: 'WATER_PURCHASE_CONFIRMED' });

    const second = await verify(orderId, 'pay_checkout_ok').expect(200);
    expect(second.body.data).toMatchObject({ credited: false, alreadyProcessed: true });
    expect((await entitlement()).purchasedLitres).toBe(before + 5);
  });
});

describe('live dashboard notifications', () => {
  test('a credited payment and a new reading notify only the owning household', async () => {
    const realtimeService = require('../src/services/realtimeService');
    const spy = jest.spyOn(realtimeService, 'notifyUser');

    const order = await auth(request(app).post('/api/water-purchases/orders')).send({ litres: 3 }).expect(201);
    const body = capturedEvent({ orderId: order.body.data.orderId, paymentId: 'pay_notify_1', amount: 600 });
    await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(body))
      .set('X-Razorpay-Event-Id', 'evt_notify_1')
      .send(body)
      .expect(200);
    await telemetry({ deviceId: DEVICE, eventId: 'notify-reading-1', deltaLitres: 0.1 });

    expect(spy).toHaveBeenCalledWith(USER_ID, 'payment');
    expect(spy).toHaveBeenCalledWith(USER_ID, 'reading');
    // No 'pump' event here: water is still available and a current pump-ON
    // command exists, so no new command is sent (no repeated commands).
    expect(spy.mock.calls.every(([userId]) => userId === USER_ID)).toBe(true);
    spy.mockRestore();
  });
});

describe('cumulative-only telemetry', () => {
  test('adds the difference between totals, never the total itself, and handles a counter reset', async () => {
    const before = (await entitlement()).consumedLitres;
    const send = (eventId, totalLitres) =>
      telemetryService.handleMessage(`groundwater/${DEVICE}/telemetry`, { deviceId: DEVICE, eventId, totalLitres });

    await send('cum-1', 100); // baseline, adds 0
    await send('cum-2', 100.5); // +0.5
    await send('cum-3', 0.2); // reboot reset, +0.2

    const after = (await entitlement()).consumedLitres;
    expect(Math.round((after - before) * 1000) / 1000).toBe(0.7);
  });
});

describe('daily allowance period', () => {
  test('the period window follows the configured timezone (Asia/Kolkata)', () => {
    const window = entitlementService.getPeriodWindow(
      { period: 'daily', timezone: 'Asia/Kolkata' },
      new Date('2026-12-06T20:00:00.000Z'),
    );
    expect(window).toMatchObject({
      key: '2026-12-07',
      start: '2026-12-06T18:30:00.000Z',
      end: '2026-12-07T18:30:00.000Z',
    });
  });

  test('the monitor sweep re-authorizes an exhausted household when the next day starts', async () => {
    const pumpAuthorizationService = require('../src/services/pumpAuthorizationService');
    const userId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const deviceId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    await query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Rollover Household', 'roll@test.local', 'x', 'user')`,
      [userId],
    );
    await query(
      `INSERT INTO devices (id, user_id, device_name, device_identifier) VALUES (?, ?, 'Meter 3', 'GW-FLOW-T3')`,
      [deviceId, userId],
    );
    await telemetryService.handleMessage('groundwater/GW-FLOW-T3/telemetry', {
      deviceId: 'GW-FLOW-T3', eventId: 'roll-1', deltaLitres: 2.5,
    });
    expect(lastCommand()).toMatchObject({ deviceId: 'GW-FLOW-T3', authorized: false, reason: 'FREE_ALLOWANCE_EXHAUSTED' });

    // Same day: still exhausted, nothing new is published.
    const before = published.length;
    await pumpAuthorizationService.reevaluateAutomaticallyRevokedHouseholds();
    expect(published).toHaveLength(before);

    // Next day in Asia/Kolkata: the free 2 L is available again. The
    // 0.5 L overdraft stays on record as paid usage.
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const restored = await pumpAuthorizationService.reevaluateAutomaticallyRevokedHouseholds({ now: tomorrow });
    expect(restored.map((entry) => entry.userId)).toContain(userId);
    expect(lastCommand()).toMatchObject({ deviceId: 'GW-FLOW-T3', authorized: true, reason: 'WITHIN_FREE_ALLOWANCE' });
  });

  test('yesterday’s usage does not reduce today’s free allowance', async () => {
    const otherUser = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const otherDevice = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Second Household', 'second@test.local', 'x', 'user')`,
      [otherUser],
    );
    await query(
      `INSERT INTO devices (id, user_id, device_name, device_identifier) VALUES (?, ?, 'Meter 2', 'GW-FLOW-T2')`,
      [otherDevice, otherUser],
    );
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    await query(
      `INSERT INTO water_readings (device_id, user_id, event_id, delta_litres, received_at) VALUES (?, ?, 'old-1', 3, ?)`,
      [otherDevice, otherUser, twoDaysAgo],
    );

    const result = await entitlementService.getEntitlement(otherUser);
    expect(result).toMatchObject({
      consumedLitres: 0,
      remainingFreeLitres: 2,
      paidUsedLitres: 1,
      overdrawnLitres: 1,
      exhausted: false,
    });
  });
});

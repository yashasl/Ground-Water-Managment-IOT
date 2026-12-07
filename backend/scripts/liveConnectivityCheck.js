/* eslint-disable no-console */
// Live connectivity check: real MQTT broker + real Razorpay test API + the
// real backend (HTTP, SQLite, MQTT worker) + the built frontend bundle.
//
//   npm run check:live
//
// Isolation, so nothing touches your dev setup or other people's topics:
// - SQLite: a temporary copy of backend/data, deleted afterwards.
// - MQTT: random topic prefix and client IDs (no real household identifiers
//   are sent to the public broker).
// - HTTP: random free port.
// - If RAZORPAY_WEBHOOK_SECRET is blank, a temporary test-only
//   values are used inside this process only. They are not written anywhere.
//
// Not covered (needs people/hardware): a real ESP32/relay/pump, a real
// Checkout payment, and real webhook delivery from Razorpay to a public URL.
// The ESP32 is simulated by an MQTT client below; the webhook is a locally
// signed payment.captured event for a real Razorpay test order.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

const backendRoot = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true });

const runId = crypto.randomBytes(4).toString('hex');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-live-'));
const tempDb = path.join(tempDir, 'live.sqlite');
const sourceDb = path.resolve(backendRoot, process.env.DATABASE_PATH || './data/groundwater.sqlite');

const usedTemporaryWebhookSecret = !String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

process.env.NODE_ENV = 'development';
process.env.LOG_LEVEL = process.env.LIVE_CHECK_LOG_LEVEL || 'warn';
process.env.DATABASE_PATH = tempDb;
process.env.MQTT_TOPIC_PREFIX = `gwcheck-${runId}`;
process.env.MQTT_CLIENT_ID = `gw-live-backend-${runId}`;
process.env.FREE_ALLOWANCE_LITRES = '2';
process.env.ENTITLEMENT_TRACKING_START = '';
if (usedTemporaryWebhookSecret) {
  process.env.RAZORPAY_WEBHOOK_SECRET = crypto.randomBytes(24).toString('hex');
}

const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const skip = (name, detail) => {
  results.push({ name, ok: null, detail });
  console.log(`SKIP  ${name}  (${detail})`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitFor = async (predicate, timeoutMs = 20000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await predicate();
    if (value) return value;
    await sleep(250);
  }
  return null;
};

const main = async () => {
  if (!fs.existsSync(sourceDb)) {
    throw new Error(`Database not found at ${sourceDb}. Run "npm run db:setup" first.`);
  }
  fs.copyFileSync(sourceDb, tempDb);
  console.log(`Run ${runId}: temporary database copy, topic prefix gwcheck-${runId}.`);

  // Apply any pending migrations to the copy only.
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'migrateDb.js')], {
    env: process.env,
    stdio: 'ignore',
  });

  const mqtt = require('mqtt');
  const { config } = require('../src/config/env');
  const { query, testConnection, closePool } = require('../src/config/db');
  const app = require('../src/app');
  const mqttIngestionService = require('../src/services/mqttIngestionService');
  const mqttService = require('../src/services/mqttService');

  await testConnection();
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, route, { token, body, headers = {} } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    let json = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    return { status: response.status, json, headers: response.headers };
  };

  let device = null;
  try {
    // 1. HTTP + SQLite
    const health = await api('GET', '/health');
    record('Backend HTTP /health', health.status === 200);

    const email = `live-check-${runId}@example.test`;
    const registered = await api('POST', '/api/auth/register', {
      body: { name: 'Live Check Household', email, password: `Check-${runId}-Pass1!`, phone: '9000000000' },
    });
    const token = registered.json?.data?.token;
    record('Register + JWT via REST (SQLite write)', registered.status === 201 && Boolean(token), `HTTP ${registered.status}`);
    if (!token) {
      throw new Error(`Registration failed: ${registered.json?.message || registered.status}`);
    }
    const userId = registered.json.data.user.id;

    const deviceIdentifier = `CHK-${runId}`;
    await query(`INSERT INTO devices (user_id, device_name, device_identifier) VALUES (?, 'Live check meter', ?)`, [
      userId,
      deviceIdentifier,
    ]);
    device = deviceIdentifier;

    const cors = await api('GET', '/health', { headers: { Origin: 'http://localhost:5173' } });
    record(
      'CORS allows the Vite dev origin',
      cors.headers.get('access-control-allow-origin') === 'http://localhost:5173',
    );

    // 2. MQTT broker
    if (!config.mqtt.brokerUrl) {
      skip('MQTT checks', 'MQTT_HOST is blank');
    } else {
      await mqttIngestionService.start();
      const connected = await waitFor(() => mqttService.isConnected(), 20000);
      record(`Backend connected to ${config.mqtt.brokerUrl}`, Boolean(connected));
      await sleep(1500); // let the subscriptions settle

      const prefix = config.mqtt.topicPrefix;
      const esp32 = await mqtt.connectAsync(config.mqtt.brokerUrl, {
        clientId: `gw-live-esp32-sim-${runId}`,
        protocolVersion: 4,
        clean: true,
        connectTimeout: 15000,
        reconnectPeriod: 0,
      });
      const commands = [];
      esp32.on('message', (topic, message) => {
        try {
          commands.push(JSON.parse(message.toString('utf8')));
        } catch {
          // ignore non-JSON
        }
      });
      await esp32.subscribeAsync(`${prefix}/${deviceIdentifier}/command`, { qos: 1 });
      record('Simulated ESP32 connected and subscribed to its command topic', esp32.connected);

      const publish = (channel, payload) =>
        esp32.publishAsync(`${prefix}/${deviceIdentifier}/${channel}`, JSON.stringify(payload), { qos: 1, retain: false });
      const waitForCommand = (predicate) => waitFor(() => commands.find(predicate), 20000);

      await publish('status', { deviceId: deviceIdentifier, status: 'online', pumpState: 'off' });
      const firstGrant = await waitForCommand((command) => command.authorized === true);
      record(
        'Device online -> backend publishes a time-limited authorization over the broker',
        Boolean(firstGrant) && new Date(firstGrant.expiresAt).getTime() > Date.now(),
        firstGrant ? firstGrant.reason : 'no command received',
      );

      if (firstGrant) {
        await publish('status', {
          deviceId: deviceIdentifier,
          status: 'online',
          pumpState: 'on',
          lastCommandId: firstGrant.commandId,
          acknowledged: true,
        });
        const acked = await waitFor(async () => {
          const row = await query('SELECT acknowledgement_status FROM pump_commands WHERE command_id = ?', [
            firstGrant.commandId,
          ]);
          return row.rows[0]?.acknowledgement_status === 'acknowledged';
        });
        record('Device acknowledgement over the broker is recorded in SQLite', Boolean(acked));
      }

      // Live dashboard stream (SSE) for this household.
      const ticket = (await api('POST', '/api/events/ticket', { token })).json?.data?.ticket;
      const liveEvents = [];
      const liveAbort = new AbortController();
      const liveResponse = await fetch(`${base}/api/events?ticket=${ticket}`, { signal: liveAbort.signal });
      (async () => {
        const reader = liveResponse.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let index;
            while ((index = buffer.indexOf('\n\n')) >= 0) {
              const block = buffer.slice(0, index);
              buffer = buffer.slice(index + 2);
              const event = /event: (\S+)/.exec(block)?.[1];
              const data = /data: (.*)/.exec(block)?.[1];
              if (event) liveEvents.push({ event, data: data ? JSON.parse(data) : null });
            }
          }
        } catch {
          /* aborted */
        }
      })();
      record('Live update stream opened with a single-use ticket', liveResponse.status === 200);

      const reading = { deviceId: deviceIdentifier, eventId: `chk-${runId}-1`, sequence: 1, deltaLitres: 1.5 };
      await publish('telemetry', reading);
      await publish('telemetry', reading); // QoS 1 style duplicate
      const stored = await waitFor(async () => {
        const rows = await query('SELECT COUNT(*) AS n FROM water_readings WHERE event_id = ?', [reading.eventId]);
        return Number(rows.rows[0].n) >= 1 ? rows : null;
      });
      await sleep(1500);
      const count = await query('SELECT COUNT(*) AS n FROM water_readings WHERE event_id = ?', [reading.eventId]);
      record('Telemetry over the broker stored exactly once (duplicate ignored)', Boolean(stored) && Number(count.rows[0].n) === 1);
      const liveReading = await waitFor(() => liveEvents.find((e) => e.event === 'update' && e.data?.types?.includes('reading')), 5000);
      record('Dashboard live stream received the reading event (no refresh needed)', Boolean(liveReading), liveReading ? liveReading.data.types.join(',') : 'no event');
      liveAbort.abort();

      await publish('telemetry', { deviceId: deviceIdentifier, eventId: `chk-${runId}-2`, sequence: 2, deltaLitres: 0.75 });
      const revoke = await waitForCommand((command) => command.authorized === false);
      record(
        'Crossing the 2 L free allowance -> revoke published over the broker',
        revoke?.reason === 'FREE_ALLOWANCE_EXHAUSTED',
        revoke ? revoke.reason : 'no revoke received',
      );

      const entitlement = await api('GET', '/api/water/entitlement', { token });
      const ent = entitlement.json?.data?.entitlement;
      record(
        'REST entitlement shows 2.25 L used and delivery stopped',
        ent?.consumedLitres === 2.25 && ent?.exhausted === true,
        ent ? `used ${ent.consumedLitres} L, free left ${ent.remainingFreeLitres} L` : `HTTP ${entitlement.status}`,
      );

      const dashboard = await api('GET', '/api/dashboard/user', { token });
      record('REST user dashboard loads with entitlement + pump status', dashboard.status === 200 && Boolean(dashboard.json?.data?.entitlement), `pump ${dashboard.json?.data?.device?.pumpStatus}`);

      // 3. Razorpay
      const options = await api('GET', '/api/water-purchases/options', { token });
      if (!options.json?.data?.razorpayConfigured) {
        skip('Razorpay checks', 'RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET are blank');
      } else {
        const buyLitres = 5;
        const order = await api('POST', '/api/water-purchases/orders', { token, body: { litres: buyLitres } });
        record(
          'Order amount computed by the backend from litres x price',
          order.json?.data?.amountPaise === buyLitres * options.json.data.pricing.pricePerLitrePaise,
          `${buyLitres} L = ${order.json?.data?.amountPaise} paise`,
        );
        const orderId = order.json?.data?.orderId;
        record('Real Razorpay TEST order created by the backend', order.status === 201 && /^order_/.test(orderId || ''), order.status === 201 ? `mode ${order.json.data.mode}` : order.json?.message);

        if (orderId) {
          const amount = order.json.data.order.amount;
          const paymentId = `pay_livecheck${runId}`;
          const body = JSON.stringify({
            event: 'payment.captured',
            payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'captured' } } },
          });
          const signature = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
          const headers = { 'X-Razorpay-Signature': signature, 'X-Razorpay-Event-Id': `evt_live_${runId}` };

          const before = commands.length;
          const hook = await api('POST', '/api/payments/webhook', { body, headers });
          record('Signed payment.captured webhook accepted and processed', hook.status === 200 && hook.json?.data?.status === 'processed', `HTTP ${hook.status}`);

          const replay = await api('POST', '/api/payments/webhook', { body, headers });
          const after = await api('GET', '/api/water/entitlement', { token });
          record(
            'Webhook replay does not credit water twice',
            replay.json?.data?.duplicate === true && after.json?.data?.entitlement?.purchasedLitres === buyLitres,
            `purchased ${after.json?.data?.entitlement?.purchasedLitres} L`,
          );

          const regrant = await waitFor(() => commands.slice(before).find((command) => command.authorized === true));
          record(
            'Verified purchase -> authorization published over the broker',
            regrant?.reason === 'WATER_PURCHASE_CONFIRMED',
            regrant ? regrant.reason : 'no command received',
          );

          const forged = await api('POST', '/api/payments/webhook', {
            body,
            headers: { 'X-Razorpay-Signature': 'forged', 'X-Razorpay-Event-Id': `evt_forged_${runId}` },
          });
          record('Forged webhook signature rejected', forged.status === 400);
        }
      }

      await esp32.endAsync();
    }

    // 4. Frontend bundle does not contain backend secrets
    const distDir = path.resolve(backendRoot, '../frontend/dist/assets');
    if (!fs.existsSync(distDir)) {
      skip('Frontend bundle secret scan', 'run "npm run build" in frontend first');
    } else {
      const secrets = [process.env.RAZORPAY_KEY_SECRET, process.env.JWT_SECRET].filter((value) => value && value.length >= 8);
      const bundle = fs.readdirSync(distDir).map((file) => fs.readFileSync(path.join(distDir, file), 'utf8')).join('\n');
      record('Frontend bundle contains no backend secrets', secrets.every((secret) => !bundle.includes(secret)));
    }
  } finally {
    await mqttIngestionService.stop().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
    await closePool();
  }
};

main()
  .catch((error) => {
    record('Live check aborted', false, error.message);
  })
  .finally(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // best effort
    }
    const failed = results.filter((result) => result.ok === false).length;
    const passed = results.filter((result) => result.ok === true).length;
    const skipped = results.filter((result) => result.ok === null).length;
    console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped.`);
    if (usedTemporaryWebhookSecret) console.log('Note: RAZORPAY_WEBHOOK_SECRET is blank in .env; a random secret was used for this run only.');
    process.exit(failed > 0 ? 1 : 0);
  });

const path = require('path');
const dotenv = require('dotenv');

// Opt-in only. These tests exercise external services and read Razorpay
// credentials from backend/.env. They are skipped in normal CI runs. Run with
// RUN_CREDENTIAL_INTEGRATION_TESTS=true.
const enabled = process.env.RUN_CREDENTIAL_INTEGRATION_TESTS === 'true';
const describeCredential = enabled ? describe : describe.skip;

if (enabled) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true, quiet: true });
}

describeCredential('opt-in integration checks', () => {
  jest.setTimeout(30000);

  test('Razorpay test credentials can create a test order', async () => {
    const Razorpay = require('razorpay');
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    expect(keyId).toMatch(/^rzp_test_/);
    expect(keySecret).toBeTruthy();
    expect(process.env.RAZORPAY_ALLOW_LIVE).not.toBe('true');

    const client = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const order = await client.orders.create({
      amount: 100,
      currency: 'INR',
      receipt: `credential_check_${Date.now()}`.slice(0, 40),
      notes: { purpose: 'credential-integration-check' },
    });

    expect(order.id).toMatch(/^order_/);
    expect(order.amount).toBe(100);
  });

  test('the configured MQTT broker accepts an unauthenticated connection', async () => {
    const mqtt = require('mqtt');
    const { config } = require('../../src/config/env');

    expect(config.mqtt.brokerUrl).toMatch(/^mqtt:\/\//);

    const client = await mqtt.connectAsync(config.mqtt.brokerUrl, {
      clientId: `groundwater-credential-check-${Date.now()}`,
      protocolVersion: 4,
      clean: true,
      connectTimeout: 15000,
      reconnectPeriod: 0,
    });

    expect(client.connected).toBe(true);
    await client.endAsync();
  });
});

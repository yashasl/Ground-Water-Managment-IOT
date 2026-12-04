/* eslint-disable no-undef */
// Deterministic test configuration. Real credentials are only loaded by the
// opt-in credential/hardware suites in tests/integration and tests/hardware.
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = ':memory:';
process.env.JWT_SECRET = 'test-only-jwt-secret-not-for-production';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_LEVEL = 'error';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_CURRENCY = 'INR';
process.env.RAZORPAY_ALLOW_LIVE = 'false';
process.env.MQTT_HOST = '';
process.env.MQTT_PORT = '1883';
process.env.MQTT_CLIENT_ID = 'groundwater-test';
process.env.MQTT_TOPIC_PREFIX = 'groundwater';
process.env.MQTT_QOS = '1';
process.env.PUMP_COMMAND_TTL_SECONDS = '604800';
process.env.DEVICE_OFFLINE_THRESHOLD_SECONDS = '300';

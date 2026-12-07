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
// Prepaid entitlement settings are pinned so a developer's backend/.env
// (for example ENTITLEMENT_TRACKING_START) cannot change test results.
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.FREE_ALLOWANCE_LITRES = '2';
process.env.ALLOWANCE_PERIOD = 'daily';
process.env.ALLOWANCE_TIMEZONE = 'Asia/Kolkata';
process.env.ENTITLEMENT_ENFORCEMENT = 'true';
process.env.ENTITLEMENT_TRACKING_START = '';
process.env.WATER_PACKS = '';
process.env.WATER_PRICE_PER_LITRE_PAISE = '200';
process.env.WATER_PURCHASE_MIN_LITRES = '1';
process.env.WATER_PURCHASE_MAX_LITRES = '500';
process.env.WATER_PURCHASE_LITRE_STEP = '1';
process.env.MAX_READING_DELTA_LITRES = '1000';

const { body } = require('express-validator');
const { validationResult } = require('express-validator');
const { createDeviceValidation, pumpCommandValidation } = require('../../src/validators/deviceValidator');

const runValidation = async (validations, data) => {
  const req = { body: data };
  await Promise.all(validations.map((validation) => validation.run(req)));
  return validationResult(req);
};

test('validates a valid device creation payload', async () => {
  const result = await runValidation(createDeviceValidation, {
    device_name: 'GW001 household meter',
    device_identifier: 'GW001',
    mqtt_client_id: 'gw001-mqtt',
    user_id: '22222222-2222-4222-8222-222222222222',
  });
  expect(result.isEmpty()).toBe(true);
});

test('requires a household user for device registration', async () => {
  const result = await runValidation(createDeviceValidation, {
    device_name: 'GW001 household meter',
    device_identifier: 'GW001',
  });
  expect(result.isEmpty()).toBe(false);
  expect(result.array().map((error) => error.path)).toContain('user_id');
});

test('rejects invalid device identifier', async () => {
  const result = await runValidation(createDeviceValidation, {
    device_name: 'GW',
    device_identifier: 'bad identifier!',
  });
  expect(result.isEmpty()).toBe(false);
  expect(result.array().map((error) => error.path)).toEqual(
    expect.arrayContaining(['device_identifier']),
  );
});

test('validates pump command payload', async () => {
  const result = await runValidation(pumpCommandValidation, {
    reason: 'Penalty paid, restoring supply.',
    expires_at: '2026-12-10T10:00:00Z',
  });
  expect(result.isEmpty()).toBe(true);
});

test('rejects empty pump command reason', async () => {
  const result = await runValidation(pumpCommandValidation, { reason: '   ' });
  expect(result.isEmpty()).toBe(false);
});

jest.mock('../../src/models/deviceModel', () => ({
  getDeviceById: jest.fn(),
  listDevicesByUser: jest.fn(),
}));

jest.mock('../../src/models/penaltyModel', () => ({
  countUnpaidPenalties: jest.fn(),
}));

jest.mock('../../src/models/pumpCommandModel', () => ({
  getLatestCommandByDevice: jest.fn(),
}));

jest.mock('../../src/services/entitlementService', () => ({
  EXHAUSTED_REASONS: ['FREE_ALLOWANCE_EXHAUSTED', 'TOTAL_WATER_BALANCE_EXHAUSTED', 'PAID_ENTITLEMENT_EXHAUSTED'],
  getEntitlement: jest.fn(),
}));

jest.mock('../../src/services/pumpControlService', () => ({
  authorizePump: jest.fn(),
  revokePump: jest.fn(),
}));

const deviceModel = require('../../src/models/deviceModel');
const penaltyModel = require('../../src/models/penaltyModel');
const pumpCommandModel = require('../../src/models/pumpCommandModel');
const pumpControlService = require('../../src/services/pumpControlService');
const entitlementService = require('../../src/services/entitlementService');
const pumpAuthorizationService = require('../../src/services/pumpAuthorizationService');

const device = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  device_identifier: 'GW-ESP32-001',
  pump_state: 'unknown',
};

const available = { exhausted: false, reason: 'WITHIN_FREE_ALLOWANCE', remainingFreeLitres: 1.5 };
const exhausted = { exhausted: true, reason: 'FREE_ALLOWANCE_EXHAUSTED', remainingFreeLitres: 0 };

beforeEach(() => {
  entitlementService.getEntitlement.mockResolvedValue(available);
  deviceModel.getDeviceById.mockResolvedValue(device);
  deviceModel.listDevicesByUser.mockResolvedValue([device]);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue(null);
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 0, amount: 0 });
  pumpControlService.authorizePump.mockResolvedValue({
    command_id: 'pump_command_auth',
    authorized: true,
    device_id: device.id,
  });
  pumpControlService.revokePump.mockResolvedValue({
    command_id: 'pump_command_revoke',
    authorized: false,
    device_id: device.id,
  });
});

test('authorizes all household devices only after all penalties are cleared', async () => {
  const result = await pumpAuthorizationService.evaluateAfterPayment(device.user_id);

  expect(result).toMatchObject({ restricted: false, authorized: true, pumpStatus: 'allowed' });
  expect(pumpControlService.authorizePump).toHaveBeenCalledWith({
    deviceId: device.id,
    reason: 'PAYMENT_CONFIRMED',
    expiresAt: expect.any(String),
  });
  expect(pumpControlService.revokePump).not.toHaveBeenCalled();
});

test('revokes all household devices while any penalty remains unpaid', async () => {
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 2, amount: 140 });

  const result = await pumpAuthorizationService.evaluateAfterPayment(device.user_id);

  expect(result).toMatchObject({ restricted: true, authorized: false, pumpStatus: 'restricted' });
  expect(pumpControlService.revokePump).toHaveBeenCalledWith({
    deviceId: device.id,
    reason: 'OUTSTANDING_PENALTY',
    expiresAt: expect.any(String),
  });
  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
});

test('does not re-restrict a household after a paid penalty when telemetry still exceeds allowance', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'current-id',
    authorized: true,
    reason: 'PAYMENT_CONFIRMED',
    acknowledgement_status: 'acknowledged',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    excessLitres: 900,
    hasUnpaidPenalty: false,
  });

  expect(result).toMatchObject({ restricted: false, pumpStatus: 'unchanged' });
  expect(pumpControlService.revokePump).not.toHaveBeenCalled();
});

test('revokes the pump after telemetry when an unpaid penalty exists', async () => {
  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    excessLitres: 900,
    hasUnpaidPenalty: true,
  });

  expect(result).toMatchObject({ restricted: true, pumpStatus: 'restricted' });
  expect(pumpControlService.revokePump).toHaveBeenCalled();
});

test('renews a lapsed authorization when no penalty is unpaid', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'lapsed-id',
    authorized: true,
    reason: 'PAYMENT_CONFIRMED',
    acknowledgement_status: 'acknowledged',
    expires_at: new Date(Date.now() - 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    hasUnpaidPenalty: false,
  });

  expect(pumpControlService.authorizePump).toHaveBeenCalledWith({
    deviceId: device.id,
    reason: 'AUTO_RENEWED',
    expiresAt: expect.any(String),
  });
  expect(result).toMatchObject({ restricted: false, authorized: true, pumpStatus: 'allowed' });
});

test('does not auto-renew a lapsed administrative revocation', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'revoked-id',
    authorized: false,
    reason: 'ADMIN_REVOKED',
    acknowledgement_status: 'acknowledged',
    expires_at: new Date(Date.now() - 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    hasUnpaidPenalty: false,
  });

  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
  expect(result).toMatchObject({ restricted: false, authorized: null, pumpStatus: 'unchanged' });
});

test('does not duplicate an unexpired current command', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'latest-id',
    authorized: true,
    reason: 'PAYMENT_CONFIRMED',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterPayment(device.user_id);

  expect(result.commands[0]).toMatchObject({ skipped: true, command: { id: 'latest-id' } });
  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
});

test('reports unknown pump access when there is no command or observed state', async () => {
  const result = await pumpAuthorizationService.getPumpStatusForUser(device.user_id);

  expect(result.status).toBe('unknown');
  expect(result.devices[0]).toMatchObject({ status: 'unknown', commandId: null });
});

test('reports restricted pump access after a device fails the latest command', async () => {
  deviceModel.listDevicesByUser.mockResolvedValue([{ ...device, pump_state: 'allowed' }]);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'failed-id',
    command_id: 'pump_failed',
    authorized: true,
    reason: 'PAYMENT_CONFIRMED',
    acknowledgement_status: 'failed',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.getPumpStatusForUser(device.user_id);

  expect(result.status).toBe('restricted');
  expect(result.devices[0]).toMatchObject({
    status: 'restricted',
    reason: 'ACKNOWLEDGEMENT_FAILED',
  });
});

test('reissues an authorization after the latest command has expired', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'expired-id',
    authorized: true,
    reason: 'PAYMENT_CONFIRMED',
    expires_at: new Date(Date.now() - 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterPayment(device.user_id);

  expect(pumpControlService.authorizePump).toHaveBeenCalled();
});

test('blocks an administrator authorization while a penalty is unpaid', async () => {
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 1, amount: 70 });

  await expect(
    pumpAuthorizationService.authorizeDevicePump({
      deviceId: device.id,
      reason: 'ADMIN_OVERRIDE',
    }),
  ).rejects.toMatchObject({ code: 'PUMP_RESTRICTED', statusCode: 409 });

  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
});

// ---- Prepaid water entitlement (CLAUDE.md section 6) -----------------------

test('authorizes a never-commanded device while free water remains', async () => {
  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    hasUnpaidPenalty: false,
  });

  expect(pumpControlService.authorizePump).toHaveBeenCalledWith({
    deviceId: device.id,
    reason: 'WITHIN_FREE_ALLOWANCE',
    expiresAt: expect.any(String),
  });
  expect(result).toMatchObject({ restricted: false, pumpStatus: 'allowed' });
});

test('revokes the pump when the free allowance is exhausted', async () => {
  entitlementService.getEntitlement.mockResolvedValue(exhausted);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'auth-id',
    authorized: true,
    reason: 'WITHIN_FREE_ALLOWANCE',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    hasUnpaidPenalty: false,
  });

  expect(pumpControlService.revokePump).toHaveBeenCalledWith({
    deviceId: device.id,
    reason: 'FREE_ALLOWANCE_EXHAUSTED',
    expiresAt: expect.any(String),
  });
  expect(result).toMatchObject({ restricted: true, pumpStatus: 'restricted' });
});

test('keeps an existing administrative revoke instead of overwriting its reason', async () => {
  entitlementService.getEntitlement.mockResolvedValue(exhausted);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'admin-revoke',
    authorized: false,
    reason: 'Pump revoked by administrator.',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, {
    hasUnpaidPenalty: false,
  });

  expect(pumpControlService.revokePump).not.toHaveBeenCalled();
  expect(result.commands[0]).toMatchObject({ skipped: true });
});

test('a water purchase lifts an entitlement revoke but never an administrative revoke', async () => {
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 0, amount: 0 });
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'exhausted-revoke',
    authorized: false,
    reason: 'FREE_ALLOWANCE_EXHAUSTED',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterWaterPurchase(device.user_id);
  expect(pumpControlService.authorizePump).toHaveBeenCalledWith(
    expect.objectContaining({ reason: 'WATER_PURCHASE_CONFIRMED' }),
  );

  pumpControlService.authorizePump.mockClear();
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'admin-revoke',
    authorized: false,
    reason: 'Pump revoked by administrator.',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterWaterPurchase(device.user_id);
  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
});

test('a water purchase does not lift an unpaid-penalty restriction', async () => {
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 1, amount: 70 });

  const result = await pumpAuthorizationService.evaluateAfterWaterPurchase(device.user_id);

  expect(result).toMatchObject({ restricted: true });
  expect(pumpControlService.authorizePump).not.toHaveBeenCalled();
});

test('blocks an administrator authorization while the entitlement is exhausted', async () => {
  entitlementService.getEntitlement.mockResolvedValue(exhausted);

  await expect(
    pumpAuthorizationService.authorizeDevicePump({ deviceId: device.id, reason: 'ADMIN_OVERRIDE' }),
  ).rejects.toMatchObject({ code: 'PUMP_RESTRICTED', statusCode: 409 });
});

test('a penalty payment while water is exhausted keeps an administrative revoke', async () => {
  entitlementService.getEntitlement.mockResolvedValue(exhausted);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'admin-revoke',
    authorized: false,
    reason: 'Pump revoked by administrator.',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  const result = await pumpAuthorizationService.evaluateAfterPayment(device.user_id);

  expect(result).toMatchObject({ restricted: true, reason: 'FREE_ALLOWANCE_EXHAUSTED' });
  expect(pumpControlService.revokePump).not.toHaveBeenCalled();
  expect(result.commands[0]).toMatchObject({ skipped: true, command: { id: 'admin-revoke' } });
});

test('a stale penalty revoke is lifted once the penalty is cleared and water is available', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'penalty-revoke',
    authorized: false,
    reason: 'OUTSTANDING_PENALTY',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterWaterPurchase(device.user_id);

  expect(pumpControlService.authorizePump).toHaveBeenCalledWith(
    expect.objectContaining({ reason: 'WATER_PURCHASE_CONFIRMED' }),
  );
});

test('a legacy PAID_ENTITLEMENT_EXHAUSTED revoke is still lifted once water is available', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'legacy-revoke',
    authorized: false,
    reason: 'PAID_ENTITLEMENT_EXHAUSTED',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterWaterPurchase(device.user_id);

  expect(pumpControlService.authorizePump).toHaveBeenCalledWith(
    expect.objectContaining({ reason: 'WATER_PURCHASE_CONFIRMED' }),
  );
});

test('revokes with TOTAL_WATER_BALANCE_EXHAUSTED once purchased water is also used up', async () => {
  entitlementService.getEntitlement.mockResolvedValue({ exhausted: true, reason: 'TOTAL_WATER_BALANCE_EXHAUSTED' });
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    id: 'grant',
    authorized: true,
    reason: 'WATER_PURCHASE_CONFIRMED',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });

  await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id, { hasUnpaidPenalty: false });

  expect(pumpControlService.revokePump).toHaveBeenCalledWith(
    expect.objectContaining({ reason: 'TOTAL_WATER_BALANCE_EXHAUSTED' }),
  );
});

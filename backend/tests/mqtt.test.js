jest.mock('../src/models/deviceModel', () => ({
  getDeviceByIdentifier: jest.fn(),
  updateDeviceStatus: jest.fn(),
}));

jest.mock('../src/services/waterService', () => ({
  ingestReading: jest.fn(),
}));

jest.mock('../src/services/pumpControlService', () => ({
  acknowledgeCommand: jest.fn(),
}));

jest.mock('../src/services/pumpAuthorizationService', () => ({
  evaluateAfterTelemetry: jest.fn(),
}));

const deviceModel = require('../src/models/deviceModel');
const pumpAuthorizationService = require('../src/services/pumpAuthorizationService');
const waterService = require('../src/services/waterService');
const pumpControlService = require('../src/services/pumpControlService');
const telemetryService = require('../src/services/telemetryService');

const device = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  device_identifier: 'GW-ESP32-001',
  connection_status: 'offline',
  pump_state: 'unknown',
};

beforeEach(() => {
  deviceModel.getDeviceByIdentifier.mockResolvedValue(device);
  deviceModel.updateDeviceStatus.mockResolvedValue(device);
  waterService.ingestReading.mockResolvedValue({
    id: 'reading-1',
    is_duplicate: false,
    delta_litres: 10,
  });
  pumpControlService.acknowledgeCommand.mockResolvedValue({
    id: 'command-db-id',
    command_id: 'pump_command_1',
    device_id: device.id,
    authorized: true,
  });
});

test('parses only three-level telemetry, status, and ack topics under the configured prefix', () => {
  expect(telemetryService.topicParts('groundwater/GW-ESP32-001/telemetry')).toEqual({
    deviceIdentifier: 'GW-ESP32-001',
    channel: 'telemetry',
  });
  expect(telemetryService.topicParts('groundwater/GW-ESP32-001/status').channel).toBe('status');
  expect(telemetryService.topicParts('groundwater/GW-ESP32-001/ack').channel).toBe('ack');
  expect(telemetryService.topicParts('other/GW-ESP32-001/telemetry')).toBeNull();
  expect(telemetryService.topicParts('groundwater/GW-ESP32-001/command')).toBeNull();
  expect(telemetryService.topicParts('groundwater/GW-ESP32-001/telemetry/extra')).toBeNull();
});

test('validates telemetry and derives a deterministic event ID from the sequence number', () => {
  const telemetry = telemetryService.validateTelemetryPayload(
    {
      deviceId: 'GW-ESP32-001',
      sequenceNumber: 17,
      deltaLitres: 12.5,
      cumulativeLitres: 342.5,
      timestamp: '2026-12-04T10:00:00.000Z',
    },
    'GW-ESP32-001',
  );

  expect(telemetry).toMatchObject({
    deviceIdentifier: 'GW-ESP32-001',
    eventId: 'GW-ESP32-001-17',
    sequenceNumber: 17,
    deltaLitres: 12.5,
    cumulativeLitres: 342.5,
    deviceTimestamp: '2026-12-04T10:00:00.000Z',
  });
});

test('rejects telemetry with a mismatched device, negative volume, or missing event identity', () => {
  expect(() =>
    telemetryService.validateTelemetryPayload(
      { deviceId: 'OTHER-DEVICE', sequenceNumber: 1, deltaLitres: 1 },
      'GW-ESP32-001',
    ),
  ).toThrow(expect.objectContaining({ code: 'DEVICE_ID_MISMATCH' }));

  expect(() =>
    telemetryService.validateTelemetryPayload(
      { deviceId: 'GW-ESP32-001', eventId: 'evt-1', deltaLitres: -1 },
      'GW-ESP32-001',
    ),
  ).toThrow(expect.objectContaining({ code: 'INVALID_TELEMETRY' }));

  expect(() =>
    telemetryService.validateTelemetryPayload(
      { deviceId: 'GW-ESP32-001', deltaLitres: 1 },
      'GW-ESP32-001',
    ),
  ).toThrow(expect.objectContaining({ code: 'INVALID_TELEMETRY' }));
});

test('rejects telemetry from an unregistered device without storing a reading', async () => {
  deviceModel.getDeviceByIdentifier.mockResolvedValue(null);

  const result = await telemetryService.handleTelemetry('GW-UNKNOWN', {
    deviceId: 'GW-UNKNOWN',
    sequenceNumber: 1,
    deltaLitres: 5,
  });

  expect(result).toEqual({ accepted: false, reason: 'UNREGISTERED_DEVICE' });
  expect(waterService.ingestReading).not.toHaveBeenCalled();
});

test('resolves the household from the registered device and ignores payload user IDs', async () => {
  const result = await telemetryService.handleTelemetry('GW-ESP32-001', {
    deviceId: 'GW-ESP32-001',
    userId: '99999999-9999-4999-8999-999999999999',
    sequenceNumber: 18,
    deltaLitres: 7,
  });

  expect(result).toMatchObject({ accepted: true, duplicate: false });
  expect(waterService.ingestReading).toHaveBeenCalledWith(
    expect.objectContaining({
      deviceId: device.id,
      userId: device.user_id,
      eventId: 'GW-ESP32-001-18',
      deltaLitres: 7,
      trusted: true,
    }),
  );
});

test('reports duplicate telemetry as accepted but deduplicated', async () => {
  waterService.ingestReading.mockResolvedValue({ id: 'reading-1', is_duplicate: true });

  const result = await telemetryService.handleTelemetry('GW-ESP32-001', {
    deviceId: 'GW-ESP32-001',
    eventId: 'evt-existing',
    deltaLitres: 3,
  });

  expect(result).toMatchObject({ accepted: true, duplicate: true });
});

test('updates device status and acknowledges a command carried by a status message', async () => {
  const result = await telemetryService.handleStatus('GW-ESP32-001', {
    status: 'offline',
    pumpState: 'off',
    firmwareVersion: '1.4.2',
    error: 'relay failure',
    commandId: 'pump_command_1',
    acknowledgementStatus: 'acknowledged',
  });

  expect(result).toEqual({ accepted: true, deviceId: device.id });
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({
      connectionStatus: 'offline',
      pumpState: 'restricted',
      firmwareVersion: '1.4.2',
      lastError: 'relay failure',
    }),
  );
  expect(pumpControlService.acknowledgeCommand).toHaveBeenCalledWith('pump_command_1', {
    acknowledgementStatus: 'acknowledged',
    deviceId: device.id,
  });
});

test('rejects malformed device status payloads instead of marking a device online', async () => {
  await expect(telemetryService.handleStatus('GW-ESP32-001', [])).rejects.toMatchObject({
    code: 'INVALID_DEVICE_STATUS',
  });
  await expect(
    telemetryService.handleStatus('GW-ESP32-001', { status: 'connected' }),
  ).rejects.toMatchObject({ code: 'INVALID_DEVICE_STATUS' });
  await expect(
    telemetryService.handleStatus('GW-ESP32-001', { pumpState: 'maybe' }),
  ).rejects.toMatchObject({ code: 'INVALID_DEVICE_STATUS' });

  expect(deviceModel.updateDeviceStatus).not.toHaveBeenCalled();
});

test('accepts only registered-device acknowledgements with a command ID and status', async () => {
  const result = await telemetryService.handleAck('GW-ESP32-001', {
    commandId: 'pump_command_1',
    status: 'acknowledged',
  });

  expect(result.accepted).toBe(true);
  expect(pumpControlService.acknowledgeCommand).toHaveBeenCalledWith('pump_command_1', {
    acknowledgementStatus: 'acknowledged',
    deviceId: device.id,
  });

  await expect(telemetryService.handleAck('GW-ESP32-001', {})).rejects.toMatchObject({
    code: 'INVALID_ACKNOWLEDGEMENT',
  });

  deviceModel.getDeviceByIdentifier.mockResolvedValue(null);
  const unregistered = await telemetryService.handleAck('GW-UNKNOWN', {
    commandId: 'pump_command_1',
    status: 'acknowledged',
  });
  expect(unregistered).toEqual({ accepted: false, reason: 'UNREGISTERED_DEVICE' });
});

test('routes messages by topic and ignores unsupported channels', async () => {
  const result = await telemetryService.handleMessage('groundwater/GW-ESP32-001/status', {
    status: 'online',
  });

  expect(result.accepted).toBe(true);
  await expect(
    telemetryService.handleMessage('groundwater/GW-ESP32-001/command', { authorized: true }),
  ).resolves.toBeNull();
});

// ---- CLAUDE.md contract field names ----------------------------------------

test('accepts the CLAUDE.md telemetry shape (sequence, totalLitres, uptimeMs)', () => {
  const telemetry = telemetryService.validateTelemetryPayload(
    { deviceId: 'GW-ESP32-001', eventId: 'evt-9', sequence: 101, deltaLitres: 0.25, totalLitres: 2.25, uptimeMs: 120000 },
    'GW-ESP32-001',
  );
  expect(telemetry).toMatchObject({ sequenceNumber: 101, deltaLitres: 0.25, cumulativeLitres: 2.25 });
});

test('accepts cumulative-only telemetry but rejects telemetry with no volume at all', () => {
  const telemetry = telemetryService.validateTelemetryPayload(
    { deviceId: 'GW-ESP32-001', eventId: 'evt-10', totalLitres: 5 },
    'GW-ESP32-001',
  );
  expect(telemetry.deltaLitres).toBeUndefined();
  expect(telemetry.cumulativeLitres).toBe(5);

  expect(() =>
    telemetryService.validateTelemetryPayload({ deviceId: 'GW-ESP32-001', eventId: 'evt-11' }, 'GW-ESP32-001'),
  ).toThrow(expect.objectContaining({ code: 'INVALID_TELEMETRY' }));
});

test('rejects an implausibly large interval reading', () => {
  expect(() =>
    telemetryService.validateTelemetryPayload(
      { deviceId: 'GW-ESP32-001', eventId: 'evt-12', deltaLitres: 1000000 },
      'GW-ESP32-001',
    ),
  ).toThrow(expect.objectContaining({ code: 'IMPLAUSIBLE_READING' }));
});

test('maps a CLAUDE.md status acknowledgement and evaluates pump access when online', async () => {
  await telemetryService.handleStatus('GW-ESP32-001', {
    deviceId: 'GW-ESP32-001',
    status: 'online',
    pumpState: 'off',
    lastCommandId: 'pump_command_7',
    acknowledged: true,
  });

  expect(pumpControlService.acknowledgeCommand).toHaveBeenCalledWith('pump_command_7', {
    acknowledgementStatus: 'acknowledged',
    deviceId: device.id,
  });
  expect(pumpAuthorizationService.evaluateAfterTelemetry).toHaveBeenCalledWith(device.user_id);
});

test('maps acknowledged=false to a failed acknowledgement', async () => {
  await telemetryService.handleStatus('GW-ESP32-001', {
    status: 'offline',
    lastCommandId: 'pump_command_8',
    acknowledged: false,
  });

  expect(pumpControlService.acknowledgeCommand).toHaveBeenCalledWith('pump_command_8', {
    acknowledgementStatus: 'failed',
    deviceId: device.id,
  });
  expect(pumpAuthorizationService.evaluateAfterTelemetry).not.toHaveBeenCalled();
});

test('uses a retained status only for presence and ignores retained acks', async () => {
  const status = await telemetryService.handleMessage(
    'groundwater/GW-ESP32-001/status',
    { status: 'online', pumpState: 'off', lastCommandId: 'pump_old', acknowledged: true },
    { retain: true },
  );
  const ack = await telemetryService.handleMessage(
    'groundwater/GW-ESP32-001/ack',
    { commandId: 'pump_command_1', status: 'acknowledged' },
    { retain: true },
  );

  expect(status).toMatchObject({ accepted: true, presenceOnly: true, connectionStatus: 'online' });
  // Only presence is applied: no pump state, no last_seen, no acknowledgement.
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledTimes(1);
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(device.id, { connectionStatus: 'online' });
  expect(ack).toEqual({ accepted: false, reason: 'RETAINED_MESSAGE_IGNORED' });
  expect(pumpControlService.acknowledgeCommand).not.toHaveBeenCalled();
  expect(pumpAuthorizationService.evaluateAfterTelemetry).not.toHaveBeenCalled();
});

test('a retained Last Will "offline" marks an online device offline', async () => {
  deviceModel.getDeviceByIdentifier.mockResolvedValue({ ...device, connection_status: 'online' });

  const result = await telemetryService.handleMessage(
    'groundwater/GW-ESP32-001/status',
    { deviceId: 'GW-ESP32-001', status: 'offline' },
    { retain: true },
  );

  expect(result).toMatchObject({ accepted: true, connectionStatus: 'offline' });
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(device.id, { connectionStatus: 'offline' });
});

test('a live (non-retained) Last Will "offline" marks the device offline', async () => {
  await telemetryService.handleMessage('groundwater/GW-ESP32-001/status', { deviceId: 'GW-ESP32-001', status: 'offline' });

  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({ connectionStatus: 'offline' }),
  );
  expect(pumpAuthorizationService.evaluateAfterTelemetry).not.toHaveBeenCalled();
});

test('still processes retained telemetry (event IDs make replays harmless)', async () => {
  const result = await telemetryService.handleMessage(
    'groundwater/GW-ESP32-001/telemetry',
    { deviceId: 'GW-ESP32-001', eventId: 'evt-retained', deltaLitres: 1 },
    { retain: true },
  );
  expect(result).toMatchObject({ accepted: true });
});

// ---- Real ESP32 firmware payloads (captured from GW001 on 2026-12-07) -------

test('accepts the firmware telemetry shape and uses readingId as the event ID', () => {
  const telemetry = telemetryService.validateTelemetryPayload(
    {
      deviceId: 'GW001',
      readingId: 'GW001-5ecb49a29801e485-00000018',
      deltaLitres: 0.035555555555555556,
      totalLitres: 14.5088888888889,
      flowRate: 0,
      uptimeMs: 1548870,
    },
    'GW001',
  );

  expect(telemetry).toMatchObject({
    deviceIdentifier: 'GW001',
    eventId: 'GW001-5ecb49a29801e485-00000018',
    deltaLitres: 0.035555555555555556,
    cumulativeLitres: 14.5088888888889,
  });
});

test('maps firmware status "locked" + pumpOn=false to online and restricted', async () => {
  const result = await telemetryService.handleStatus('GW-ESP32-001', {
    deviceId: 'GW-ESP32-001',
    status: 'locked',
    pumpOn: false,
    uptimeMs: 1545663,
  });

  expect(result).toEqual({ accepted: true, deviceId: device.id });
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({ connectionStatus: 'online', pumpState: 'restricted' }),
  );
  expect(pumpAuthorizationService.evaluateAfterTelemetry).toHaveBeenCalledWith(device.user_id);
});

test('maps firmware status "unlocked" + pumpOn=true to online and allowed', async () => {
  await telemetryService.handleStatus('GW-ESP32-001', { status: 'unlocked', pumpOn: true });

  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({ connectionStatus: 'online', pumpState: 'allowed' }),
  );
});

test('pumpOn wins over the lock word when both are sent', async () => {
  await telemetryService.handleStatus('GW-ESP32-001', { status: 'locked', pumpOn: true });

  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({ connectionStatus: 'online', pumpState: 'allowed' }),
  );
});

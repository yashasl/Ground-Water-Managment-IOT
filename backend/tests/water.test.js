jest.mock('../src/config/db', () => ({
  withTransaction: jest.fn(async (callback) => callback({ query: jest.fn() })),
  isUniqueConstraintError: (error) => error?.code === 'SQLITE_CONSTRAINT_UNIQUE',
}));

jest.mock('../src/models/waterModel', () => ({
  findByEventId: jest.fn(),
  createReading: jest.fn(),
  getReadingsByUser: jest.fn(),
}));

jest.mock('../src/models/deviceModel', () => ({
  getDeviceById: jest.fn(),
  updateDeviceStatus: jest.fn(),
}));

jest.mock('../src/models/allowanceModel', () => ({
  getAllowance: jest.fn(),
}));

jest.mock('../src/models/penaltyModel', () => ({
  countUnpaidPenalties: jest.fn(),
}));

jest.mock('../src/services/penaltyService', () => ({
  recalculatePenaltyForPeriod: jest.fn(),
}));

jest.mock('../src/services/pumpAuthorizationService', () => ({
  evaluateAfterTelemetry: jest.fn(),
}));

const { withTransaction } = require('../src/config/db');
const waterModel = require('../src/models/waterModel');
const deviceModel = require('../src/models/deviceModel');
const allowanceModel = require('../src/models/allowanceModel');
const penaltyModel = require('../src/models/penaltyModel');
const penaltyService = require('../src/services/penaltyService');
const pumpAuthorizationService = require('../src/services/pumpAuthorizationService');
const waterService = require('../src/services/waterService');

const device = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  device_identifier: 'GW-ESP32-001',
};

const reading = {
  id: 'reading-db-id',
  device_id: device.id,
  user_id: device.user_id,
  event_id: 'GW-ESP32-001-1',
  delta_litres: 10,
};

const penalty = {
  id: '33333333-3333-4333-8333-333333333333',
  user_id: device.user_id,
  penalty_amount: 2,
  payment_status: 'unpaid',
};

beforeEach(() => {
  withTransaction.mockImplementation(async (callback) => callback({ query: jest.fn() }));
  deviceModel.getDeviceById.mockResolvedValue(device);
  deviceModel.updateDeviceStatus.mockResolvedValue(device);
  waterModel.findByEventId.mockResolvedValue(null);
  waterModel.createReading.mockResolvedValue(reading);
  waterModel.getReadingsByUser.mockResolvedValue([reading]);
  allowanceModel.getAllowance.mockResolvedValue({ monthly_allowance_litres: 10000 });
  penaltyModel.countUnpaidPenalties.mockResolvedValue({ total: 0, amount: 0 });
  penaltyService.recalculatePenaltyForPeriod.mockResolvedValue(penalty);
  pumpAuthorizationService.evaluateAfterTelemetry.mockResolvedValue({ status: 'allowed' });
});

test('stores a reading and recalculates its penalty in one transaction', async () => {
  const result = await waterService.ingestReading({
    deviceId: device.id,
    userId: '99999999-9999-4999-8999-999999999999',
    eventId: 'GW-ESP32-001-1',
    sequenceNumber: 1,
    deltaLitres: 10,
    cumulativeLitres: 100,
    trusted: true,
  });

  expect(waterModel.createReading).toHaveBeenCalledWith(
    expect.objectContaining({
      deviceId: device.id,
      userId: device.user_id,
      eventId: 'GW-ESP32-001-1',
      deltaLitres: 10,
    }),
    expect.objectContaining({ client: expect.anything() }),
  );
  expect(penaltyService.recalculatePenaltyForPeriod).toHaveBeenCalledWith(
    expect.objectContaining({
      userId: device.user_id,
      client: expect.anything(),
    }),
  );
  expect(pumpAuthorizationService.evaluateAfterTelemetry).toHaveBeenCalledWith(
    device.user_id,
    expect.any(Object),
  );
  expect(result).toMatchObject({
    is_duplicate: false,
    penalty,
  });
});

test('rejects a device that belongs to another household', async () => {
  await expect(
    waterService.ingestReading({
      deviceId: device.id,
      userId: '99999999-9999-4999-8999-999999999999',
      eventId: 'evt-1',
      deltaLitres: 4,
      trusted: false,
    }),
  ).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });

  expect(waterModel.createReading).not.toHaveBeenCalled();
});

test('deduplicates a redelivered event and still refreshes device presence', async () => {
  waterModel.findByEventId.mockResolvedValue(reading);

  const result = await waterService.ingestReading({
    deviceId: device.id,
    userId: device.user_id,
    eventId: 'GW-ESP32-001-1',
    deltaLitres: 10,
    trusted: true,
  });

  expect(result).toMatchObject({ is_duplicate: true, id: reading.id });
  expect(waterModel.createReading).not.toHaveBeenCalled();
  expect(penaltyService.recalculatePenaltyForPeriod).not.toHaveBeenCalled();
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(
    device.id,
    expect.objectContaining({ connectionStatus: 'online' }),
    expect.objectContaining({ client: expect.anything() }),
  );
});

test('rejects an event ID replayed from a different device', async () => {
  waterModel.findByEventId.mockResolvedValue({ ...reading, device_id: 'another-device' });

  await expect(
    waterService.ingestReading({
      deviceId: device.id,
      userId: device.user_id,
      eventId: 'GW-ESP32-001-1',
      deltaLitres: 10,
      trusted: true,
    }),
  ).rejects.toMatchObject({ code: 'EVENT_ID_CONFLICT' });
});

test('handles a concurrent unique violation as an idempotent duplicate', async () => {
  const error = Object.assign(new Error('UNIQUE constraint failed: water_readings.event_id'), {
    code: 'SQLITE_CONSTRAINT_UNIQUE',
  });
  withTransaction.mockRejectedValueOnce(error);
  waterModel.findByEventId.mockResolvedValue(reading);

  const result = await waterService.ingestReading({
    deviceId: device.id,
    userId: device.user_id,
    eventId: 'GW-ESP32-001-1',
    deltaLitres: 10,
    trusted: true,
  });

  expect(result.is_duplicate).toBe(true);
  expect(waterModel.createReading).not.toHaveBeenCalled();
});

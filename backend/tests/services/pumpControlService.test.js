jest.mock('../../src/models/pumpCommandModel', () => ({
  createCommand: jest.fn(),
  getLatestCommandByDevice: jest.fn(),
  listPendingCommands: jest.fn(),
  acknowledgeCommand: jest.fn(),
}));

jest.mock('../../src/models/deviceModel', () => ({
  getDeviceById: jest.fn(),
  updateDeviceStatus: jest.fn(),
}));

jest.mock('../../src/services/mqttService', () => ({
  config: {
    commandTopic: (deviceIdentifier) => `groundwater/${deviceIdentifier}/command`,
    qos: 1,
  },
  publish: jest.fn(),
  isConnected: jest.fn(),
}));

const pumpCommandModel = require('../../src/models/pumpCommandModel');
const deviceModel = require('../../src/models/deviceModel');
const mqttService = require('../../src/services/mqttService');
const pumpControlService = require('../../src/services/pumpControlService');

const device = {
  id: '11111111-1111-4111-8111-111111111111',
  device_identifier: 'GW-ESP32-001',
  pump_state: 'unknown',
};

const storedCommand = {
  id: 'command-db-id',
  device_id: device.id,
  command_id: 'pump_command_1',
  authorized: true,
  reason: 'PAYMENT_VERIFIED',
  issued_at: '2026-12-04T10:00:00.000Z',
  expires_at: '2099-12-04T10:00:00.000Z',
  acknowledgement_status: 'pending',
};

beforeEach(() => {
  deviceModel.getDeviceById.mockResolvedValue(device);
  deviceModel.updateDeviceStatus.mockResolvedValue(device);
  pumpCommandModel.createCommand.mockResolvedValue(storedCommand);
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue(storedCommand);
  pumpCommandModel.listPendingCommands.mockResolvedValue([]);
  pumpCommandModel.acknowledgeCommand.mockResolvedValue(storedCommand);
  mqttService.publish.mockResolvedValue();
  mqttService.isConnected.mockReturnValue(true);
});

test('persists a uniquely identified command before publishing it without retain', async () => {
  const result = await pumpControlService.authorizePump({
    deviceId: device.id,
    reason: 'PAYMENT_VERIFIED',
  });

  const createArgs = pumpCommandModel.createCommand.mock.calls[0][0];
  expect(createArgs.commandId).toMatch(/^pump_[0-9a-f-]{36}$/);
  expect(createArgs).toMatchObject({
    deviceId: device.id,
    authorized: true,
    reason: 'PAYMENT_VERIFIED',
  });
  expect(new Date(createArgs.expiresAt).getTime()).toBeGreaterThan(Date.now());
  expect(mqttService.publish).toHaveBeenCalledWith(
    'groundwater/GW-ESP32-001/command',
    expect.objectContaining({
      deviceId: 'GW-ESP32-001',
      commandId: 'pump_command_1',
      authorized: true,
    }),
    { qos: 1, retain: false },
  );
  expect(result).toMatchObject({ published: true, publish_error: null });
});

test('keeps a command persisted even when MQTT is offline, for reconnect resend', async () => {
  mqttService.publish.mockRejectedValue(new Error('offline'));

  const result = await pumpControlService.revokePump({
    deviceId: device.id,
    reason: 'OUTSTANDING_PENALTY',
  });

  expect(pumpCommandModel.createCommand).toHaveBeenCalled();
  expect(result).toMatchObject({ published: false, publish_error: 'offline' });
  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(device.id, { pumpState: 'restricted' });
});

test('does not let a late acknowledgement overwrite a newer command state', async () => {
  pumpCommandModel.getLatestCommandByDevice.mockResolvedValue({
    ...storedCommand,
    id: 'newer-command-db-id',
    command_id: 'pump_command_2',
  });

  await pumpControlService.acknowledgeCommand('pump_command_1', {
    acknowledgementStatus: 'failed',
    deviceId: device.id,
  });

  expect(deviceModel.updateDeviceStatus).not.toHaveBeenCalled();
});

test('marks an unacknowledged current command restricted on failure or expiry', async () => {
  await pumpControlService.acknowledgeCommand('pump_command_1', {
    acknowledgementStatus: 'expired',
    deviceId: device.id,
  });

  expect(deviceModel.updateDeviceStatus).toHaveBeenCalledWith(device.id, { pumpState: 'restricted' });
});

test('resends only pending, unexpired commands after reconnect', async () => {
  pumpCommandModel.listPendingCommands.mockResolvedValue([storedCommand]);

  const result = await pumpControlService.resendPendingCommands();

  expect(mqttService.publish).toHaveBeenCalledWith(
    'groundwater/GW-ESP32-001/command',
    expect.objectContaining({ commandId: 'pump_command_1' }),
    { qos: 1, retain: false },
  );
  expect(result).toEqual({ attempted: 1, published: 1 });

  mqttService.isConnected.mockReturnValue(false);
  await expect(pumpControlService.resendPendingCommands()).resolves.toEqual({
    attempted: 0,
    published: 0,
  });
});

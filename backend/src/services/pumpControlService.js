const { randomUUID } = require('crypto');
const pumpCommandModel = require('../models/pumpCommandModel');
const deviceModel = require('../models/deviceModel');
const mqttService = require('./mqttService');
const logger = require('../utils/logger');
const realtimeService = require('./realtimeService');

const AppError = require('../utils/AppError');
const { config } = require('../config/env');

const defaultExpiry = () => new Date(Date.now() + config.pumpCommandTtlSeconds * 1000).toISOString();

const commandPayload = (device, command) => ({
  deviceId: device.device_identifier,
  commandId: command.command_id,
  authorized: command.authorized,
  reason: command.reason,
  issuedAt: command.issued_at,
  expiresAt: command.expires_at,
});

const publishStoredCommand = async (device, command) => {
  try {
    await mqttService.publish(
      mqttService.config.commandTopic(device.device_identifier),
      commandPayload(device, command),
      { qos: mqttService.config.qos, retain: false },
    );
    return { published: true, publishError: null };
  } catch (error) {
    logger.error('Failed to publish pump command.', {
      commandId: command.command_id,
      deviceId: device.device_identifier,
      message: error.message,
    });
    return { published: false, publishError: error.message };
  }
};

const createAndPublish = async ({ deviceId, authorized, reason, expiresAt }) => {
  const device = await deviceModel.getDeviceById(deviceId);
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }

  const effectiveExpiry = expiresAt || defaultExpiry();
  if (new Date(effectiveExpiry).getTime() <= Date.now()) {
    throw new AppError('Command expiry must be in the future.', 400, 'INVALID_COMMAND_EXPIRY');
  }

  const commandId = `pump_${randomUUID()}`;
  const command = await pumpCommandModel.createCommand({
    deviceId,
    commandId,
    authorized,
    reason,
    expiresAt: effectiveExpiry,
  });

  await deviceModel.updateDeviceStatus(device.id, {
    pumpState: authorized ? 'allowed' : 'restricted',
  });

  const publishResult = await publishStoredCommand(device, command);
  realtimeService.notifyUser(device.user_id, 'pump');

  return {
    ...command,
    published: publishResult.published,
    publish_error: publishResult.publishError,
  };
};

const authorizePump = async ({ deviceId, reason, expiresAt }) =>
  createAndPublish({ deviceId, authorized: true, reason, expiresAt });

const revokePump = async ({ deviceId, reason, expiresAt }) =>
  createAndPublish({ deviceId, authorized: false, reason, expiresAt });

const listCommands = async (deviceId, { limit, offset } = {}) => {
  return pumpCommandModel.listCommandsByDevice(deviceId, { limit, offset });
};

const acknowledgeCommand = async (commandId, { acknowledgementStatus, deviceId } = {}) => {
  const validStatuses = ['acknowledged', 'failed', 'expired'];
  if (!validStatuses.includes(acknowledgementStatus)) {
    throw new AppError('Invalid acknowledgement status.', 400, 'INVALID_ACKNOWLEDGEMENT');
  }

  const command = await pumpCommandModel.acknowledgeCommand(commandId, {
    acknowledgementStatus,
    deviceId,
  });
  if (!command) {
    throw new AppError('Pump command not found.', 404, 'COMMAND_NOT_FOUND');
  }

  const device = await deviceModel.getDeviceById(command.device_id);
  if (device) {
    // Do not let a late acknowledgement for an older command overwrite the
    // state established by a newer command.
    const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
    if (!latest || latest.id === command.id) {
      const pumpState =
        acknowledgementStatus === 'acknowledged'
          ? command.authorized
            ? 'allowed'
            : 'restricted'
          : 'restricted';
      if (pumpState !== device.pump_state) {
        await deviceModel.updateDeviceStatus(device.id, { pumpState });
      }
    }
  }

  if (device) {
    realtimeService.notifyUser(device.user_id, 'pump');
  }

  return command;
};

const resendPendingCommands = async () => {
  if (!mqttService.isConnected()) {
    return { attempted: 0, published: 0 };
  }

  const commands = await pumpCommandModel.listPendingCommands();
  let published = 0;

  for (const command of commands) {
    const device = await deviceModel.getDeviceById(command.device_id);
    if (!device) {
      continue;
    }

    const result = await publishStoredCommand(device, command);
    if (result.published) {
      published += 1;
    }
  }

  return { attempted: commands.length, published };
};

module.exports = {
  authorizePump,
  revokePump,
  listCommands,
  acknowledgeCommand,
  resendPendingCommands,
  publishStoredCommand,
};

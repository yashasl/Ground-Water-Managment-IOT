const pumpCommandModel = require('../models/pumpCommandModel');
const deviceModel = require('../models/deviceModel');
const { randomUUID } = require('crypto');

const authorizePump = async ({ deviceId, reason, expiresAt }) => {
  const commandId = `pump_${randomUUID()}`;
  return pumpCommandModel.createCommand({ deviceId, commandId, authorized: true, reason, expiresAt });
};

const revokePump = async ({ deviceId, reason, expiresAt }) => {
  const commandId = `pump_${randomUUID()}`;
  return pumpCommandModel.createCommand({ deviceId, commandId, authorized: false, reason, expiresAt });
};

const listCommands = async (deviceId, { limit, offset } = {}) => {
  return pumpCommandModel.listCommandsByDevice(deviceId, { limit, offset });
};

const acknowledgeCommand = async (commandId, { acknowledgementStatus }) => {
  const command = await pumpCommandModel.acknowledgeCommand(commandId, { acknowledgementStatus });
  if (!command) {
    throw new AppError('Pump command not found.', 404, 'COMMAND_NOT_FOUND');
  }
  return command;
};

const authorizePumpForUser = async (userId, reason, expiresAt) => {
  const devices = await deviceModel.listDevicesByUser(userId);
  return Promise.all(
    devices.map((device) =>
      authorizePump({ deviceId: device.id, reason, expiresAt }),
    ),
  );
};

module.exports = {
  authorizePump,
  revokePump,
  listCommands,
  acknowledgeCommand,
  authorizePumpForUser,
};

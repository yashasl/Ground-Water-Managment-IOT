const deviceService = require('../services/deviceService');
const pumpControlService = require('../services/pumpControlService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const listDevices = asyncHandler(async (req, res) => {
  const devices = await deviceService.listDevices(req.user.id, {
    isAdmin: req.user.role === 'admin',
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Devices.', data: { devices } });
});

const createDevice = asyncHandler(async (req, res) => {
  const device = await deviceService.createDevice({
    userId: req.body.user_id || req.user.id,
    deviceName: req.body.device_name,
    deviceIdentifier: req.body.device_identifier,
    mqttClientId: req.body.mqtt_client_id,
  });
  return sendSuccess(res, { status: 201, message: 'Device registered.', data: { device } });
});

const getDevice = asyncHandler(async (req, res) => {
  const device = await deviceService.getDevice(req.params.id);
  return sendSuccess(res, { message: 'Device.', data: { device } });
});

const updateDeviceStatus = asyncHandler(async (req, res) => {
  const device = await deviceService.updateDeviceStatus(req.params.id, {
    connectionStatus: req.body.connection_status,
    lastSeen: req.body.last_seen,
  });
  return sendSuccess(res, { message: 'Device status updated.', data: { device } });
});

const authorizePump = asyncHandler(async (req, res) => {
  const command = await pumpControlService.authorizePump({
    deviceId: req.params.id,
    reason: req.body.reason || 'Pump authorized by administrator.',
    expiresAt: req.body.expires_at,
  });
  return sendSuccess(res, { status: 201, message: 'Pump authorized.', data: { command } });
});

const revokePump = asyncHandler(async (req, res) => {
  const command = await pumpControlService.revokePump({
    deviceId: req.params.id,
    reason: req.body.reason || 'Pump revoked by administrator.',
    expiresAt: req.body.expires_at || new Date().toISOString(),
  });
  return sendSuccess(res, { message: 'Pump revoked.', data: { command } });
});

const listCommands = asyncHandler(async (req, res) => {
  const commands = await pumpControlService.listCommands(req.params.id, {
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Pump commands.', data: { commands } });
});

const acknowledgeCommand = asyncHandler(async (req, res) => {
  const command = await pumpControlService.acknowledgeCommand(req.params.commandId, {
    acknowledgementStatus: req.body.status,
  });
  return sendSuccess(res, { message: 'Command acknowledged.', data: { command } });
});

module.exports = {
  listDevices,
  createDevice,
  getDevice,
  updateDeviceStatus,
  authorizePump,
  revokePump,
  listCommands,
  acknowledgeCommand,
};

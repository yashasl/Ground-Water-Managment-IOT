const deviceService = require('../services/deviceService');
const pumpControlService = require('../services/pumpControlService');
const pumpAuthorizationService = require('../services/pumpAuthorizationService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const listDevices = asyncHandler(async (req, res) => {
  const result = await deviceService.listDevices(req.user.id, {
    isAdmin: req.user.role === 'admin',
    limit: req.query.limit,
    offset: req.query.offset,
    connectionStatus: req.query.connection_status,
    search: req.query.search,
  });
  return sendSuccess(res, { message: 'Devices.', data: result });
});

const getDeviceStatus = asyncHandler(async (req, res) => {
  const device = await deviceService.getDeviceStatusForUser(req.user.id);
  return sendSuccess(res, { message: 'Device status.', data: { device } });
});

const createDevice = asyncHandler(async (req, res) => {
  const device = await deviceService.createDevice({
    userId: req.body.user_id,
    deviceName: req.body.device_name,
    deviceIdentifier: req.body.device_identifier,
    mqttClientId: req.body.mqtt_client_id,
  });
  return sendSuccess(res, { status: 201, message: 'Device registered.', data: { device } });
});

const getDevice = asyncHandler(async (req, res) => {
  const device = await deviceService.getDevice(req.params.id, {
    userId: req.user.id,
    isAdmin: req.user.role === 'admin',
  });
  return sendSuccess(res, { message: 'Device.', data: { device } });
});

const updateDeviceStatus = asyncHandler(async (req, res) => {
  const device = await deviceService.updateDeviceStatus(req.params.id, {
    connectionStatus: req.body.connection_status,
    lastSeen: req.body.last_seen,
    pumpState: req.body.pump_state,
    firmwareVersion: req.body.firmware_version,
    lastError: req.body.last_error,
    lastStatus: req.body.last_status,
  });
  return sendSuccess(res, { message: 'Device status updated.', data: { device } });
});

const authorizePump = asyncHandler(async (req, res) => {
  const command = await pumpAuthorizationService.authorizeDevicePump({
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
    expiresAt: req.body.expires_at,
  });
  return sendSuccess(res, { message: 'Pump revoked.', data: { command } });
});

const listCommands = asyncHandler(async (req, res) => {
  await deviceService.getDevice(req.params.id, {
    userId: req.user.id,
    isAdmin: req.user.role === 'admin',
  });
  const commands = await pumpControlService.listCommands(req.params.id, {
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Pump commands.', data: { commands } });
});

const acknowledgeCommand = asyncHandler(async (req, res) => {
  const command = await pumpControlService.acknowledgeCommand(req.params.commandId, {
    acknowledgementStatus: req.body.status || req.body.acknowledgement_status,
  });
  return sendSuccess(res, { message: 'Command acknowledged.', data: { command } });
});

module.exports = {
  listDevices,
  getDeviceStatus,
  createDevice,
  getDevice,
  updateDeviceStatus,
  authorizePump,
  revokePump,
  listCommands,
  acknowledgeCommand,
};

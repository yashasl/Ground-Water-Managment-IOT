const deviceModel = require('../models/deviceModel');
const AppError = require('../utils/AppError');

const createDevice = async ({ userId, deviceName, deviceIdentifier, mqttClientId }) => {
  const existing = await deviceModel.getDeviceByIdentifier(deviceIdentifier);
  if (existing) {
    throw new AppError('Device identifier already exists.', 409, 'DUPLICATE_DEVICE');
  }
  return deviceModel.createDevice({ userId, deviceName, deviceIdentifier, mqttClientId });
};

const getDevice = async (id) => {
  const device = await deviceModel.getDeviceById(id);
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }
  return device;
};

const listDevices = async (userId, { isAdmin = false, limit, offset } = {}) => {
  if (isAdmin) {
    return deviceModel.listDevicesAdmin({ limit, offset });
  }
  return deviceModel.listDevicesByUser(userId, { limit, offset });
};

const updateDeviceStatus = async (id, { connectionStatus, lastSeen } = {}) => {
  const device = await deviceModel.updateDeviceStatus(id, { connectionStatus, lastSeen });
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }
  return device;
};

module.exports = {
  createDevice,
  getDevice,
  listDevices,
  updateDeviceStatus,
};

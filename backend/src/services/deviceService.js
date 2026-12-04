const deviceModel = require('../models/deviceModel');
const userModel = require('../models/userModel');
const waterModel = require('../models/waterModel');
const pumpCommandModel = require('../models/pumpCommandModel');
const waterService = require('./waterService');
const AppError = require('../utils/AppError');
const { derivePumpStatus } = require('../utils/derivePumpStatus');

const formatDateTime = (value) => {
  if (!value) {
    return 'Never';
  }
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const createDevice = async ({ userId, deviceName, deviceIdentifier, mqttClientId }) => {
  const user = await userModel.findById(userId);
  if (!user || user.role !== 'user') {
    throw new AppError('Household user not found.', 404, 'USER_NOT_FOUND');
  }

  const existing = await deviceModel.getDeviceByIdentifier(deviceIdentifier);
  if (existing) {
    throw new AppError('Device identifier already exists.', 409, 'DUPLICATE_DEVICE');
  }
  return deviceModel.createDevice({ userId, deviceName, deviceIdentifier, mqttClientId });
};

const getDevice = async (id, { userId, isAdmin = false } = {}) => {
  const device = await deviceModel.getDeviceById(id);
  if (!device || (!isAdmin && userId && device.user_id !== userId)) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }
  return device;
};

const listDevices = async (userId, { isAdmin = false, limit, offset, connectionStatus, search } = {}) => {
  if (isAdmin) {
    return deviceModel.listDevicesAdmin({ limit, offset, connectionStatus, search });
  }
  const devices = await deviceModel.listDevicesByUser(userId, { limit, offset });
  return { devices, total: devices.length, limit: limit || 50, offset: offset || 0 };
};

const updateDeviceStatus = async (id, { connectionStatus, lastSeen, pumpState, firmwareVersion, lastError, lastStatus } = {}) => {
  const device = await deviceModel.updateDeviceStatus(id, {
    connectionStatus,
    lastSeen,
    pumpState,
    firmwareVersion,
    lastError,
    lastStatus,
  });
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }
  return device;
};

const mapDeviceForClient = (device, { user, pump, latestCommand, latestReading, readingsToday } = {}) => {
  const lastStatus = device.last_status || {};
  const pumpStatus = pump?.status || (device.pump_state === 'restricted' ? 'restricted' : device.pump_state === 'allowed' ? 'allowed' : 'unknown');
  const signal = lastStatus.signal ?? lastStatus.signalStrength ?? lastStatus.rssi ?? null;

  const activity = [];
  if (device.last_seen) {
    activity.push({
      id: `heartbeat-${device.id}`,
      label: 'Device heartbeat',
      time: formatDateTime(device.last_seen),
      detail: `Connection is ${device.connection_status}.`,
      tone: device.connection_status === 'online' ? 'success' : 'danger',
    });
  }
  if (latestReading) {
    activity.push({
      id: `reading-${latestReading.id}`,
      label: 'Water reading received',
      time: formatDateTime(latestReading.received_at),
      detail: `${Number(latestReading.delta_litres)} L recorded.`,
      tone: 'info',
    });
  }
  if (latestCommand) {
    activity.push({
      id: `command-${latestCommand.id}`,
      label: latestCommand.authorized ? 'Pump authorized' : 'Pump restricted',
      time: formatDateTime(latestCommand.issued_at),
      detail: `${latestCommand.reason} (${latestCommand.acknowledgement_status}).`,
      tone: latestCommand.authorized ? 'success' : 'danger',
    });
  }

  return {
    id: device.id,
    deviceId: device.device_identifier,
    name: device.device_name,
    household: user?.name || 'Household',
    status: device.connection_status,
    pumpStatus,
    lastSeen: formatDateTime(device.last_seen),
    lastSeenAt: device.last_seen,
    signal,
    signalUnit: signal === null ? null : 'dBm',
    firmware: device.firmware_version || lastStatus.firmware || lastStatus.firmwareVersion || 'Not reported',
    ipAddress: lastStatus.ip || lastStatus.ipAddress || 'Not reported',
    uptime: lastStatus.uptime || 'Not reported',
    installedOn: device.created_at
      ? new Date(device.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'Unknown',
    readingsToday: Number(readingsToday || 0),
    flowRate: lastStatus.flowRate ?? lastStatus.flow_rate ?? null,
    error: device.last_error || null,
    latestCommand: latestCommand
      ? {
          commandId: latestCommand.command_id,
          authorized: latestCommand.authorized,
          reason: latestCommand.reason,
          status: latestCommand.acknowledgement_status,
          issuedAt: latestCommand.issued_at,
          expiresAt: latestCommand.expires_at,
        }
      : null,
    activity,
    pumpDevices: pump?.devices || [],
  };
};

const getDeviceStatusForUser = async (userId) => {
  const { devices } = await listDevices(userId);
  if (!devices.length) {
    return {
      linked: false,
      deviceId: null,
      status: 'offline',
      pumpStatus: 'unlinked',
      lastSeen: 'Never',
      signal: null,
      readingsToday: 0,
      flowRate: null,
      activity: [],
      devices: [],
    };
  }

  const user = await userModel.findById(userId);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const mapped = [];
  for (const device of devices) {
    const [latestCommand, latestReading, usage] = await Promise.all([
      pumpCommandModel.getLatestCommandByDevice(device.id),
      waterModel.getLatestReadingByDevice(device.id),
      waterModel.countReadingsForUserSince(userId, startOfDay.toISOString()),
    ]);

    const pump = {
      status: derivePumpStatus(device, latestCommand),
      devices: [],
    };

    mapped.push(
      mapDeviceForClient(device, {
        user,
        pump,
        latestCommand,
        latestReading,
        readingsToday: usage.total,
      }),
    );
  }

  const primary = mapped[0];
  return {
    ...primary,
    linked: true,
    devices: mapped,
  };
};

const getDeviceSummaryForUser = async (userId) => {
  const status = await getDeviceStatusForUser(userId);
  return status;
};

module.exports = {
  createDevice,
  getDevice,
  listDevices,
  updateDeviceStatus,
  getDeviceStatusForUser,
  getDeviceSummaryForUser,
  mapDeviceForClient,
};

const deviceModel = require('../models/deviceModel');
const penaltyModel = require('../models/penaltyModel');
const pumpCommandModel = require('../models/pumpCommandModel');
const pumpControlService = require('./pumpControlService');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');
const { derivePumpStatus, isExpired } = require('../utils/derivePumpStatus');

const expiryFromNow = () => new Date(Date.now() + config.pumpCommandTtlSeconds * 1000).toISOString();

const getRestrictionState = async (userId) => {
  const unpaid = await penaltyModel.countUnpaidPenalties(userId);
  const restricted = Number(unpaid.total) > 0;
  return {
    restricted,
    unpaidCount: Number(unpaid.total),
    outstandingAmount: Number(unpaid.amount),
    reason: restricted ? 'OUTSTANDING_PENALTY' : 'NO_OUTSTANDING_PENALTY',
  };
};

const isLatestCommandCurrent = (latest, authorized, reason) => {
  if (!latest) {
    return false;
  }

  return (
    latest.authorized === authorized &&
    latest.reason === reason &&
    new Date(latest.expires_at).getTime() > Date.now()
  );
};

const applyStateToDevice = async (device, { authorized, reason, expiresAt }) => {
  const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
  if (isLatestCommandCurrent(latest, authorized, reason)) {
    return {
      deviceId: device.id,
      deviceIdentifier: device.device_identifier,
      command: latest,
      skipped: true,
    };
  }

  const command = authorized
    ? await pumpControlService.authorizePump({ deviceId: device.id, reason, expiresAt })
    : await pumpControlService.revokePump({ deviceId: device.id, reason, expiresAt });

  return {
    deviceId: device.id,
    deviceIdentifier: device.device_identifier,
    command,
    skipped: false,
  };
};

const applyUserPumpState = async (userId, { reason, authorized, expiresAt = expiryFromNow() }) => {
  const devices = await deviceModel.listDevicesByUser(userId, { limit: 100, offset: 0 });
  const results = [];

  for (const device of devices) {
    results.push(await applyStateToDevice(device, { authorized, reason, expiresAt }));
  }

  return results;
};

const evaluateAfterPayment = async (userId) => {
  const state = await getRestrictionState(userId);
  const results = await applyUserPumpState(userId, {
    authorized: !state.restricted,
    reason: state.restricted ? 'OUTSTANDING_PENALTY' : 'PAYMENT_CONFIRMED',
  });

  return {
    ...state,
    authorized: !state.restricted,
    commands: results,
    pumpStatus: state.restricted ? 'restricted' : 'allowed',
  };
};

const renewExpiredAuthorizations = async (userId) => {
  const devices = await deviceModel.listDevicesByUser(userId, { limit: 100, offset: 0 });
  const results = [];

  for (const device of devices) {
    const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
    if (latest?.authorized && isExpired(latest.expires_at)) {
      // The most recent access grant was valid but has lapsed. Without a
      // renewal, a household with no payable penalty would be locked out
      // permanently. A prior revocation is never auto-renewed.
      const command = await pumpControlService.authorizePump({
        deviceId: device.id,
        reason: 'AUTO_RENEWED',
        expiresAt: expiryFromNow(),
      });
      results.push({
        deviceId: device.id,
        deviceIdentifier: device.device_identifier,
        command,
        skipped: false,
      });
    }
  }

  return results;
};

const evaluateAfterTelemetry = async (userId, { hasUnpaidPenalty = false } = {}) => {
  // Pump access is controlled by unpaid penalties. A paid or waived penalty
  // for the current period must not keep re-issuing a restriction after every
  // reading, otherwise the household has no payable record left to clear.
  if (!hasUnpaidPenalty) {
    const renewed = await renewExpiredAuthorizations(userId);
    return {
      restricted: false,
      authorized: renewed.length > 0 ? true : null,
      commands: renewed,
      pumpStatus: renewed.length > 0 ? 'allowed' : 'unchanged',
    };
  }

  const results = await applyUserPumpState(userId, {
    authorized: false,
    reason: 'OUTSTANDING_PENALTY',
  });

  return {
    restricted: true,
    authorized: false,
    commands: results,
    pumpStatus: 'restricted',
  };
};

const getPumpStatusForUser = async (userId) => {
  const devices = await deviceModel.listDevicesByUser(userId, { limit: 100, offset: 0 });
  if (!devices.length) {
    return { status: 'unlinked', devices: [] };
  }

  const deviceStates = [];
  for (const device of devices) {
    const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
    const expired = latest ? isExpired(latest.expires_at) : false;
    const status = derivePumpStatus(device, latest);
    deviceStates.push({
      deviceId: device.id,
      deviceIdentifier: device.device_identifier,
      status,
      commandId: latest?.command_id || null,
      reason: !latest
        ? null
        : expired
          ? 'COMMAND_EXPIRED'
          : latest.acknowledgement_status === 'failed'
            ? 'ACKNOWLEDGEMENT_FAILED'
            : latest.acknowledgement_status === 'expired'
              ? 'ACKNOWLEDGEMENT_EXPIRED'
              : latest.reason,
      expiresAt: latest?.expires_at || null,
      expired,
      acknowledgementStatus: latest?.acknowledgement_status || null,
    });
  }

  const restricted = deviceStates.some((device) => device.status === 'restricted');
  const allAllowed = deviceStates.every((device) => device.status === 'allowed');
  return {
    status: restricted ? 'restricted' : allAllowed ? 'allowed' : 'unknown',
    devices: deviceStates,
  };
};

const authorizePumpForUser = async (userId, reason = 'AUTHORIZED', expiresAt) => {
  const state = await getRestrictionState(userId);
  if (state.restricted) {
    return applyUserPumpState(userId, { authorized: false, reason: 'OUTSTANDING_PENALTY', expiresAt });
  }
  return applyUserPumpState(userId, { authorized: true, reason, expiresAt });
};

const authorizeDevicePump = async ({ deviceId, reason = 'AUTHORIZED', expiresAt }) => {
  const device = await deviceModel.getDeviceById(deviceId);
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }

  const state = await getRestrictionState(device.user_id);
  if (state.restricted) {
    throw new AppError(
      'The pump cannot be authorized while this household has an outstanding penalty.',
      409,
      'PUMP_RESTRICTED',
      state,
    );
  }

  return pumpControlService.authorizePump({ deviceId: device.id, reason, expiresAt });
};

module.exports = {
  getRestrictionState,
  applyUserPumpState,
  evaluateAfterPayment,
  evaluateAfterTelemetry,
  getPumpStatusForUser,
  authorizePumpForUser,
  authorizeDevicePump,
};

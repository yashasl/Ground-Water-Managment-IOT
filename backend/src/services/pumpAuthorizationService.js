const deviceModel = require('../models/deviceModel');
const penaltyModel = require('../models/penaltyModel');
const pumpCommandModel = require('../models/pumpCommandModel');
const pumpControlService = require('./pumpControlService');
const entitlementService = require('./entitlementService');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');
const { derivePumpStatus, isExpired } = require('../utils/derivePumpStatus');

const expiryFromNow = () => new Date(Date.now() + config.pumpCommandTtlSeconds * 1000).toISOString();

const RESTRICTION_MESSAGES = {
  OUTSTANDING_PENALTY: 'The pump cannot be authorized while this household has an outstanding penalty.',
  FREE_ALLOWANCE_EXHAUSTED:
    'The pump cannot be authorized: the free water allowance is used up and no additional water has been purchased.',
  TOTAL_WATER_BALANCE_EXHAUSTED:
    'The pump cannot be authorized: the total water balance (free + purchased) is 0 litres.',
  PAID_ENTITLEMENT_EXHAUSTED:
    'The pump cannot be authorized: the total water balance (free + purchased) is 0 litres.',
};

// Restrictions, in priority order: an unpaid penalty, then an exhausted water
// entitlement. A purchase never clears a penalty and a penalty payment never
// credits water.
const getRestrictionState = async (userId) => {
  const [unpaid, entitlement] = await Promise.all([
    penaltyModel.countUnpaidPenalties(userId),
    entitlementService.getEntitlement(userId),
  ]);
  const unpaidCount = Number(unpaid.total);
  const hasPenalty = unpaidCount > 0;
  const restricted = hasPenalty || entitlement.exhausted;

  let reason = 'NO_OUTSTANDING_PENALTY';
  if (hasPenalty) {
    reason = 'OUTSTANDING_PENALTY';
  } else if (entitlement.exhausted) {
    reason = entitlement.reason;
  }

  return {
    restricted,
    unpaidCount,
    outstandingAmount: Number(unpaid.amount),
    reason,
    entitlement,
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

const evaluateAfterPayment = async (userId, { authorizedReason = 'PAYMENT_CONFIRMED' } = {}) => {
  const state = await getRestrictionState(userId);
  // While still restricted, keep any existing revoke (e.g. an administrator's)
  // as the latest command so a later water purchase cannot lift it.
  const results = state.restricted
    ? await revokeUnlessAlreadyRevoked(userId, state.reason)
    : await applyUserPumpState(userId, { authorized: true, reason: authorizedReason });

  return {
    ...state,
    authorized: !state.restricted,
    commands: results,
    pumpStatus: state.restricted ? 'restricted' : 'allowed',
  };
};

// Revokes the backend issued on its own. Only these are lifted automatically
// once no restriction applies. Administrative revokes never are.
const AUTOMATIC_REVOKE_REASONS = [...entitlementService.EXHAUSTED_REASONS, 'OUTSTANDING_PENALTY'];

// Grants access to devices whose latest state was set automatically and no
// longer applies: never commanded, an expired grant, or a revoke issued
// because the water entitlement ran out. Administrative revokes and penalty
// revokes are never lifted here.
const reconcileUnrestrictedDevices = async (userId, authorizedReason) => {
  const devices = await deviceModel.listDevicesByUser(userId, { limit: 100, offset: 0 });
  const results = [];

  for (const device of devices) {
    const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
    let reason = null;

    if (!latest) {
      reason = authorizedReason;
    } else if (latest.authorized && isExpired(latest.expires_at)) {
      // The most recent access grant was valid but has lapsed. Without a
      // renewal, a household with no payable penalty would be locked out
      // permanently. A prior revocation is never auto-renewed.
      reason = 'AUTO_RENEWED';
    } else if (!latest.authorized && AUTOMATIC_REVOKE_REASONS.includes(latest.reason)) {
      reason = authorizedReason;
    }

    if (reason) {
      const command = await pumpControlService.authorizePump({
        deviceId: device.id,
        reason,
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

// Revokes every household device whose latest command is not already an
// unexpired revoke. An existing revoke (for example an administrative one)
// is kept as the latest command so its reason is not overwritten.
const revokeUnlessAlreadyRevoked = async (userId, reason) => {
  const devices = await deviceModel.listDevicesByUser(userId, { limit: 100, offset: 0 });
  const results = [];

  for (const device of devices) {
    const latest = await pumpCommandModel.getLatestCommandByDevice(device.id);
    if (latest && !latest.authorized && !isExpired(latest.expires_at)) {
      results.push({
        deviceId: device.id,
        deviceIdentifier: device.device_identifier,
        command: latest,
        skipped: true,
      });
      continue;
    }

    const command = await pumpControlService.revokePump({
      deviceId: device.id,
      reason,
      expiresAt: expiryFromNow(),
    });
    results.push({
      deviceId: device.id,
      deviceIdentifier: device.device_identifier,
      command,
      skipped: false,
    });
  }

  return results;
};

// Called after every stored reading and when a device reports online.
const evaluateAfterTelemetry = async (userId, { hasUnpaidPenalty, authorizedReason, now } = {}) => {
  let penaltyOutstanding = hasUnpaidPenalty;
  if (penaltyOutstanding === undefined) {
    const unpaid = await penaltyModel.countUnpaidPenalties(userId);
    penaltyOutstanding = Number(unpaid.total) > 0;
  }

  const entitlement = await entitlementService.getEntitlement(userId, now ? { now } : undefined);

  // Pump access is controlled by unpaid penalties and the water entitlement.
  // A paid or waived penalty for the current period must not keep re-issuing
  // a restriction after every reading.
  if (!penaltyOutstanding && !entitlement.exhausted) {
    const granted = await reconcileUnrestrictedDevices(userId, authorizedReason || entitlement.reason);
    return {
      restricted: false,
      authorized: granted.length > 0 ? true : null,
      commands: granted,
      pumpStatus: granted.length > 0 ? 'allowed' : 'unchanged',
      entitlement,
    };
  }

  const results = await revokeUnlessAlreadyRevoked(
    userId,
    penaltyOutstanding ? 'OUTSTANDING_PENALTY' : entitlement.reason,
  );

  return {
    restricted: true,
    authorized: false,
    commands: results,
    pumpStatus: 'restricted',
    entitlement,
  };
};

// After a verified water purchase. Unlike a penalty payment this never lifts
// an administrative revoke or penalty restriction (CLAUDE.md section 7).
const evaluateAfterWaterPurchase = async (userId) =>
  evaluateAfterTelemetry(userId, { authorizedReason: 'WATER_PURCHASE_CONFIRMED' });

// Once a pump is revoked for running out of water it stops sending
// telemetry, so nothing else would notice the free allowance resetting at the
// start of a new period. The device monitor sweep calls this every minute.
const reevaluateAutomaticallyRevokedHouseholds = async ({ now } = {}) => {
  const userIds = await pumpCommandModel.listUsersWithLatestRevokeReason(AUTOMATIC_REVOKE_REASONS);
  const results = [];
  for (const userId of userIds) {
    const result = await evaluateAfterTelemetry(userId, { now });
    if (result.authorized) {
      results.push({ userId, commands: result.commands.length });
    }
  }
  return results;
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
    return revokeUnlessAlreadyRevoked(userId, state.reason);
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
      RESTRICTION_MESSAGES[state.reason] || 'The pump cannot be authorized for this household.',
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
  evaluateAfterWaterPurchase,
  reevaluateAutomaticallyRevokedHouseholds,
  getPumpStatusForUser,
  authorizePumpForUser,
  authorizeDevicePump,
};

const isExpired = (expiresAt, now = Date.now()) => {
  if (!expiresAt) {
    return false;
  }

  const expiry = new Date(expiresAt).getTime();
  return Number.isFinite(expiry) && expiry <= now;
};

/**
 * Derive the read-only pump status shown to clients.
 *
 * The latest command is authoritative for access, but an observed restricted
 * state, a failed/expired acknowledgement, or command expiry always wins. A
 * pending command falls back to the device's last observed/target state.
 */
const derivePumpStatus = (device, latestCommand, now = Date.now()) => {
  const observed = device?.pump_state || 'unknown';

  if (!latestCommand) {
    return observed;
  }

  if (isExpired(latestCommand.expires_at, now)) {
    return 'restricted';
  }

  if (latestCommand.acknowledgement_status === 'failed') {
    return 'restricted';
  }

  if (latestCommand.acknowledgement_status === 'expired') {
    return 'restricted';
  }

  if (observed === 'restricted') {
    return 'restricted';
  }

  if (latestCommand.authorized) {
    return 'allowed';
  }

  return 'restricted';
};

module.exports = {
  derivePumpStatus,
  isExpired,
};

const deviceModel = require('../models/deviceModel');
const pumpCommandModel = require('../models/pumpCommandModel');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const { config } = require('../config/env');
const logger = require('../utils/logger');
const realtimeService = require('./realtimeService');

let timer = null;
let running = false;

const sweep = async () => {
  if (running) {
    return;
  }

  running = true;

  try {
    // Presence comes from MQTT status messages (online on connect, Last Will
    // "offline" on unexpected disconnect). This timeout is only a fallback for
    // firmware without a Last Will; DEVICE_OFFLINE_THRESHOLD_SECONDS=0 turns
    // it off. Status heartbeats count as activity, so an idle device with no
    // water flowing is not marked offline while it keeps publishing status.
    const threshold = config.deviceOfflineThresholdSeconds;
    const [devices, expiredCommands] = await Promise.all([
      threshold > 0 ? deviceModel.markStaleDevicesOffline(threshold) : Promise.resolve([]),
      pumpCommandModel.markExpiredCommands(),
    ]);

    if (devices.length > 0) {
      devices.forEach((device) => realtimeService.notifyUser(device.user_id, 'device'));
      logger.info('Marked stale devices offline.', {
        count: devices.length,
        thresholdSeconds: config.deviceOfflineThresholdSeconds,
        devices: devices.map((device) => device.device_identifier),
      });
    }

    if (expiredCommands.length > 0) {
      logger.info('Marked expired pump commands.', {
        count: expiredCommands.length,
        commandIds: expiredCommands.map((command) => command.command_id),
      });
    }
  } catch (error) {
    logger.error('Device offline sweep failed.', { message: error.message });
  }

  try {
    const restored = await pumpAuthorizationService.reevaluateAutomaticallyRevokedHouseholds();
    if (restored.length > 0) {
      logger.info('Re-authorized pumps after an allowance reset or cleared restriction.', {
        households: restored.length,
      });
    }
  } catch (error) {
    logger.error('Allowance reset re-evaluation failed.', { message: error.message });
  } finally {
    running = false;
  }
};

const start = () => {
  if (timer) {
    return;
  }

  sweep();
  timer = setInterval(sweep, 60 * 1000);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
};

const stop = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};

module.exports = {
  start,
  stop,
  sweep,
};

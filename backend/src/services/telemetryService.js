const deviceModel = require('../models/deviceModel');
const waterService = require('./waterService');
const pumpControlService = require('./pumpControlService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const mqttConfig = require('../config/mqtt');
const { config } = require('../config/env');
const realtimeService = require('./realtimeService');

const logger = require('../utils/logger');
const AppError = require('../utils/AppError');

const topicParts = (topic) => {
  const prefix = mqttConfig.prefix;
  if (!topic.startsWith(`${prefix}/`)) {
    return null;
  }

  const parts = topic.split('/');
  if (parts.length !== 3) {
    return null;
  }

  const [, deviceIdentifier, channel] = parts;
  if (!deviceIdentifier || !['telemetry', 'status', 'ack'].includes(channel)) {
    return null;
  }

  return { deviceIdentifier, channel };
};

const numberOrUndefined = (value) => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const validateTelemetryPayload = (payload, topicDeviceIdentifier) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError('Telemetry payload must be a JSON object.', 400, 'INVALID_TELEMETRY');
  }

  const deviceIdentifier = payload.deviceId || payload.device_id || topicDeviceIdentifier;
  if (!deviceIdentifier || typeof deviceIdentifier !== 'string') {
    throw new AppError('Telemetry device ID is required.', 400, 'INVALID_TELEMETRY');
  }

  if (topicDeviceIdentifier && deviceIdentifier !== topicDeviceIdentifier) {
    throw new AppError('Telemetry device ID does not match the topic.', 400, 'DEVICE_ID_MISMATCH');
  }

  const rawDelta = payload.deltaLitres ?? payload.delta_litres;
  const deltaLitres = numberOrUndefined(rawDelta);
  if ((rawDelta !== undefined && rawDelta !== null && deltaLitres === undefined) || deltaLitres < 0) {
    throw new AppError('Telemetry delta litres must be a non-negative number.', 400, 'INVALID_TELEMETRY');
  }

  const maxDelta = config.entitlement.maxReadingDeltaLitres;
  if (deltaLitres !== undefined && maxDelta > 0 && deltaLitres > maxDelta) {
    throw new AppError(
      `Telemetry delta litres exceeds the plausibility limit of ${maxDelta} L.`,
      422,
      'IMPLAUSIBLE_READING',
    );
  }

  // `sequence` is the field name in the CLAUDE.md contract; the other names
  // are kept for existing firmware/tests.
  const sequenceNumber = numberOrUndefined(payload.sequenceNumber ?? payload.sequence_number ?? payload.sequence);
  if (sequenceNumber !== undefined && (!Number.isInteger(sequenceNumber) || sequenceNumber < 0)) {
    throw new AppError('Telemetry sequence number must be a non-negative integer.', 400, 'INVALID_TELEMETRY');
  }

  // `readingId` is what the current ESP32 firmware sends.
  let eventId = payload.eventId || payload.event_id || payload.readingId || payload.reading_id;
  if (!eventId) {
    if (sequenceNumber === undefined) {
      throw new AppError('Telemetry event ID or sequence number is required.', 400, 'INVALID_TELEMETRY');
    }
    eventId = `${deviceIdentifier}-${sequenceNumber}`;
  }

  if (typeof eventId !== 'string' || eventId.length < 1 || eventId.length > 128) {
    throw new AppError('Telemetry event ID is invalid.', 400, 'INVALID_TELEMETRY');
  }

  const cumulativeLitres = numberOrUndefined(payload.cumulativeLitres ?? payload.cumulative_litres ?? payload.totalLitres);
  if (cumulativeLitres !== undefined && cumulativeLitres < 0) {
    throw new AppError('Cumulative litres must be non-negative.', 400, 'INVALID_TELEMETRY');
  }

  if (deltaLitres === undefined && cumulativeLitres === undefined) {
    throw new AppError(
      'Telemetry requires deltaLitres (preferred) or a cumulative totalLitres value.',
      400,
      'INVALID_TELEMETRY',
    );
  }

  const rawTimestamp = payload.deviceTimestamp || payload.device_timestamp || payload.timestamp;
  const deviceTimestamp = rawTimestamp ? new Date(rawTimestamp) : new Date();
  if (Number.isNaN(deviceTimestamp.getTime())) {
    throw new AppError('Telemetry timestamp is invalid.', 400, 'INVALID_TELEMETRY');
  }

  return {
    deviceIdentifier,
    eventId,
    sequenceNumber,
    deltaLitres,
    cumulativeLitres,
    deviceTimestamp: deviceTimestamp.toISOString(),
  };
};

const handleTelemetry = async (topicDeviceIdentifier, payload) => {
  const telemetry = validateTelemetryPayload(payload, topicDeviceIdentifier);
  const device = await deviceModel.getDeviceByIdentifier(telemetry.deviceIdentifier);

  if (!device) {
    logger.warn('Rejected telemetry from an unregistered device.', {
      deviceIdentifier: telemetry.deviceIdentifier,
    });
    return { accepted: false, reason: 'UNREGISTERED_DEVICE' };
  }

  const reading = await waterService.ingestReading({
    deviceId: device.id,
    userId: device.user_id,
    eventId: telemetry.eventId,
    sequenceNumber: telemetry.sequenceNumber,
    deltaLitres: telemetry.deltaLitres,
    cumulativeLitres: telemetry.cumulativeLitres,
    deviceTimestamp: telemetry.deviceTimestamp,
    trusted: true,
  });

  return {
    accepted: true,
    duplicate: Boolean(reading.is_duplicate),
    reading,
    device: {
      id: device.id,
      deviceIdentifier: device.device_identifier,
    },
  };
};

const normalizePumpState = (value) => {
  if (!value) {
    return undefined;
  }
  const normalized = String(value).toLowerCase();
  if (['allowed', 'on', 'running', 'authorized', 'true'].includes(normalized)) {
    return 'allowed';
  }
  if (['restricted', 'off', 'stopped', 'revoked', 'false'].includes(normalized)) {
    return 'restricted';
  }
  if (normalized === 'unknown') {
    return 'unknown';
  }
  return undefined;
};

const assertPayloadObject = (payload, errorCode) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError('MQTT payload must be a JSON object.', 400, errorCode);
  }
};

const handleStatus = async (topicDeviceIdentifier, payload) => {
  assertPayloadObject(payload, 'INVALID_DEVICE_STATUS');

  const device = await deviceModel.getDeviceByIdentifier(topicDeviceIdentifier);
  if (!device) {
    logger.warn('Rejected status from an unregistered device.', {
      deviceIdentifier: topicDeviceIdentifier,
    });
    return { accepted: false, reason: 'UNREGISTERED_DEVICE' };
  }

  const connectionStatus = payload.status || payload.connectionStatus || payload.connection_status;
  let rawConnectionStatus = connectionStatus === undefined ? 'online' : String(connectionStatus).toLowerCase();

  // The current ESP32 firmware reports its relay lock state in `status`
  // ("locked"/"unlocked"). A device that sends either is online.
  const LOCK_WORDS = { locked: 'restricted', unlocked: 'allowed' };
  const lockPumpState = LOCK_WORDS[rawConnectionStatus];
  if (lockPumpState) {
    rawConnectionStatus = 'online';
  }

  if (!['online', 'offline', 'unknown'].includes(rawConnectionStatus)) {
    throw new AppError(
      'Status connection value must be online, offline, unknown, locked, or unlocked.',
      400,
      'INVALID_DEVICE_STATUS',
    );
  }

  const rawPumpState = payload.pumpState ?? payload.pump_state ?? payload.pump;
  let pumpState = normalizePumpState(rawPumpState);
  if (rawPumpState !== undefined && pumpState === undefined) {
    throw new AppError('Status pump value is invalid.', 400, 'INVALID_DEVICE_STATUS');
  }

  // Firmware field `pumpOn` (boolean) is used when no pumpState is given;
  // it is more specific than the lock word, so it wins over it.
  if (rawPumpState === undefined) {
    if (typeof payload.pumpOn === 'boolean') {
      pumpState = payload.pumpOn ? 'allowed' : 'restricted';
    } else if (lockPumpState) {
      pumpState = lockPumpState;
    }
  }

  const firmwareVersion = payload.firmwareVersion || payload.firmware_version || payload.firmware;
  const rawError = payload.error ?? payload.lastError ?? payload.last_error ?? null;
  const lastError =
    rawError === null || rawError === undefined
      ? null
      : String(rawError).slice(0, 2000);

  await deviceModel.updateDeviceStatus(device.id, {
    connectionStatus: rawConnectionStatus,
    lastSeen: new Date().toISOString(),
    ...(pumpState ? { pumpState } : {}),
    ...(firmwareVersion ? { firmwareVersion: String(firmwareVersion).slice(0, 32) } : {}),
    lastError,
    lastStatus: payload,
  });
  realtimeService.notifyUser(device.user_id, 'device');

  // CLAUDE.md contract: { lastCommandId, acknowledged: true|false }.
  // Older shape: { commandId, acknowledgementStatus }.
  const commandId = payload.commandId || payload.command_id || payload.lastCommandId || payload.last_command_id;
  let acknowledgementStatus =
    payload.acknowledgementStatus || payload.acknowledgement_status || payload.ackStatus || payload.ack_status;
  if (!acknowledgementStatus && typeof payload.acknowledged === 'boolean') {
    acknowledgementStatus = payload.acknowledged ? 'acknowledged' : 'failed';
  }

  if (commandId && acknowledgementStatus) {
    try {
      await pumpControlService.acknowledgeCommand(commandId, {
        acknowledgementStatus: String(acknowledgementStatus).toLowerCase(),
        deviceId: device.id,
      });
    } catch (error) {
      logger.warn('Device status acknowledgement could not be applied.', {
        commandId,
        message: error.message,
      });
    }
  }

  // A device that comes online with no current command (for example a new
  // pump that defaults to OFF) needs the backend to decide its access.
  if (rawConnectionStatus === 'online') {
    try {
      await pumpAuthorizationService.evaluateAfterTelemetry(device.user_id);
    } catch (error) {
      logger.error('Pump authorization evaluation failed after device status.', {
        deviceId: device.id,
        message: error.message,
      });
    }
  }

  return { accepted: true, deviceId: device.id };
};

const handleAck = async (topicDeviceIdentifier, payload) => {
  assertPayloadObject(payload, 'INVALID_ACKNOWLEDGEMENT');

  const device = await deviceModel.getDeviceByIdentifier(topicDeviceIdentifier);
  if (!device) {
    logger.warn('Rejected acknowledgement from an unregistered device.', {
      deviceIdentifier: topicDeviceIdentifier,
    });
    return { accepted: false, reason: 'UNREGISTERED_DEVICE' };
  }

  const commandId = payload.commandId || payload.command_id || payload.lastCommandId;
  let acknowledgementStatus =
    payload.status || payload.acknowledgementStatus || payload.acknowledgement_status || payload.ackStatus;
  if (!acknowledgementStatus && typeof payload.acknowledged === 'boolean') {
    acknowledgementStatus = payload.acknowledged ? 'acknowledged' : 'failed';
  }

  if (!commandId || !acknowledgementStatus) {
    throw new AppError('Acknowledgement requires commandId and status.', 400, 'INVALID_ACKNOWLEDGEMENT');
  }

  const command = await pumpControlService.acknowledgeCommand(commandId, {
    acknowledgementStatus: String(acknowledgementStatus).toLowerCase(),
    deviceId: device.id,
  });

  return { accepted: true, command };
};

// Presence from a retained status message (typically the device's Last Will
// "offline" or its retained "online"). Only the connection status is applied;
// last_seen is not advanced because the message may be old.
const PRESENCE_WORDS = { online: 'online', offline: 'offline', unknown: 'unknown', locked: 'online', unlocked: 'online' };

const handlePresence = async (topicDeviceIdentifier, payload) => {
  assertPayloadObject(payload, 'INVALID_DEVICE_STATUS');
  const presence = PRESENCE_WORDS[String(payload.status ?? payload.connectionStatus ?? '').toLowerCase()];
  if (!presence) {
    return { accepted: false, reason: 'RETAINED_STATUS_WITHOUT_PRESENCE' };
  }
  const device = await deviceModel.getDeviceByIdentifier(topicDeviceIdentifier);
  if (!device) {
    return { accepted: false, reason: 'UNREGISTERED_DEVICE' };
  }
  if (device.connection_status !== presence) {
    await deviceModel.updateDeviceStatus(device.id, { connectionStatus: presence });
    realtimeService.notifyUser(device.user_id, 'device');
  }
  return { accepted: true, deviceId: device.id, presenceOnly: true, connectionStatus: presence };
};

const handleMessage = async (topic, payload, { retain = false } = {}) => {
  const parsedTopic = topicParts(topic);
  if (!parsedTopic) {
    logger.warn('Ignored MQTT message on an unsupported topic.', { topic });
    return null;
  }

  // The broker replays a retained message on every (re)subscribe, so it
  // describes some earlier moment:
  // - retained status: used for presence only (online/offline). This is how
  //   an MQTT Last Will "offline" or a retained "online" survives a backend
  //   restart. Pump state, acknowledgements and errors in it are ignored.
  // - retained ack: ignored.
  // - retained telemetry: processed; event IDs make a replay harmless.
  if (retain && parsedTopic.channel === 'status') {
    return handlePresence(parsedTopic.deviceIdentifier, payload);
  }
  if (retain && parsedTopic.channel === 'ack') {
    logger.warn('Ignored a retained MQTT acknowledgement (stale replay). Publish acks with retain=false.', { topic });
    return { accepted: false, reason: 'RETAINED_MESSAGE_IGNORED' };
  }

  if (parsedTopic.channel === 'telemetry') {
    return handleTelemetry(parsedTopic.deviceIdentifier, payload);
  }

  if (parsedTopic.channel === 'status') {
    return handleStatus(parsedTopic.deviceIdentifier, payload);
  }

  return handleAck(parsedTopic.deviceIdentifier, payload);
};

module.exports = {
  handlePresence,
  topicParts,
  validateTelemetryPayload,
  handleTelemetry,
  handleStatus,
  handleAck,
  handleMessage,
  normalizePumpState,
};

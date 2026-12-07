const waterService = require('../services/waterService');
const entitlementService = require('../services/entitlementService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const ingestReading = asyncHandler(async (req, res) => {
  const reading = await waterService.ingestReading({
    deviceId: req.body.device_id ?? req.body.deviceId,
    userId: req.user.id,
    eventId: req.body.event_id ?? req.body.eventId,
    sequenceNumber: req.body.sequence_number ?? req.body.sequenceNumber,
    deltaLitres: req.body.delta_litres ?? req.body.deltaLitres,
    cumulativeLitres: req.body.cumulative_litres ?? req.body.cumulativeLitres,
    deviceTimestamp: req.body.device_timestamp ?? req.body.deviceTimestamp,
  });
  return sendSuccess(res, {
    status: reading.is_duplicate ? 200 : 201,
    message: reading.is_duplicate ? 'Duplicate water reading ignored.' : 'Water reading recorded.',
    data: { reading },
  });
});

const getSummary = asyncHandler(async (req, res) => {
  const summary = await waterService.getSummary(req.user.id, req.query);
  return sendSuccess(res, { message: 'Water usage summary.', data: { summary } });
});

const getHistory = asyncHandler(async (req, res) => {
  const history = await waterService.getHistory(req.user.id, req.query);
  return sendSuccess(res, { message: 'Water usage history.', data: { history } });
});

const listReadings = asyncHandler(async (req, res) => {
  const readings = await waterService.listReadings(req.user.id, req.query);
  return sendSuccess(res, { message: 'Water readings.', data: { readings } });
});

const getEntitlement = asyncHandler(async (req, res) => {
  const entitlement = await entitlementService.getEntitlement(req.user.id);
  return sendSuccess(res, { message: 'Water entitlement.', data: { entitlement } });
});

module.exports = {
  getEntitlement,
  ingestReading,
  getSummary,
  getHistory,
  listReadings,
};

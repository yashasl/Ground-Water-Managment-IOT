const waterService = require('../services/waterService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const ingestReading = asyncHandler(async (req, res) => {
  const reading = await waterService.ingestReading({
    ...req.body,
    userId: req.user.id,
  });
  return sendSuccess(res, { status: 201, message: 'Water reading recorded.', data: { reading } });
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

module.exports = {
  ingestReading,
  getSummary,
  getHistory,
  listReadings,
};

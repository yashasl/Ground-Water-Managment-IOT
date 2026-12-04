const penaltyService = require('../services/penaltyService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const listPenalties = asyncHandler(async (req, res) => {
  const penalties = await penaltyService.listPenalties(req.user.id, {
    status: req.query.status,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Penalties.', data: { penalties } });
});

const getPenalty = asyncHandler(async (req, res) => {
  const penalty = await penaltyService.getPenalty(req.params.id, {
    userId: req.user.id,
    isAdmin: req.user.role === 'admin',
  });
  return sendSuccess(res, { message: 'Penalty.', data: { penalty } });
});

const generatePenalty = asyncHandler(async (req, res) => {
  const penalty = await penaltyService.generatePenaltyForPeriod(req.body);
  return sendSuccess(res, { status: 201, message: 'Penalty generated.', data: { penalty } });
});

const markPenaltyPaid = asyncHandler(async (req, res) => {
  const penalty = await penaltyService.markPenaltyPaid(req.params.id);
  return sendSuccess(res, { message: 'Penalty marked paid.', data: { penalty } });
});

const markPenaltyWaived = asyncHandler(async (req, res) => {
  const penalty = await penaltyService.markPenaltyWaived(req.params.id);
  return sendSuccess(res, { message: 'Penalty waived.', data: { penalty } });
});

module.exports = {
  listPenalties,
  getPenalty,
  generatePenalty,
  markPenaltyPaid,
  markPenaltyWaived,
};

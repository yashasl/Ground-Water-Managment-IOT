const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const realtimeService = require('../services/realtimeService');
const userModel = require('../models/userModel');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const router = express.Router();

// Exchange the JWT (Authorization header) for a 60-second, single-use ticket.
router.post(
  '/ticket',
  authenticate,
  asyncHandler(async (req, res) => {
    const ticket = realtimeService.createTicket(req.user.id);
    return sendSuccess(res, { message: 'Live update ticket.', data: ticket });
  }),
);

// Server-Sent Events stream for the ticket's household only.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = realtimeService.redeemTicket(req.query.ticket);
    if (!userId) {
      throw new AppError('Live update ticket is missing, used, or expired.', 401, 'INVALID_EVENTS_TICKET');
    }
    const user = await userModel.findById(userId);
    if (!user || user.account_status !== 'active') {
      throw new AppError('This account is not active.', 403, 'ACCOUNT_INACTIVE');
    }
    realtimeService.subscribe(req, res, userId);
  }),
);

module.exports = router;

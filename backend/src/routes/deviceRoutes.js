const express = require('express');
const deviceController = require('../controllers/deviceController');
const authenticate = require('../middleware/authMiddleware');
const requireAdmin = require('../middleware/adminMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  createDeviceValidation,
  updateDeviceStatusValidation,
  pumpCommandValidation,
  acknowledgeCommandValidation,
} = require('../validators/deviceValidator');

const router = express.Router();

router.use(authenticate);

router.get('/', deviceController.listDevices);
router.get('/status', deviceController.getDeviceStatus);
router.post('/', requireAdmin, createDeviceValidation, validateRequest, deviceController.createDevice);
router.get('/:id', deviceController.getDevice);
router.put('/:id/status', requireAdmin, updateDeviceStatusValidation, validateRequest, deviceController.updateDeviceStatus);
router.post('/:id/pump/authorize', requireAdmin, pumpCommandValidation, validateRequest, deviceController.authorizePump);
router.post('/:id/pump/revoke', requireAdmin, pumpCommandValidation, validateRequest, deviceController.revokePump);
router.get('/:id/commands', deviceController.listCommands);
router.put(
  '/commands/:commandId/acknowledge',
  requireAdmin,
  acknowledgeCommandValidation,
  validateRequest,
  deviceController.acknowledgeCommand,
);

module.exports = router;

const express = require('express');
const adminController = require('../controllers/adminController');
const authenticate = require('../middleware/authMiddleware');
const requireAdmin = require('../middleware/adminMiddleware');
const validateRequest = require('../middleware/validateRequest');
const {
  setAccountStatusValidation,
  setAllowanceAdminValidation,
} = require('../validators/adminValidator');

const router = express.Router();

router.use(authenticate, requireAdmin);

router.get('/dashboard', adminController.getDashboard);
router.get('/households', adminController.listHouseholds);
router.get('/users', adminController.listUsers);
router.put('/users/:userId/status', setAccountStatusValidation, validateRequest, adminController.setAccountStatus);
router.get('/devices', adminController.listDevicesAdmin);
router.get('/allowances', adminController.listAllowancesAdmin);
router.put('/allowances/:userId', setAllowanceAdminValidation, validateRequest, adminController.setAllowance);
router.get('/penalties', adminController.listPenaltiesAdmin);
router.get('/payments', adminController.listPaymentsAdmin);
router.get('/reports', adminController.getReports);

module.exports = router;

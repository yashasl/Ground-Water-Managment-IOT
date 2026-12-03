const express = require('express');
const allowanceController = require('../controllers/allowanceController');
const authenticate = require('../middleware/authMiddleware');
const requireAdmin = require('../middleware/adminMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { setAllowanceValidation } = require('../validators/allowanceValidator');

const router = express.Router();

router.use(authenticate, requireAdmin);

router.get('/', allowanceController.listAllowances);
router.get('/current', allowanceController.getCurrentAllowance);
router.put('/:userId', setAllowanceValidation, validateRequest, allowanceController.setAllowance);

module.exports = router;

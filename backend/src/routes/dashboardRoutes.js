const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const authenticate = require('../middleware/authMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/user', dashboardController.getUserDashboard);

module.exports = router;

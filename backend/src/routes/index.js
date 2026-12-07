const express = require('express');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const waterRoutes = require('./waterRoutes');
const allowanceRoutes = require('./allowanceRoutes');
const penaltyRoutes = require('./penaltyRoutes');
const paymentRoutes = require('./paymentRoutes');
const deviceRoutes = require('./deviceRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const adminRoutes = require('./adminRoutes');
const waterPurchaseRoutes = require('./waterPurchaseRoutes');
const eventsRoutes = require('./eventsRoutes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API is running.',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/water', waterRoutes);
router.use('/allowances', allowanceRoutes);
router.use('/penalties', penaltyRoutes);
router.use('/payments', paymentRoutes);
router.use('/devices', deviceRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/admin', adminRoutes);
router.use('/water-purchases', waterPurchaseRoutes);
router.use('/events', eventsRoutes);

module.exports = router;

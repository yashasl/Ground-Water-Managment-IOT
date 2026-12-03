const express = require('express');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const waterRoutes = require('./waterRoutes');
const allowanceRoutes = require('./allowanceRoutes');
const penaltyRoutes = require('./penaltyRoutes');
const paymentRoutes = require('./paymentRoutes');
const deviceRoutes = require('./deviceRoutes');
const adminRoutes = require('./adminRoutes');
const webhookRoutes = require('./webhookRoutes');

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
router.use('/admin', adminRoutes);
router.use('/webhooks', webhookRoutes);

module.exports = router;

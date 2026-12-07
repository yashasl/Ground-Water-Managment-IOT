import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { entitlement as mockEntitlement } from '../data/mockData';

// The browser only sends a pack ID. Price, litres, and crediting are decided
// by the backend after it verifies the payment with Razorpay.

const getOptions = async () =>
  withMockFallback(api.get('/water-purchases/options'), {
    purchasesEnabled: false,
    packsConfigured: false,
    razorpayConfigured: false,
    testMode: true,
    currency: 'INR',
    keyId: null,
    packs: [],
    entitlement: mockEntitlement,
  });

const getEntitlement = async () => {
  const data = await withMockFallback(api.get('/water/entitlement'), { entitlement: mockEntitlement });
  return data?.entitlement ?? data;
};

const createOrder = async (packId) => {
  const data = await withMockFallback(api.post('/water-purchases/orders', { pack_id: packId }), null);
  if (!data) {
    throw new Error('Water purchases are unavailable in demo mode.');
  }
  return data;
};

const verifyPurchase = async ({ orderId, paymentId, signature }) => {
  const data = await withMockFallback(
    api.post('/water-purchases/verify', { order_id: orderId, payment_id: paymentId, signature }),
    null,
  );
  if (!data) {
    throw new Error('Payment verification is unavailable in demo mode.');
  }
  return data;
};

const getHistory = async () => {
  const data = await withMockFallback(api.get('/water-purchases'), { purchases: [] });
  return data?.purchases ?? [];
};

const waterPurchaseService = {
  getOptions,
  getEntitlement,
  createOrder,
  verifyPurchase,
  getHistory,
};

export default waterPurchaseService;

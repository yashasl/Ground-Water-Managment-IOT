import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { mapPayment, mapPenalty } from '../utils/apiMappers';
import { outstandingPenalty, paymentHistory, paymentSummary } from '../data/mockData';

const getOutstandingPenalty = async () => {
  const data = await withMockFallback(api.get('/payments/outstanding'), { penalty: outstandingPenalty });
  // The API answers { penalty: null } when nothing is due; that must not
  // fall back to the wrapper object and render a fake zero-rupee penalty.
  const penalty = data && typeof data === 'object' && 'penalty' in data ? data.penalty : data;
  return penalty ? mapPenalty(penalty) : null;
};

const getHistory = async () => {
  const data = await withMockFallback(api.get('/payments/history'), { payments: paymentHistory });
  return (data?.payments || data || []).map(mapPayment);
};

const getSummary = async () => {
  const data = await withMockFallback(api.get('/payments/summary'), { summary: paymentSummary });
  return data?.summary ?? data;
};

const getConfig = async () => {
  const data = await withMockFallback(api.get('/payments/config'), {
    configured: false,
    testMode: null,
    keyId: null,
    currency: 'INR',
  });
  return data;
};

const createOrder = async (penaltyId) => {
  const data = await withMockFallback(
    api.post('/payments/create-order', { penalty_id: penaltyId }),
    null,
  );

  if (!data) {
    throw new Error('Razorpay order creation is unavailable in demo mode.');
  }

  return data;
};

const verifyPayment = async ({ orderId, paymentId, signature }) => {
  const data = await withMockFallback(
    api.post('/payments/verify', {
      order_id: orderId,
      payment_id: paymentId,
      signature,
    }),
    null,
  );

  if (!data) {
    throw new Error('Payment verification is unavailable in demo mode.');
  }

  return data;
};

const paymentService = {
  getOutstandingPenalty,
  getHistory,
  getSummary,
  getConfig,
  createOrder,
  verifyPayment,
};

export default paymentService;

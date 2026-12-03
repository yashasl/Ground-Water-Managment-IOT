import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { outstandingPenalty, paymentHistory, paymentSummary } from '../data/mockData';

const getOutstandingPenalty = () => withMockFallback(api.get('/payments/outstanding'), outstandingPenalty);

const getHistory = () => withMockFallback(api.get('/payments/history'), paymentHistory);

const getSummary = () => withMockFallback(api.get('/payments/summary'), paymentSummary);

const createDemoOrder = (payload) =>
  withMockFallback(api.post('/payments/demo-order', payload), {
    orderId: `order_demo_${Date.now().toString(36)}`,
    amount: payload.amount,
    currency: 'INR',
    status: 'created',
    mode: 'demo',
  });

const paymentService = {
  getOutstandingPenalty,
  getHistory,
  getSummary,
  createDemoOrder,
};

export default paymentService;

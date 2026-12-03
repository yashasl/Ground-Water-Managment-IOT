import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { currentUsage, dailyUsage, monthlyUsage, recentReadings, weeklyUsage } from '../data/mockData';

const getSummary = (params) => withMockFallback(api.get('/water/summary', { params }), currentUsage);

const getHistory = (params) =>
  withMockFallback(api.get('/water/history', { params }), {
    readings: recentReadings,
    dailyUsage,
    weeklyUsage,
    monthlyUsage,
    currentUsage,
  });

const waterService = {
  getSummary,
  getHistory,
};

export default waterService;

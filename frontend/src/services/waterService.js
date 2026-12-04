import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { mapWaterHistory } from '../utils/apiMappers';
import { currentUsage, dailyUsage, monthlyUsage, recentReadings, weeklyUsage } from '../data/mockData';

const getSummary = async (params) => {
  const data = await withMockFallback(api.get('/water/summary', { params }), { summary: currentUsage });
  return data?.summary ?? data;
};

const getHistory = async (params) => {
  const data = await withMockFallback(api.get('/water/history', { params }), {
    history: {
      readings: recentReadings,
      dailyUsage,
      weeklyUsage,
      monthlyUsage,
      currentUsage,
    },
  });

  return mapWaterHistory(data?.history ?? data);
};

const getReadings = async (params) => {
  const data = await withMockFallback(api.get('/water/readings', { params }), { readings: recentReadings });
  return data?.readings ?? data;
};

const waterService = {
  getSummary,
  getHistory,
  getReadings,
};

export default waterService;

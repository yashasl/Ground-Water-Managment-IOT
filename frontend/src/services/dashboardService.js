import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { userDashboard } from '../data/mockData';

const getUserDashboard = () => withMockFallback(api.get('/dashboard/user'), userDashboard);

const dashboardService = {
  getUserDashboard,
};

export default dashboardService;

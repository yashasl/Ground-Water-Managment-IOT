import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import {
  adminDashboard,
  adminDevices,
  adminPayments,
  adminPenalties,
  households,
  reportData,
} from '../data/mockData';

const getDashboard = () => withMockFallback(api.get('/admin/dashboard'), adminDashboard);

const getUsers = () => withMockFallback(api.get('/admin/users'), households);

const getDevices = () => withMockFallback(api.get('/admin/devices'), adminDevices);

const getAllowances = () => withMockFallback(api.get('/admin/allowances'), households);

const getPenalties = () => withMockFallback(api.get('/admin/penalties'), adminPenalties);

const getPayments = () => withMockFallback(api.get('/admin/payments'), adminPayments);

const getReports = () => withMockFallback(api.get('/admin/reports'), reportData);

const adminService = {
  getDashboard,
  getUsers,
  getDevices,
  getAllowances,
  getPenalties,
  getPayments,
  getReports,
};

export default adminService;

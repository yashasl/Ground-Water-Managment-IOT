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

const getHouseholds = async () => {
  const data = await withMockFallback(api.get('/admin/households'), { households });
  return data?.households ?? data;
};

const getUsers = getHouseholds;

const getDevices = async () => {
  const data = await withMockFallback(api.get('/admin/devices'), { devices: adminDevices });
  return data?.devices ?? data;
};

const getAllowances = getHouseholds;

const getPenalties = async () => {
  const data = await withMockFallback(api.get('/admin/penalties'), { penalties: adminPenalties });
  return data?.penalties ?? data;
};

const getPayments = async () => {
  const data = await withMockFallback(api.get('/admin/payments'), { payments: adminPayments });
  return data?.payments ?? data;
};

const getReports = async () => {
  const data = await withMockFallback(api.get('/admin/reports'), { report: reportData });
  return data?.report ?? data;
};

const updateAccountStatus = async (userId, accountStatus) => {
  const { data } = await api.put(`/admin/users/${userId}/status`, {
    account_status: accountStatus,
  });
  return data.data.user;
};

const createDevice = async ({ deviceName, deviceIdentifier, mqttClientId, userId }) => {
  const { data } = await api.post('/devices', {
    device_name: deviceName,
    device_identifier: deviceIdentifier,
    mqtt_client_id: mqttClientId || undefined,
    user_id: userId,
  });
  return data.data.device;
};

const markPenaltyPaid = async (penaltyId) => {
  const { data } = await api.put(`/penalties/${penaltyId}/pay`);
  return data.data.penalty;
};

const waivePenalty = async (penaltyId) => {
  const { data } = await api.put(`/penalties/${penaltyId}/waive`);
  return data.data.penalty;
};

const adminService = {
  getDashboard,
  getHouseholds,
  getUsers,
  getDevices,
  getAllowances,
  getPenalties,
  getPayments,
  getReports,
  updateAccountStatus,
  createDevice,
  markPenaltyPaid,
  waivePenalty,
};

export default adminService;

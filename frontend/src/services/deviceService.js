import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { device } from '../data/mockData';

const getDevice = (deviceId) => withMockFallback(api.get(`/devices/${deviceId}`), device);

const getDeviceStatus = () => withMockFallback(api.get('/devices/status'), device);

const deviceService = {
  getDevice,
  getDeviceStatus,
};

export default deviceService;

import api from './api';
import { withMockFallback } from '../utils/withMockFallback';
import { mapDevice } from '../utils/apiMappers';
import { device } from '../data/mockData';

const getDevice = async (deviceId) => {
  const data = await withMockFallback(api.get(`/devices/${deviceId}`), { device });
  return mapDevice(data?.device ?? data);
};

const getDeviceStatus = async () => {
  const data = await withMockFallback(api.get('/devices/status'), { device });
  return mapDevice(data?.device ?? data);
};

const deviceService = {
  getDevice,
  getDeviceStatus,
};

export default deviceService;

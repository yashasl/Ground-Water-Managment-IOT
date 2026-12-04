import api from './api';
import { mapUser } from '../utils/apiMappers';

const login = async (credentials) => {
  const { data } = await api.post('/auth/login', credentials);

  return { ...data.data, user: mapUser(data.data.user) };
};

const register = async (payload) => {
  const { data } = await api.post('/auth/register', payload);

  return { ...data.data, user: mapUser(data.data.user) };
};

const getMe = async () => {
  const { data } = await api.get('/auth/me');

  return { ...data.data, user: mapUser(data.data.user) };
};

const updateProfile = async (payload) => {
  const { data } = await api.put('/users/profile', payload);

  return { ...data.data, user: mapUser(data.data.user) };
};

const authService = {
  login,
  register,
  getMe,
  updateProfile,
};

export default authService;

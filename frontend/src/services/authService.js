import api from './api';

const login = async (credentials) => {
  const { data } = await api.post('/auth/login', credentials);

  return data.data;
};

const register = async (payload) => {
  const { data } = await api.post('/auth/register', payload);

  return data.data;
};

const getMe = async () => {
  const { data } = await api.get('/auth/me');

  return data.data;
};

const updateProfile = async (payload) => {
  const { data } = await api.put('/users/profile', payload);

  return data.data;
};

const authService = {
  login,
  register,
  getMe,
  updateProfile,
};

export default authService;

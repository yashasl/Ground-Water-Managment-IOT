const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';

export const withMockFallback = async (request, fallback) => {
  try {
    const response = await request;

    return response.data?.data ?? response.data;
  } catch (error) {
    const status = error.response?.status;

    if (!isDemoMode || status === 401 || status === 403) {
      throw error;
    }

    return fallback;
  }
};

export const demoMode = isDemoMode;

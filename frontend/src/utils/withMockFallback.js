export const withMockFallback = async (request, fallback) => {
  try {
    const response = await request;

    return response.data?.data ?? response.data;
  } catch (error) {
    if (error.response?.status === 401) {
      throw error;
    }

    return fallback;
  }
};

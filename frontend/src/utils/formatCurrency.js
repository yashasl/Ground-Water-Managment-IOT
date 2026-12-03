export const formatCurrency = (value, options = {}) => {
  const amount = Number(value) || 0;

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    ...options,
  }).format(amount);
};

export const formatNumber = (value) => new Intl.NumberFormat('en-IN').format(Number(value) || 0);

export const formatLitres = (value) => {
  const amount = Number(value) || 0;

  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(amount)} L`;
};

export const formatCompactLitres = (value) => {
  const amount = Number(value) || 0;

  if (amount >= 100000) {
    return `${(amount / 100000).toFixed(2)} lakh L`;
  }

  if (amount >= 1000) {
    return `${(amount / 1000).toFixed(1)}k L`;
  }

  return formatLitres(amount);
};

export const getUsagePercentage = (consumed, allowance) => {
  const limit = Number(allowance) || 0;

  if (!limit) {
    return 0;
  }

  return Math.round(((Number(consumed) || 0) / limit) * 100);
};

export const getUsageTone = (percentage) => {
  if (percentage > 100) {
    return 'danger';
  }

  if (percentage >= 90) {
    return 'warning';
  }

  return 'success';
};

// Entitlement volumes are small (the free allowance is 2 L), so keep 2 decimals.
export const formatPreciseLitres = (value) => {
  const amount = Number(value) || 0;

  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(amount)} L`;
};

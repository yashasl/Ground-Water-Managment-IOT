import api from './api';
import { withMockFallback } from '../utils/withMockFallback';

const updateAllowance = async (householdId, { allowance, rate = 0.05, warningThreshold = 90 }) => {
  const now = new Date();
  const data = await withMockFallback(
    api.put(`/admin/allowances/${householdId}`, {
      monthly_allowance_litres: Number(allowance),
      penalty_rate_per_litre: Number(rate),
      warning_threshold_percent: Number(warningThreshold),
      effective_month: now.getMonth() + 1,
      effective_year: now.getFullYear(),
    }),
    {
      allowance: {
        user_id: householdId,
        monthly_allowance_litres: Number(allowance),
        penalty_rate_per_litre: Number(rate),
        warning_threshold_percent: Number(warningThreshold),
        effective_month: now.getMonth() + 1,
        effective_year: now.getFullYear(),
      },
      updatedPenalties: 0,
    },
  );

  return data;
};

const allowanceService = {
  updateAllowance,
};

export default allowanceService;

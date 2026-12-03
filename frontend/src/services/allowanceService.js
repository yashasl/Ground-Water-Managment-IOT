import api from './api';
import { withMockFallback } from '../utils/withMockFallback';

const updateAllowance = (householdId, payload) =>
  withMockFallback(api.put(`/admin/allowances/${householdId}`, payload), {
    householdId,
    ...payload,
    updated: true,
  });

const allowanceService = {
  updateAllowance,
};

export default allowanceService;

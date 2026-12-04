const { query } = require('../config/db');

const COLUMNS = 'id, user_id, monthly_allowance_litres, penalty_rate_per_litre, warning_threshold_percent, effective_month, effective_year, created_at, updated_at';

const upsertAllowance = async ({
  userId,
  monthlyAllowanceLitres,
  penaltyRatePerLitre,
  warningThresholdPercent,
  effectiveMonth,
  effectiveYear,
}) => {
  const result = await query(
    `INSERT INTO water_allowances (user_id, monthly_allowance_litres, penalty_rate_per_litre, warning_threshold_percent, effective_month, effective_year)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, effective_year, effective_month)
     DO UPDATE SET
       monthly_allowance_litres = excluded.monthly_allowance_litres,
       penalty_rate_per_litre = excluded.penalty_rate_per_litre,
       warning_threshold_percent = excluded.warning_threshold_percent,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     RETURNING ${COLUMNS}`,
    [userId, monthlyAllowanceLitres, penaltyRatePerLitre, warningThresholdPercent, effectiveMonth, effectiveYear],
  );
  return result.rows[0];
};

const getAllowance = async (userId, { month, year } = {}, { client } = {}) => {
  const now = new Date();
  const effectiveMonth = month || now.getMonth() + 1;
  const effectiveYear = year || now.getFullYear();
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `SELECT ${COLUMNS}
     FROM water_allowances
     WHERE user_id = ? AND effective_month = ? AND effective_year = ?
     LIMIT 1`,
    [userId, effectiveMonth, effectiveYear],
  );
  return result.rows[0] || null;
};

const listAllowances = async ({ userId, limit = 50, offset = 0 } = {}) => {
  const conditions = [];
  const values = [];

  if (userId) {
    values.push(userId);
    conditions.push(`user_id = ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*) AS total FROM water_allowances ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT ${COLUMNS}
     FROM water_allowances
     ${whereClause}
     ORDER BY effective_year DESC, effective_month DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return {
    allowances: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

module.exports = {
  upsertAllowance,
  getAllowance,
  listAllowances,
};

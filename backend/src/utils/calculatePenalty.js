const calculatePenalty = ({ consumed, allowance, rate }) => {
  const allowed = Number(allowance || 0);
  const used = Number(consumed || 0);
  const penaltyRate = Number(rate || 0);
  const excess = Math.max(0, used - allowed);
  const penaltyAmount = Math.round((excess * penaltyRate + Number.EPSILON) * 100) / 100;
  return {
    allowed,
    consumed: used,
    excess,
    penaltyAmount,
    rate: penaltyRate,
    exceeded: excess > 0,
  };
};

module.exports = { calculatePenalty };

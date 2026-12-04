const badgeTones = {
  active: 'success',
  paid: 'success',
  online: 'success',
  verified: 'success',
  allowed: 'success',
  'within limit': 'success',
  inactive: 'neutral',
  'not due': 'neutral',
  offline: 'danger',
  failed: 'danger',
  exceeded: 'danger',
  restricted: 'danger',
  unpaid: 'warning',
  pending: 'warning',
  warning: 'warning',
  waived: 'info',
  created: 'info',
  refunded: 'warning',
};

const StatusBadge = ({ status, label }) => {
  const key = String(status || '').toLowerCase();
  const tone = badgeTones[key] || 'neutral';

  return <span className={`badge badge-${tone}`}>{label || status || 'Unknown'}</span>;
};

export default StatusBadge;

import StatusBadge from '../common/StatusBadge';

const PaymentStatus = ({ status, label }) => {
  return <StatusBadge status={status} label={label} />;
};

export default PaymentStatus;

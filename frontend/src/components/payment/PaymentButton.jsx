import { CreditCard } from 'lucide-react';

const PaymentButton = ({ children = 'Pay now', onClick, loading = false, disabled = false, variant = 'primary', showIcon = true }) => {
  return (
    <button type="button" className={`btn btn-${variant}`} onClick={onClick} disabled={loading || disabled}>
      {loading ? <span className="spinner spinner-sm" aria-hidden="true" /> : showIcon ? <CreditCard size={17} /> : null}
      <span>{loading ? 'Processing...' : children}</span>
    </button>
  );
};

export default PaymentButton;

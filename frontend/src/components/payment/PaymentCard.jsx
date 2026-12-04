import { CalendarDays, Info, ReceiptText } from 'lucide-react';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres } from '../../utils/formatWater';
import PaymentButton from './PaymentButton';
import StatusBadge from '../common/StatusBadge';

const PaymentCard = ({ penalty, onPay, paying = false }) => {
  if (!penalty) {
    return null;
  }

  return (
    <article className="card payment-card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Outstanding penalty</h3>
          <p className="card-subtitle">{penalty.id}</p>
        </div>
        <StatusBadge status={penalty.status} />
      </div>

      <div className="payment-amount">
        <span>Amount due</span>
        <strong>{formatCurrency(penalty.amount)}</strong>
      </div>

      <dl className="payment-breakdown">
        <div>
          <dt>Allowance</dt>
          <dd>{formatLitres(penalty.allowance)}</dd>
        </div>
        <div>
          <dt>Consumed</dt>
          <dd>{formatLitres(penalty.consumed)}</dd>
        </div>
        <div>
          <dt>Excess</dt>
          <dd>{formatLitres(penalty.excess)}</dd>
        </div>
        <div>
          <dt>Rate</dt>
          <dd>{formatCurrency(penalty.rate)} / L</dd>
        </div>
      </dl>

      <div className="payment-due">
        <CalendarDays size={16} />
        <span>
          Due on <strong>{penalty.dueDate}</strong>
        </span>
      </div>

      <div className="demo-checkout-note">
        <Info size={16} />
        <span>The backend creates the Razorpay order. The browser only opens Checkout and sends the signed result back for verification.</span>
      </div>

      <PaymentButton onClick={onPay} loading={paying} variant="primary">
        Pay {formatCurrency(penalty.amount)}
      </PaymentButton>

      <p className="payment-receipt-note">
        <ReceiptText size={14} />
        Payment history updates only after backend signature and amount verification.
      </p>
    </article>
  );
};

export default PaymentCard;

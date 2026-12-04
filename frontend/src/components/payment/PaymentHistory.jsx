import { formatCurrency } from '../../utils/formatCurrency';
import PaymentStatus from './PaymentStatus';
import EmptyState from '../common/EmptyState';

const PaymentHistory = ({ payments = [] }) => {
  if (!payments.length) {
    return <EmptyState title="No payment records" message="Razorpay orders, verified payments, failures, and refunds will appear here." />;
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Payment</th>
            <th>Period</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Date</th>
            <th>Method</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id}>
              <td>
                <div className="table-primary">{payment.id}</div>
                <div className="table-secondary">{payment.orderId}</div>
              </td>
              <td>{payment.period}</td>
              <td className="table-strong">{formatCurrency(payment.amount)}</td>
              <td>
                <PaymentStatus status={payment.status} />
              </td>
              <td>{payment.paidOn}</td>
              <td>{payment.method}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default PaymentHistory;

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Info,
  ReceiptText,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Loader from '../../components/common/Loader';
import Modal from '../../components/common/Modal';
import StatusBadge from '../../components/common/StatusBadge';
import PaymentCard from '../../components/payment/PaymentCard';
import PaymentHistory from '../../components/payment/PaymentHistory';
import paymentService from '../../services/paymentService';
import { formatCurrency } from '../../utils/formatCurrency';

const PaymentPage = () => {
  const [penalty, setPenalty] = useState(null);
  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let active = true;

    Promise.all([
      paymentService.getOutstandingPenalty(),
      paymentService.getHistory(),
      paymentService.getSummary(),
    ])
      .then(([penaltyResult, historyResult, summaryResult]) => {
        if (!active) {
          return;
        }

        setPenalty(penaltyResult);
        setPayments(historyResult);
        setSummary(summaryResult);
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSimulate = async (outcome) => {
    if (!penalty || processing) {
      return;
    }

    setProcessing(true);

    await new Promise((resolve) => {
      setTimeout(resolve, 850);
    });

    const paidOn = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const orderId = `order_demo_${Date.now().toString(36)}`;
    const recordId = `PAY-${new Date().getFullYear()}-${String(payments.length + 1).padStart(3, '0')}`;

    if (outcome === 'success') {
      const paidPayment = {
        id: recordId,
        orderId,
        period: penalty.period,
        amount: penalty.amount,
        status: 'paid',
        paidOn,
        method: 'Razorpay (demo)',
        receipt: `RCPT-1042-${recordId.slice(-2)}`,
      };

      setPayments((current) => [paidPayment, ...current]);
      setPenalty((current) => ({ ...current, status: 'paid' }));
      setSummary((current) => ({
        ...current,
        totalPaid: current.totalPaid + penalty.amount,
        paidThisYear: current.paidThisYear + 1,
        lastPaymentAmount: penalty.amount,
        lastPaymentDate: paidOn,
        outstanding: 0,
      }));
      setMessage({
        type: 'success',
        title: 'Demo payment successful',
        text: `${formatCurrency(penalty.amount)} was simulated for ${penalty.id}. No real money moved.`,
      });
    } else {
      const failedPayment = {
        id: recordId,
        orderId,
        period: penalty.period,
        amount: penalty.amount,
        status: 'failed',
        paidOn,
        method: 'Card (demo)',
        receipt: '-',
      };

      setPayments((current) => [failedPayment, ...current]);
      setMessage({
        type: 'danger',
        title: 'Demo payment failed',
        text: 'The simulated checkout failed. The penalty remains outstanding and no money moved.',
      });
    }

    setProcessing(false);
    setModalOpen(false);
  };

  if (loading || !penalty || !summary) {
    return (
      <div className="page">
        <Loader label="Loading payments and penalties..." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Billing"
        title="Payments & penalties"
        subtitle="Review outstanding penalties, simulate a checkout, and keep a clear record of every transaction."
        actions={
          <span className="badge badge-info">
            <ShieldCheck size={13} />
            Demo payment mode
          </span>
        }
      />

      {message ? (
        <div className={`alert alert-${message.type}`} role="status">
          <span className="alert-icon">
            {message.type === 'success' ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
          </span>
          <div>
            <strong>{message.title}</strong>
            <p>{message.text}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard
          label="Outstanding penalty"
          value={formatCurrency(summary.outstanding)}
          hint={penalty.status === 'unpaid' ? `Due ${penalty.dueDate}` : 'No unpaid penalty'}
          icon={Wallet}
          tone={summary.outstanding ? 'red' : 'green'}
        />
        <StatCard label="Total paid" value={formatCurrency(summary.totalPaid)} hint={`${summary.paidThisYear} successful demo payments`} icon={CreditCard} tone="teal" />
        <StatCard label="Last payment" value={formatCurrency(summary.lastPaymentAmount)} hint={summary.lastPaymentDate} icon={ReceiptText} tone="blue" />
        <StatCard label="Next due date" value={summary.nextDue} hint="Current cycle penalty" icon={CalendarDays} tone="amber" />
      </section>

      <section className="payment-layout">
        {penalty.status === 'unpaid' ? (
          <PaymentCard penalty={penalty} onPay={() => setModalOpen(true)} />
        ) : (
          <article className="card payment-paid-card">
            <span className="payment-paid-icon">
              <CheckCircle2 size={30} />
            </span>
            <h3>No outstanding penalty</h3>
            <p>
              {penalty.id} has been marked as paid in this demo session. Your household remains within the restricted
              pump policy until the backend confirms the payment.
            </p>
            <StatusBadge status={penalty.status} />
          </article>
        )}

        <article className="card payment-side-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">How demo checkout works</h3>
              <p className="card-subtitle">No Razorpay keys are used in the frontend</p>
            </div>
          </div>

          <ol className="payment-steps">
            <li>
              <span>1</span>
              <div>
                <strong>Review the penalty</strong>
                <p>Excess litres × the configured rate produce the amount due.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Simulate a result</strong>
                <p>Choose a successful or failed checkout in the demo dialog.</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Receipt is recorded locally</strong>
                <p>Payment history updates immediately for this browser session.</p>
              </div>
            </li>
          </ol>

          <div className="demo-checkout-note">
            <Info size={16} />
            <span>
              The production payment flow will create a backend order, verify the Razorpay signature, and only then
              update the penalty status.
            </span>
          </div>
        </article>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Payment history</h3>
            <p className="card-subtitle">Successful, failed, and pending demo transactions</p>
          </div>
          <span className="badge badge-neutral">{payments.length} records</span>
        </div>
        <PaymentHistory payments={payments} />
      </section>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!processing) {
            setModalOpen(false);
          }
        }}
        title="Demo checkout"
        subtitle={`Penalty ${penalty.id} · ${formatCurrency(penalty.amount)}`}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)} disabled={processing}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={() => handleSimulate('failure')} disabled={processing}>
              <XCircle size={17} />
              Simulate failure
            </button>
            <button type="button" className="btn btn-primary" onClick={() => handleSimulate('success')} disabled={processing}>
              {processing ? <span className="spinner spinner-sm" aria-hidden="true" /> : <CheckCircle2 size={17} />}
              {processing ? 'Processing...' : 'Simulate success'}
            </button>
          </>
        }
      >
        <div className="checkout-summary">
          <div>
            <span>Amount</span>
            <strong>{formatCurrency(penalty.amount)}</strong>
          </div>
          <div>
            <span>Excess usage</span>
            <strong>{penalty.excess.toLocaleString('en-IN')} L</strong>
          </div>
          <div>
            <span>Rate</span>
            <strong>{formatCurrency(penalty.rate)} / L</strong>
          </div>
        </div>
        <div className="alert alert-warning" role="note">
          <span className="alert-icon">
            <Info size={18} />
          </span>
          <div>
            <strong>This is a simulated checkout</strong>
            <p>No payment gateway is contacted and no money moves. Choose a result to update the demo payment history.</p>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default PaymentPage;

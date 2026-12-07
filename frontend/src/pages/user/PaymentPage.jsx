import { useCallback, useEffect, useState } from 'react';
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
import PaymentCard from '../../components/payment/PaymentCard';
import PaymentHistory from '../../components/payment/PaymentHistory';
import WaterPurchaseCard from '../../components/payment/WaterPurchaseCard';
import LiveIndicator from '../../components/common/LiveIndicator';
import useLiveUpdates from '../../hooks/useLiveUpdates';
import { useLocation } from 'react-router-dom';
import paymentService from '../../services/paymentService';
import waterPurchaseService from '../../services/waterPurchaseService';
import { useAuth } from '../../hooks/useAuth';
import { formatCurrency } from '../../utils/formatCurrency';
import { getRazorpayKeyId, loadRazorpayCheckout } from '../../utils/razorpay';

const emptySummary = {
  outstanding: 0,
  totalPaid: 0,
  paidThisYear: 0,
  lastPaymentAmount: 0,
  lastPaymentDate: null,
  nextDue: null,
};

const PaymentPage = () => {
  const { user } = useAuth();
  const [penalty, setPenalty] = useState(null);
  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState(emptySummary);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [waterOptions, setWaterOptions] = useState(null);
  // The registered phone number lets Razorpay skip its "enter mobile" step.
  const checkoutContact = String(user?.phone || '').replace(/[^0-9+]/g, '');
  const [buying, setBuying] = useState(false);
  const location = useLocation();

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    }
    setError('');

    try {
      const [penaltyResult, historyResult, summaryResult, configResult, waterOptionsResult] = await Promise.all([
        paymentService.getOutstandingPenalty(),
        paymentService.getHistory(),
        paymentService.getSummary(),
        paymentService.getConfig(),
        waterPurchaseService.getOptions(),
      ]);

      setWaterOptions(waterOptionsResult);
      setPenalty(penaltyResult);
      setPayments(historyResult);
      setSummary(summaryResult || emptySummary);
      setConfig(configResult);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Unable to load payments. Check that the API is running.',
      );
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live: payments, credits, readings and pump changes refresh this page
  // without a manual reload (at most every 3 s).
  const liveState = useLiveUpdates(() => loadData({ silent: true }), { minIntervalMs: 3000 });

  const handlePay = async () => {
    if (!penalty || processing) {
      return;
    }

    const keyId = getRazorpayKeyId();

    if (!keyId) {
      setMessage({
        type: 'danger',
        title: 'Razorpay key is missing',
        text: 'Set VITE_RAZORPAY_KEY_ID in frontend/.env to the public Razorpay key ID, then restart Vite.',
      });
      return;
    }

    if (config?.keyId && config.keyId !== keyId) {
      setMessage({
        type: 'danger',
        title: 'Razorpay key mismatch',
        text: 'VITE_RAZORPAY_KEY_ID does not match the key configured on the backend. Correct the environment files and restart both services before paying.',
      });
      return;
    }

    setProcessing(true);
    setMessage(null);

    try {
      const orderData = await paymentService.createOrder(penalty.id);
      const RazorpayCheckout = await loadRazorpayCheckout();
      const order = orderData.order;

      if (!order?.id) {
        throw new Error('The backend did not return a Razorpay order ID.');
      }

      const checkout = new RazorpayCheckout({
        key: keyId,
        amount: Number(order.amount),
        currency: order.currency || 'INR',
        name: 'Groundwater Management',
        description: `Water penalty ${penalty.period || penalty.id}`,
        order_id: order.id,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: checkoutContact,
        },
        notes: {
          penaltyId: penalty.id,
          householdId: user?.id || '',
        },
        theme: {
          color: '#1474c4',
        },
        handler: async (response) => {
          setProcessing(true);

          try {
            const result = await paymentService.verifyPayment({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            });

            const pumpRestricted = result?.pumpStatus?.pumpStatus === 'restricted';
            setMessage({
              type: 'success',
              title: 'Payment verified',
              text: pumpRestricted
                ? 'This penalty is paid, but the pump stays restricted because another unpaid penalty remains.'
                : 'Razorpay signature and amount were verified. The penalty is cleared and the pump authorization was re-checked.',
            });
            await loadData({ silent: true });
          } catch (verificationError) {
            setMessage({
              type: 'danger',
              title: 'Payment verification failed',
              text:
                verificationError.response?.data?.message ||
                verificationError.message ||
                'The payment could not be verified. Do not retry blindly; check the Razorpay dashboard and the local payment records.',
            });
            await loadData({ silent: true });
          } finally {
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setProcessing(false);
          },
        },
      });

      checkout.on('payment.failed', (response) => {
        setProcessing(false);
        setMessage({
          type: 'danger',
          title: 'Razorpay payment failed',
          text:
            response.error?.description ||
            response.error?.reason ||
            'The checkout failed. The penalty was not marked paid.',
        });
      });

      checkout.open();
    } catch (checkoutError) {
      setProcessing(false);
      setMessage({
        type: 'danger',
        title: 'Unable to start checkout',
        text:
          checkoutError.response?.data?.message ||
          checkoutError.message ||
          'Razorpay Checkout could not be opened.',
      });
    }
  };

  const handleBuyWater = async (litres) => {
    if (buying) {
      return;
    }

    const keyId = getRazorpayKeyId();
    if (!keyId || (waterOptions?.keyId && waterOptions.keyId !== keyId)) {
      setMessage({
        type: 'danger',
        title: 'Razorpay key is missing or mismatched',
        text: 'Set VITE_RAZORPAY_KEY_ID in frontend/.env to the same public key ID as the backend, then restart Vite.',
      });
      return;
    }

    setBuying(true);
    setMessage(null);

    try {
      const orderData = await waterPurchaseService.createOrder(litres);
      const RazorpayCheckout = await loadRazorpayCheckout();
      const order = orderData.order;

      const checkout = new RazorpayCheckout({
        key: keyId,
        amount: Number(order.amount),
        currency: order.currency || 'INR',
        name: 'Groundwater Management',
        description: `Additional water: ${orderData.litres ?? litres} L`,
        order_id: order.id,
        prefill: { name: user?.name || '', email: user?.email || '', contact: checkoutContact },
        theme: { color: '#1474c4' },
        handler: async (response) => {
          try {
            const result = await waterPurchaseService.verifyPurchase({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
            });
            const stillRestricted = result?.pump?.restricted;
            setMessage({
              type: 'success',
              title: 'Payment verified',
              text: stillRestricted
                ? `${result.purchase?.litres ?? litres} L credited, but the pump stays restricted because of another restriction (for example an unpaid penalty or an administrator stop).`
                : `${result.purchase?.litres ?? litres} L credited. The backend has sent a time-limited pump authorization; it takes effect when the meter acknowledges it.`,
            });
          } catch (verificationError) {
            setMessage({
              type: 'danger',
              title: 'Payment verification failed',
              text:
                verificationError.response?.data?.message ||
                verificationError.message ||
                'The payment could not be verified, so no water was credited. If money was debited, do not pay again: ask the administrator to check the Razorpay dashboard.',
            });
          } finally {
            setBuying(false);
            await loadData({ silent: true });
          }
        },
        modal: {
          ondismiss: () => setBuying(false),
        },
      });

      checkout.on('payment.failed', (response) => {
        setBuying(false);
        setMessage({
          type: 'danger',
          title: 'Razorpay payment failed',
          text: response.error?.description || 'The checkout failed. No water was credited.',
        });
      });

      checkout.open();
    } catch (checkoutError) {
      setBuying(false);
      setMessage({
        type: 'danger',
        title: 'Unable to start checkout',
        text: checkoutError.response?.data?.message || checkoutError.message || 'Razorpay Checkout could not be opened.',
      });
    }
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading payments and penalties..." />
      </div>
    );
  }

  const testMode = config?.testMode !== false;
  const configured = Boolean(config?.configured);
  const additionalOutstanding = Number(summary.outstanding || 0) - Number(penalty?.amount || 0);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Billing"
        title="Payments & penalties"
        subtitle="Buy additional water or pay a penalty through Razorpay. The backend calculates every amount and re-checks pump access after each verified payment."
        actions={
          <>
            <LiveIndicator state={liveState} />
            <span className={`badge ${configured ? 'badge-info' : 'badge-warning'}`}>
              <ShieldCheck size={13} />
              {configured ? (testMode ? 'Razorpay test mode' : 'Razorpay live mode') : 'Razorpay not configured'}
            </span>
          </>
        }
      />

      {error ? (
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <XCircle size={19} />
          </span>
          <div>
            <strong>Payment data unavailable</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : null}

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

      {!configured && !error ? (
        <div className="alert alert-warning" role="note">
          <span className="alert-icon">
            <Info size={19} />
          </span>
          <div>
            <strong>Razorpay backend credentials are missing</strong>
            <p>
              Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env, then restart the API.
              No order can be created until then.
            </p>
          </div>
        </div>
      ) : null}

      <WaterPurchaseCard
        options={waterOptions}
        onBuy={handleBuyWater}
        buying={buying}
        focusOnMount={location.hash === '#buy-water'}
      />

      <section className="stats-grid">
        <StatCard
          label="Outstanding penalty"
          value={formatCurrency(summary.outstanding)}
          hint={penalty ? `Next due ${penalty.dueDate}` : 'No unpaid penalty'}
          icon={Wallet}
          tone={summary.outstanding ? 'red' : 'green'}
        />
        <StatCard
          label="Total paid"
          value={formatCurrency(summary.totalPaid)}
          hint={`${summary.paidThisYear} verified payment${summary.paidThisYear === 1 ? '' : 's'} this year`}
          icon={CreditCard}
          tone="teal"
        />
        <StatCard
          label="Last payment"
          value={formatCurrency(summary.lastPaymentAmount)}
          hint={summary.lastPaymentDate ? new Date(summary.lastPaymentDate).toLocaleDateString('en-IN') : 'No payment yet'}
          icon={ReceiptText}
          tone="blue"
        />
        <StatCard
          label="Next due date"
          value={summary.nextDue || 'No penalty due'}
          hint="Current cycle penalty"
          icon={CalendarDays}
          tone="amber"
        />
      </section>

      <section className="payment-layout">
        {penalty ? (
          <PaymentCard penalty={penalty} onPay={handlePay} paying={processing} />
        ) : (
          <article className="card payment-paid-card">
            <span className="payment-paid-icon">
              <CheckCircle2 size={30} />
            </span>
            <h3>No outstanding penalty</h3>
            <p>
              There is no unpaid penalty for this household. Water usage and payment records remain available below.
            </p>
            <span className="badge badge-success">All clear</span>
          </article>
        )}

        <article className="card payment-side-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">How Razorpay checkout works</h3>
              <p className="card-subtitle">The backend remains the source of truth</p>
            </div>
          </div>

          <ol className="payment-steps">
            <li>
              <span>1</span>
              <div>
                <strong>Backend creates the order</strong>
                <p>The payable amount is read from the stored penalty in SQLite.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Razorpay Checkout opens</strong>
                <p>Only the public Razorpay key ID is used in the browser. The key secret never reaches the frontend.</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Signature and amount are verified</strong>
                <p>
                  The backend verifies the signature, fetches the captured payment, clears the penalty, and re-checks all
                  remaining restrictions before authorizing the pump.
                </p>
              </div>
            </li>
          </ol>

          {additionalOutstanding > 0.01 ? (
            <div className="demo-checkout-note">
              <Info size={16} />
              <span>
                Another unpaid penalty of {formatCurrency(additionalOutstanding)} remains. Paying this penalty clears one
                record, then the backend re-checks whether the pump can be authorized.
              </span>
            </div>
          ) : (
            <div className="demo-checkout-note">
              <Info size={16} />
              <span>
                {!configured
                  ? 'Razorpay credentials are not configured on the backend. No checkout can be started.'
                  : testMode
                    ? 'Razorpay test mode does not move real money. Use Razorpay test cards or UPI test credentials.'
                    : 'Razorpay live mode is enabled. A successful payment moves real money and is verified by the backend.'}
              </span>
            </div>
          )}
        </article>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Payment history</h3>
            <p className="card-subtitle">Orders, verified payments, failures, and refunds</p>
          </div>
          <span className="badge badge-neutral">{payments.length} records</span>
        </div>
        <PaymentHistory payments={payments} />
      </section>
    </div>
  );
};

export default PaymentPage;

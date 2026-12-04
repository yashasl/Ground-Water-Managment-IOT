import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, ReceiptText, Search, XCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';
import { formatCurrency } from '../../utils/formatCurrency';

const ManagePayments = () => {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getPayments()
      .then((result) => {
        if (active) {
          setPayments(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setLoadError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load the payment register.',
          );
        }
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

  const filteredPayments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return payments.filter((payment) => {
      const matchesQuery =
        !normalizedQuery ||
        payment.household.toLowerCase().includes(normalizedQuery) ||
        payment.id.toLowerCase().includes(normalizedQuery) ||
        payment.orderId.toLowerCase().includes(normalizedQuery);
      const matchesStatus = statusFilter === 'all' || payment.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [payments, query, statusFilter]);

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading payment register..." />
      </div>
    );
  }

  const paid = payments.filter((payment) => payment.status === 'paid');
  const totalCollected = paid.reduce((sum, payment) => sum + payment.amount, 0);
  const failedCount = payments.filter((payment) => payment.status === 'failed').length;
  const refundedCount = payments.filter((payment) => payment.status === 'refunded').length;
  const pendingCount = payments.filter((payment) => ['created', 'pending'].includes(payment.status)).length;
  const averagePayment = paid.length ? totalCollected / paid.length : 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Collections"
        title="Payment register"
        subtitle="Review Razorpay orders and verified transactions across households, including failed and refunded records."
      />

      {loadError ? (
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div>
            <strong>Payment data unavailable</strong>
            <p>{loadError}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Total collected" value={formatCurrency(totalCollected)} hint={`${paid.length} verified payments`} icon={CreditCard} tone="green" />
        <StatCard label="Average payment" value={formatCurrency(averagePayment)} hint="Per successful transaction" icon={ReceiptText} tone="blue" />
        <StatCard label="Failed attempts" value={failedCount} hint={`${pendingCount} order${pendingCount === 1 ? '' : 's'} pending`} icon={XCircle} tone="red" />
        <StatCard label="Refunded" value={refundedCount} hint="Gateway refund processed" icon={CheckCircle2} tone="teal" />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Transactions</h3>
            <p className="card-subtitle">{filteredPayments.length} matching payments</p>
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search household, payment, order"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search payments"
              />
            </div>
            <select className="form-select toolbar-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter payment status">
              <option value="all">All statuses</option>
              <option value="created">Created</option>
              <option value="paid">Paid</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </div>

        {filteredPayments.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Household</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Method</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      <div className="table-primary">{payment.id}</div>
                      <div className="table-secondary table-mono">{payment.orderId}</div>
                    </td>
                    <td>
                      <div className="table-primary">{payment.household}</div>
                      <div className="table-secondary">{payment.householdId}</div>
                    </td>
                    <td>{payment.period}</td>
                    <td className="table-strong">{formatCurrency(payment.amount)}</td>
                    <td>
                      <StatusBadge status={payment.status} />
                    </td>
                    <td>{payment.paidOn}</td>
                    <td>{payment.method}</td>
                    <td>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(payment)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No payments found" message="Try a different search term or clear the status filter." />
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.id || 'Payment'}
        subtitle={selected?.household}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setSelected(null)}>
            Close
          </button>
        }
      >
        {selected ? (
          <>
            <dl className="detail-grid">
              <div>
                <dt>Order ID</dt>
                <dd className="table-mono">{selected.orderId}</dd>
              </div>
              <div>
                <dt>Household ID</dt>
                <dd>{selected.householdId}</dd>
              </div>
              <div>
                <dt>Period</dt>
                <dd>{selected.period}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{formatCurrency(selected.amount)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
              <div>
                <dt>Method</dt>
                <dd>{selected.method}</dd>
              </div>
              <div>
                <dt>Razorpay payment ID</dt>
                <dd className="table-mono">{selected.razorpayPaymentId || 'Not captured'}</dd>
              </div>
              <div>
                <dt>Recorded on</dt>
                <dd>{selected.paidOn}</dd>
              </div>
            </dl>
            <div className="demo-checkout-note">
              <CreditCard size={16} />
              <span>Amount and status are read from the backend payment record. Checkout verification must confirm success.</span>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
};

export default ManagePayments;

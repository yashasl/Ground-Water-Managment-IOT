import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDollarSign, Search, ShieldOff, Wallet } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres } from '../../utils/formatWater';

const ManagePenalties = () => {
  const [penalties, setPenalties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getPenalties()
      .then((result) => {
        if (active) {
          setPenalties(result);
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

  const filteredPenalties = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return penalties.filter((penalty) => {
      const matchesQuery =
        !normalizedQuery ||
        penalty.household.toLowerCase().includes(normalizedQuery) ||
        penalty.id.toLowerCase().includes(normalizedQuery);
      const matchesStatus = statusFilter === 'all' || penalty.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [penalties, query, statusFilter]);

  const updateStatus = (penalty, status) => {
    setPenalties((current) => current.map((item) => (item.id === penalty.id ? { ...item, status } : item)));
    setSelected((current) => (current?.id === penalty.id ? { ...current, status } : current));
    setNotice(`${penalty.id} was marked ${status} in this demo session.`);
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading penalties..." />
      </div>
    );
  }

  const outstanding = penalties.filter((penalty) => penalty.status === 'unpaid').reduce((sum, penalty) => sum + penalty.amount, 0);
  const unpaidCount = penalties.filter((penalty) => penalty.status === 'unpaid').length;
  const collected = penalties.filter((penalty) => penalty.status === 'paid').reduce((sum, penalty) => sum + penalty.amount, 0);
  const waivedCount = penalties.filter((penalty) => penalty.status === 'waived').length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Enforcement"
        title="Penalties"
        subtitle="Review excess-usage penalties, mark demo payments, and waive charges when an administrator approves."
      />

      {notice ? (
        <div className="alert alert-success" role="status">
          <span className="alert-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <strong>Penalty updated</strong>
            <p>{notice}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Outstanding" value={formatCurrency(outstanding)} hint={`${unpaidCount} unpaid penalties`} icon={Wallet} tone="red" />
        <StatCard label="Collected" value={formatCurrency(collected)} hint="Paid penalties" icon={CircleDollarSign} tone="green" />
        <StatCard label="Unpaid count" value={unpaidCount} hint="Needs follow-up" icon={AlertTriangle} tone="amber" />
        <StatCard label="Waived" value={waivedCount} hint="Administrator exceptions" icon={ShieldOff} tone="violet" />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Penalty register</h3>
            <p className="card-subtitle">{filteredPenalties.length} matching penalties</p>
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search household or penalty ID"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search penalties"
              />
            </div>
            <select className="form-select toolbar-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter penalty status">
              <option value="all">All statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
              <option value="waived">Waived</option>
            </select>
          </div>
        </div>

        {filteredPenalties.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Penalty</th>
                  <th>Household</th>
                  <th>Period</th>
                  <th>Excess</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Due date</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredPenalties.map((penalty) => (
                  <tr key={penalty.id}>
                    <td className="table-mono">{penalty.id}</td>
                    <td>
                      <div className="table-primary">{penalty.household}</div>
                      <div className="table-secondary">{penalty.householdId}</div>
                    </td>
                    <td>{penalty.period}</td>
                    <td>{formatLitres(penalty.excess)}</td>
                    <td className="table-strong">{formatCurrency(penalty.amount)}</td>
                    <td>
                      <StatusBadge status={penalty.status} />
                    </td>
                    <td>{penalty.dueDate}</td>
                    <td>
                      <div className="table-actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(penalty)}>
                          View
                        </button>
                        {penalty.status === 'unpaid' ? (
                          <button type="button" className="btn btn-sm btn-secondary" onClick={() => updateStatus(penalty, 'paid')}>
                            Mark paid
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No penalties found" message="Try a different search term or clear the status filter." />
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.id || 'Penalty'}
        subtitle={selected?.household}
        footer={
          selected ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
              {selected.status === 'unpaid' ? (
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => updateStatus(selected, 'waived')}>
                    <ShieldOff size={17} />
                    Waive
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => updateStatus(selected, 'paid')}>
                    <CheckCircle2 size={17} />
                    Mark paid
                  </button>
                </>
              ) : null}
            </>
          ) : null
        }
      >
        {selected ? (
          <>
            <dl className="detail-grid">
              <div>
                <dt>Household</dt>
                <dd>{selected.household}</dd>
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
                <dt>Excess usage</dt>
                <dd>{formatLitres(selected.excess)}</dd>
              </div>
              <div>
                <dt>Rate</dt>
                <dd>{formatCurrency(selected.rate)} / L</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{formatCurrency(selected.amount)}</dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{selected.dueDate}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
            </dl>
            <div className="demo-checkout-note">
              <AlertTriangle size={16} />
              <span>This penalty register is simulated. Payment verification will be handled by the backend phase.</span>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
};

export default ManagePenalties;

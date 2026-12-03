import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gauge, Search, TrendingUp, Waves } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';
import allowanceService from '../../services/allowanceService';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatCompactLitres, formatLitres, getUsagePercentage } from '../../utils/formatWater';

const ManageAllowances = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [usageFilter, setUsageFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [allowanceInput, setAllowanceInput] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getAllowances()
      .then((result) => {
        if (active) {
          setRows(result);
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

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesQuery =
        !normalizedQuery || row.name.toLowerCase().includes(normalizedQuery) || row.id.toLowerCase().includes(normalizedQuery);
      const matchesUsage = usageFilter === 'all' || row.status === usageFilter;

      return matchesQuery && matchesUsage;
    });
  }, [query, rows, usageFilter]);

  const openEditor = (row) => {
    setSelected(row);
    setAllowanceInput(String(row.allowance));
    setFormError('');
  };

  const handleSave = async () => {
    const nextAllowance = Number(allowanceInput);

    if (!Number.isFinite(nextAllowance) || nextAllowance <= 0) {
      setFormError('Enter a positive allowance in litres.');
      return;
    }

    setSaving(true);

    try {
      await allowanceService.updateAllowance(selected.id, { allowance: nextAllowance });

      setRows((current) =>
        current.map((row) => {
          if (row.id !== selected.id) {
            return row;
          }

          const percentage = getUsagePercentage(row.consumed, nextAllowance);
          const status = percentage > 100 ? 'Exceeded' : percentage >= 90 ? 'Warning' : 'Within limit';
          const excess = Math.max(row.consumed - nextAllowance, 0);
          const penalty = Number((excess * 0.05).toFixed(2));

          return {
            ...row,
            allowance: nextAllowance,
            status,
            pump: excess > 0 ? 'Restricted' : 'Allowed',
            penalty,
          };
        }),
      );

      setNotice(`${selected.name}'s allowance was updated to ${formatLitres(nextAllowance)} in this demo session.`);
      setSelected(null);
      setFormError('');
    } catch (error) {
      setFormError(error.response?.data?.message || 'Unable to update the allowance.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading allowances..." />
      </div>
    );
  }

  const totalAllowance = rows.reduce((sum, row) => sum + row.allowance, 0);
  const totalConsumed = rows.reduce((sum, row) => sum + row.consumed, 0);
  const averageUsage = Math.round(rows.reduce((sum, row) => sum + getUsagePercentage(row.consumed, row.allowance), 0) / rows.length);
  const exceeded = rows.filter((row) => row.status === 'Exceeded').length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Policy"
        title="Water allowances"
        subtitle="Review and adjust household cycle allowances. Changes recompute usage status and pump authorization."
      />

      {notice ? (
        <div className="alert alert-success" role="status">
          <span className="alert-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <strong>Allowance updated</strong>
            <p>{notice}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Total allowance" value={formatCompactLitres(totalAllowance)} hint="Across households" icon={Gauge} tone="blue" />
        <StatCard label="Total consumed" value={formatCompactLitres(totalConsumed)} hint="Current cycle" icon={Waves} tone="teal" />
        <StatCard label="Average usage" value={`${averageUsage}%`} hint="Of allocated allowance" icon={TrendingUp} tone={averageUsage > 100 ? 'red' : 'green'} />
        <StatCard label="Exceeded" value={exceeded} hint="Pump restricted" icon={AlertTriangle} tone="amber" />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Allowance register</h3>
            <p className="card-subtitle">{filteredRows.length} matching households</p>
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search household"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search allowances"
              />
            </div>
            <select className="form-select toolbar-select" value={usageFilter} onChange={(event) => setUsageFilter(event.target.value)} aria-label="Filter usage status">
              <option value="all">All usage</option>
              <option value="Within limit">Within limit</option>
              <option value="Warning">Warning</option>
              <option value="Exceeded">Exceeded</option>
            </select>
          </div>
        </div>

        {filteredRows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Household</th>
                  <th>Allowance</th>
                  <th>Consumed</th>
                  <th>Usage</th>
                  <th>Status</th>
                  <th>Pump</th>
                  <th>Penalty</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const percentage = getUsagePercentage(row.consumed, row.allowance);

                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="table-primary">{row.name}</div>
                        <div className="table-secondary">{row.id} · {row.deviceId}</div>
                      </td>
                      <td>{formatLitres(row.allowance)}</td>
                      <td className="table-strong">{formatLitres(row.consumed)}</td>
                      <td>
                        <div className="inline-usage">
                          <span>{percentage}%</span>
                          <span className="mini-meter">
                            <span
                              className={`mini-meter-fill ${percentage > 100 ? 'mini-danger' : percentage >= 90 ? 'mini-warning' : 'mini-success'}`}
                              style={{ width: `${Math.min(percentage, 100)}%` }}
                            />
                          </span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={row.status} />
                      </td>
                      <td>
                        <StatusBadge status={row.pump} />
                      </td>
                      <td>{formatCurrency(row.penalty)}</td>
                      <td>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditor(row)}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No allowances found" message="Try a different search term or clear the usage filter." />
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Edit allowance"
        subtitle={selected ? `${selected.name} · ${selected.id}` : ''}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? <span className="spinner spinner-sm" aria-hidden="true" /> : null}
              {saving ? 'Saving...' : 'Save allowance'}
            </button>
          </>
        }
      >
        {selected ? (
          <form className="modal-form" onSubmit={(event) => event.preventDefault()}>
            {formError ? (
              <div className="alert alert-danger" role="alert">
                <span className="alert-icon">
                  <Gauge size={18} />
                </span>
                <div>
                  <strong>Could not save allowance</strong>
                  <p>{formError}</p>
                </div>
              </div>
            ) : null}

            <div className="edit-summary">
              <div>
                <span>Current allowance</span>
                <strong>{formatLitres(selected.allowance)}</strong>
              </div>
              <div>
                <span>Consumed</span>
                <strong>{formatLitres(selected.consumed)}</strong>
              </div>
              <div>
                <span>Current usage</span>
                <strong>{getUsagePercentage(selected.consumed, selected.allowance)}%</strong>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="allowance-input">
                New allowance (litres)
              </label>
              <input
                id="allowance-input"
                type="number"
                min="1"
                step="100"
                className="form-input"
                value={allowanceInput}
                onChange={(event) => {
                  setAllowanceInput(event.target.value);
                  setFormError('');
                }}
              />
              <p className="form-hint">The penalty rate is ₹0.05 per excess litre in this demo.</p>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
};

export default ManageAllowances;

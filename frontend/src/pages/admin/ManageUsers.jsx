import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, UserCheck, UserX, Users } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres, getUsagePercentage } from '../../utils/formatWater';

const ManageUsers = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [usageFilter, setUsageFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getUsers()
      .then((result) => {
        if (!active) {
          return;
        }

        setUsers(
          result.map((row) => ({
            ...row,
            accountStatus: row.accountStatus || row.account_status || 'active',
          })),
        );
      })
      .catch((requestError) => {
        if (active) {
          setLoadError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load households.',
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

  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return users.filter((user) => {
      const matchesQuery =
        !normalizedQuery ||
        user.name.toLowerCase().includes(normalizedQuery) ||
        user.email.toLowerCase().includes(normalizedQuery) ||
        user.id.toLowerCase().includes(normalizedQuery) ||
        user.deviceId.toLowerCase().includes(normalizedQuery);
      const matchesAccount = accountFilter === 'all' || user.accountStatus === accountFilter;
      const matchesUsage = usageFilter === 'all' || user.status === usageFilter;

      return matchesQuery && matchesAccount && matchesUsage;
    });
  }, [accountFilter, query, usageFilter, users]);

  const toggleAccount = async (user) => {
    const nextStatus = user.accountStatus === 'active' ? 'inactive' : 'active';

    try {
      await adminService.updateAccountStatus(user.id, nextStatus);
      setUsers((current) => current.map((item) => (item.id === user.id ? { ...item, accountStatus: nextStatus } : item)));
      setSelected((current) => (current?.id === user.id ? { ...current, accountStatus: nextStatus } : current));
      setNotice(`${user.name} was marked ${nextStatus} by the backend.`);
    } catch (error) {
      setNotice(
        error.response?.data?.message ||
          error.message ||
          'The account status could not be updated.',
      );
    }
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading households..." />
      </div>
    );
  }

  const activeCount = users.filter((user) => user.accountStatus === 'active').length;
  const inactiveCount = users.length - activeCount;
  const exceededCount = users.filter((user) => user.status === 'Exceeded').length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Households"
        title="Manage households"
        subtitle="Search, review, and activate or deactivate resident accounts. Allowance edits live on the allowances page."
      />

      {loadError ? (
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div>
            <strong>Household data unavailable</strong>
            <p>{loadError}</p>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="alert alert-info" role="status">
          <span className="alert-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <strong>Household updated</strong>
            <p>{notice}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Total households" value={users.length} hint="Registered household accounts" icon={Users} tone="blue" />
        <StatCard label="Active accounts" value={activeCount} hint="Able to sign in" icon={UserCheck} tone="green" />
        <StatCard label="Inactive accounts" value={inactiveCount} hint="Access suspended" icon={UserX} tone="red" />
        <StatCard label="Over allowance" value={exceededCount} hint="Pump restricted" icon={AlertTriangle} tone="amber" />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Household register</h3>
            <p className="card-subtitle">{filteredUsers.length} matching records</p>
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search name, email, household, device"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search households"
              />
            </div>
            <select className="form-select toolbar-select" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)} aria-label="Filter account status">
              <option value="all">All accounts</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select className="form-select toolbar-select" value={usageFilter} onChange={(event) => setUsageFilter(event.target.value)} aria-label="Filter usage status">
              <option value="all">All usage</option>
              <option value="Within limit">Within limit</option>
              <option value="Warning">Warning</option>
              <option value="Exceeded">Exceeded</option>
            </select>
          </div>
        </div>

        {filteredUsers.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Household</th>
                  <th>Contact</th>
                  <th>Device</th>
                  <th>Allowance</th>
                  <th>Consumed</th>
                  <th>Usage</th>
                  <th>Account</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => {
                  const percentage = getUsagePercentage(user.consumed, user.allowance);

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="table-primary">{user.name}</div>
                        <div className="table-secondary">{user.id} · {user.address}</div>
                      </td>
                      <td>
                        <div>{user.email}</div>
                        <div className="table-secondary">{user.phone}</div>
                      </td>
                      <td>{user.deviceId}</td>
                      <td>{formatLitres(user.allowance)}</td>
                      <td className="table-strong">{formatLitres(user.consumed)}</td>
                      <td>
                        <div className="inline-usage">
                          <StatusBadge status={user.status} />
                          <span className="table-secondary">{percentage}%</span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={user.accountStatus} />
                      </td>
                      <td>
                        <div className="table-actions">
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(user)}>
                            View
                          </button>
                          <button type="button" className="btn btn-sm btn-secondary" onClick={() => toggleAccount(user)}>
                            {user.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No households found" message="Try a different search term or clear the filters." />
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || 'Household'}
        subtitle={selected ? `${selected.id} · ${selected.deviceId}` : ''}
        footer={
          selected ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => toggleAccount(selected)}>
                {selected.accountStatus === 'active' ? 'Deactivate account' : 'Activate account'}
              </button>
            </>
          ) : null
        }
      >
        {selected ? (
          <>
            <dl className="detail-grid">
              <div>
                <dt>Email</dt>
                <dd>{selected.email}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{selected.phone}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{selected.address}</dd>
              </div>
              <div>
                <dt>Device</dt>
                <dd>{selected.deviceId}</dd>
              </div>
              <div>
                <dt>Allowance</dt>
                <dd>{formatLitres(selected.allowance)}</dd>
              </div>
              <div>
                <dt>Consumed</dt>
                <dd>{formatLitres(selected.consumed)}</dd>
              </div>
              <div>
                <dt>Penalty</dt>
                <dd>{formatCurrency(selected.penalty)}</dd>
              </div>
              <div>
                <dt>Pump</dt>
                <dd>{selected.pump}</dd>
              </div>
            </dl>
            <div className="modal-badge-row">
              <StatusBadge status={selected.status} />
              <StatusBadge status={selected.accountStatus} />
              <StatusBadge status={selected.deviceStatus} />
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
};

export default ManageUsers;

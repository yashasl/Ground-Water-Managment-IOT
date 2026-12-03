import { useEffect, useMemo, useState } from 'react';
import { Cpu, Plus, Radio, Search, Wifi, WifiOff } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';

const emptyForm = { id: '', name: '', household: '', firmware: 'v1.2.0' };

const ManageDevices = () => {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getDevices()
      .then((result) => {
        if (active) {
          setDevices(result);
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

  const filteredDevices = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return devices.filter((device) => {
      const matchesQuery =
        !normalizedQuery ||
        device.id.toLowerCase().includes(normalizedQuery) ||
        device.name.toLowerCase().includes(normalizedQuery) ||
        device.household.toLowerCase().includes(normalizedQuery);
      const matchesStatus = statusFilter === 'all' || device.status === statusFilter;

      return matchesQuery && matchesStatus;
    });
  }, [devices, query, statusFilter]);

  const handlePing = (device) => {
    setDevices((current) =>
      current.map((item) => (item.id === device.id ? { ...item, status: 'online', lastSeen: 'Just now', signal: -55 } : item)),
    );
    setSelected((current) => (current?.id === device.id ? { ...current, status: 'online', lastSeen: 'Just now', signal: -55 } : current));
    setNotice(`Demo heartbeat sent to ${device.id}. No hardware command was issued.`);
  };

  const handleRegister = () => {
    const identifier = form.id.trim().toUpperCase();

    if (!identifier || form.name.trim().length < 3 || form.household.trim().length < 2) {
      setFormError('Device ID, device name, and household are required.');
      return;
    }

    if (devices.some((device) => device.id.toLowerCase() === identifier.toLowerCase())) {
      setFormError('A device with this identifier already exists.');
      return;
    }

    const newDevice = {
      id: identifier,
      name: form.name.trim(),
      household: form.household.trim(),
      status: 'online',
      lastSeen: 'Just now',
      pump: 'Allowed',
      firmware: form.firmware.trim() || 'v1.2.0',
      signal: -50,
      installedOn: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    };

    setDevices((current) => [newDevice, ...current]);
    setForm(emptyForm);
    setFormError('');
    setAddOpen(false);
    setNotice(`${identifier} was added to the demo device register.`);
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading devices..." />
      </div>
    );
  }

  const onlineCount = devices.filter((device) => device.status === 'online').length;
  const offlineCount = devices.length - onlineCount;
  const restrictedCount = devices.filter((device) => device.pump === 'Restricted').length;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Hardware"
        title="Manage devices"
        subtitle="Review device heartbeats, pump authorization, firmware versions, and the household register."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={17} />
            Register device
          </button>
        }
      />

      {notice ? (
        <div className="alert alert-info" role="status">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>Demo action completed</strong>
            <p>{notice}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Registered devices" value={devices.length} hint="In this demo register" icon={Cpu} tone="blue" />
        <StatCard label="Online" value={onlineCount} hint="Recent heartbeats" icon={Wifi} tone="green" />
        <StatCard label="Offline" value={offlineCount} hint="Needs attention" icon={WifiOff} tone="red" />
        <StatCard label="Pump restricted" value={restrictedCount} hint="Over allowance" icon={Radio} tone="amber" />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Device register</h3>
            <p className="card-subtitle">{filteredDevices.length} matching devices</p>
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search device, name, household"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search devices"
              />
            </div>
            <select className="form-select toolbar-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter device status">
              <option value="all">All statuses</option>
              <option value="online">Online</option>
              <option value="offline">Offline</option>
            </select>
          </div>
        </div>

        {filteredDevices.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Household</th>
                  <th>Status</th>
                  <th>Pump</th>
                  <th>Signal</th>
                  <th>Last seen</th>
                  <th>Firmware</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filteredDevices.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <div className="table-primary">{device.id}</div>
                      <div className="table-secondary">{device.name}</div>
                    </td>
                    <td>{device.household}</td>
                    <td>
                      <StatusBadge status={device.status} />
                    </td>
                    <td>
                      <StatusBadge status={device.pump} />
                    </td>
                    <td>{device.signal} dBm</td>
                    <td>{device.lastSeen}</td>
                    <td>{device.firmware}</td>
                    <td>
                      <div className="table-actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(device)}>
                          View
                        </button>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handlePing(device)}>
                          Ping
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No devices found" message="Try a different search term or clear the status filter." />
        )}
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.id || 'Device'}
        subtitle={selected?.name}
        footer={
          selected ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => handlePing(selected)}>
                <Radio size={17} />
                Send demo ping
              </button>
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
                <dt>Status</dt>
                <dd>
                  <StatusBadge status={selected.status} />
                </dd>
              </div>
              <div>
                <dt>Pump</dt>
                <dd>
                  <StatusBadge status={selected.pump} />
                </dd>
              </div>
              <div>
                <dt>Signal</dt>
                <dd>{selected.signal} dBm</dd>
              </div>
              <div>
                <dt>Firmware</dt>
                <dd>{selected.firmware}</dd>
              </div>
              <div>
                <dt>Installed</dt>
                <dd>{selected.installedOn}</dd>
              </div>
            </dl>
            <div className="device-note">
              <Radio size={16} />
              <span>Pump commands are always authoritative on the backend. This demo ping only updates the interface.</span>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setFormError('');
        }}
        title="Register device"
        subtitle="Add a meter to the demo device register"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleRegister}>
              <Plus size={17} />
              Add device
            </button>
          </>
        }
      >
        <form className="modal-form" onSubmit={(event) => event.preventDefault()}>
          {formError ? (
            <div className="alert alert-danger" role="alert">
              <span className="alert-icon">
                <Cpu size={18} />
              </span>
              <div>
                <strong>Could not add device</strong>
                <p>{formError}</p>
              </div>
            </div>
          ) : null}

          <div className="form-group">
            <label className="form-label" htmlFor="device-id">
              Device ID
            </label>
            <input
              id="device-id"
              className="form-input"
              value={form.id}
              onChange={(event) => setForm((current) => ({ ...current, id: event.target.value }))}
              placeholder="GW009"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="device-name">
              Device name
            </label>
            <input
              id="device-name"
              className="form-input"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="Household meter"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="device-household">
              Household
            </label>
            <input
              id="device-household"
              className="form-input"
              value={form.household}
              onChange={(event) => setForm((current) => ({ ...current, household: event.target.value }))}
              placeholder="Resident name"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="device-firmware">
              Firmware
            </label>
            <input
              id="device-firmware"
              className="form-input"
              value={form.firmware}
              onChange={(event) => setForm((current) => ({ ...current, firmware: event.target.value }))}
              placeholder="v1.2.0"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ManageDevices;

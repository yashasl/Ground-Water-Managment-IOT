import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Cpu, Plus, Radio, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';
import adminService from '../../services/adminService';

const emptyForm = { id: '', name: '', userId: '' };

const formatSignal = (signal) => (signal === null || signal === undefined ? 'Not reported' : `${signal} dBm`);

const ManageDevices = () => {
  const [devices, setDevices] = useState([]);
  const [households, setHouseholds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');

  const loadDevices = async () => {
    const result = await adminService.getDevices();
    setDevices(result);
    setLoadError('');
    setSelected((current) => (current ? result.find((device) => device.id === current.id) || null : null));
    return result;
  };

  useEffect(() => {
    let active = true;

    Promise.all([adminService.getDevices(), adminService.getHouseholds()])
      .then(([deviceRows, householdRows]) => {
        if (active) {
          setDevices(deviceRows);
          setHouseholds(householdRows);
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(
            error.response?.data?.message || error.message || 'Unable to load devices.',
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

  const handleRefresh = async (device) => {
    setRefreshing(true);

    try {
      await loadDevices();
      setNotice(
        device
          ? `${device.id} status was refreshed from the backend. Hardware heartbeat delivery depends on MQTT.`
          : 'Device status refreshed from the backend.',
      );
    } catch (error) {
      setNotice(error.response?.data?.message || error.message || 'Unable to refresh devices.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRegister = async () => {
    const identifier = form.id.trim();
    const deviceName = form.name.trim();

    if (!identifier || deviceName.length < 3 || !form.userId) {
      setFormError('Device ID, device name, and household are required.');
      return;
    }

    setRegistering(true);

    try {
      await adminService.createDevice({
        deviceName,
        deviceIdentifier: identifier,
        userId: form.userId,
      });
      await loadDevices();
      setForm(emptyForm);
      setFormError('');
      setAddOpen(false);
      setNotice(`${identifier} was registered and linked to the selected household.`);
    } catch (error) {
      setFormError(error.response?.data?.message || error.message || 'Unable to register the device.');
    } finally {
      setRegistering(false);
    }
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
        subtitle="Review MQTT heartbeats, pump authorization, firmware versions, and the household register."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={17} />
            Register device
          </button>
        }
      />

      {loadError ? (
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div>
            <strong>Device data unavailable</strong>
            <p>{loadError}</p>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="alert alert-info" role="status">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>Device register</strong>
            <p>{notice}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Registered devices" value={devices.length} hint="Linked hardware records" icon={Cpu} tone="blue" />
        <StatCard label="Online" value={onlineCount} hint="Recent MQTT heartbeat" icon={Wifi} tone="green" />
        <StatCard label="Offline" value={offlineCount} hint="Needs attention" icon={WifiOff} tone="red" />
        <StatCard label="Pump restricted" value={restrictedCount} hint="Backend policy active" icon={Radio} tone="amber" />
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
            <button type="button" className="btn btn-secondary" onClick={() => handleRefresh()} disabled={refreshing}>
              <RefreshCw size={16} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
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
                    <td>{formatSignal(device.signal)}</td>
                    <td>{device.lastSeen}</td>
                    <td>{device.firmware}</td>
                    <td>
                      <div className="table-actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(device)}>
                          View
                        </button>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleRefresh(device)} disabled={refreshing}>
                          Refresh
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
              <button type="button" className="btn btn-primary" onClick={() => handleRefresh(selected)} disabled={refreshing}>
                <RefreshCw size={17} />
                Refresh status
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
                <dd>{formatSignal(selected.signal)}</dd>
              </div>
              <div>
                <dt>Firmware</dt>
                <dd>{selected.firmware}</dd>
              </div>
              <div>
                <dt>IP address</dt>
                <dd>{selected.ipAddress || 'Not reported'}</dd>
              </div>
              <div>
                <dt>Installed</dt>
                <dd>{selected.installedOn}</dd>
              </div>
              <div>
                <dt>Last error</dt>
                <dd>{selected.error || 'None reported'}</dd>
              </div>
            </dl>
            <div className="device-note">
              <Radio size={16} />
              <span>Pump commands are created and persisted by the backend. Status shown here is the latest MQTT heartbeat state.</span>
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
        subtitle="Link a meter to an existing household"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setAddOpen(false)} disabled={registering}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleRegister} disabled={registering || !households.length}>
              {registering ? <span className="spinner spinner-sm" aria-hidden="true" /> : <Plus size={17} />}
              {registering ? 'Registering...' : 'Add device'}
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

          {!households.length ? (
            <div className="alert alert-warning" role="note">
              <span className="alert-icon">
                <Cpu size={18} />
              </span>
              <div>
                <strong>No household accounts</strong>
                <p>A resident must register before a device can be linked.</p>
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
            <p className="form-hint">Use the identifier the firmware will publish under groundwater/&lt;deviceId&gt;/telemetry.</p>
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
            <select
              id="device-household"
              className="form-select"
              value={form.userId}
              onChange={(event) => setForm((current) => ({ ...current, userId: event.target.value }))}
            >
              <option value="">Select a household</option>
              {households.map((household) => (
                <option key={household.id} value={household.id}>
                  {household.name} · {household.email}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ManageDevices;

import { useEffect, useState } from 'react';
import { Activity, Cpu, Gauge, Power, Radio, RefreshCw, Signal, Wifi } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import PumpStatus from '../../components/dashboard/PumpStatus';
import deviceService from '../../services/deviceService';
import LiveIndicator from '../../components/common/LiveIndicator';
import useLiveUpdates from '../../hooks/useLiveUpdates';

const formatSignal = (signal) => (signal === null || signal === undefined ? 'Not reported' : `${signal} dBm`);

const DeviceStatus = () => {
  const [device, setDevice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadStatus = async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }

    try {
      const result = await deviceService.getDeviceStatus();
      setDevice(result);
      return result;
    } catch (requestError) {
      // A failed background (live) refresh keeps the last good data on screen.
      if (!silent) {
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Unable to load device status. Check that the API and MQTT ingestion are running.',
        );
      }
      return null;
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;

    deviceService
      .getDeviceStatus()
      .then((result) => {
        if (active) {
          setDevice(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message || 'Unable to load device status.');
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

  // Live: device online/offline, pump commands and acknowledgements update
  // this page as they happen (no manual refresh needed).
  const liveState = useLiveUpdates(() => loadStatus({ silent: true }));

  const handleRefresh = async () => {
    setRefreshing(true);
    setMessage('');
    const result = await loadStatus({ silent: true });
    setRefreshing(false);

    if (result) {
      setMessage('Device status was refreshed from the latest backend heartbeat and pump command state.');
    }
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading device status..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>Device status unavailable</strong>
            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!device) {
    return (
      <div className="page">
        <EmptyState title="No device linked" message="Ask an administrator to register a meter for your household." />
      </div>
    );
  }

  const pumpStatus = device.pumpStatus || 'unknown';
  const pumpLabel = pumpStatus === 'restricted' ? 'Restricted' : pumpStatus === 'allowed' ? 'Allowed' : pumpStatus === 'unlinked' ? 'Unlinked' : 'Unknown';
  const pumpTone = pumpStatus === 'restricted' ? 'red' : pumpStatus === 'allowed' ? 'green' : 'amber';

  return (
    <div className="page">
      <PageHeader
        eyebrow="Connected hardware"
        title="Device status"
        subtitle="Inspect the household meter, pump authorization, and recent device activity."
        actions={
          <>
            <LiveIndicator state={liveState} />
            <button type="button" className="btn btn-secondary" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw size={17} className={refreshing ? 'spin' : ''} />
              {refreshing ? 'Refreshing...' : 'Refresh status'}
            </button>
          </>
        }
      />

      {!device.linked ? (
        <div className="alert alert-info" role="note">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>No device linked</strong>
            <p>Ask an administrator to register a meter for your household before telemetry can arrive.</p>
          </div>
        </div>
      ) : null}

      {message ? (
        <div className="alert alert-info" role="status">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>Status refreshed</strong>
            <p>{message}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard
          label="Connectivity"
          value={
            <>
              <span className={`presence-dot presence-dot-${device.status === 'online' ? 'online' : 'offline'}`} aria-hidden="true" />
              {device.status === 'online' ? 'Device Online' : 'Device Offline'}
            </>
          }
          hint={`Last seen ${device.lastSeen}`}
          icon={Wifi}
          tone={device.status === 'online' ? 'green' : 'red'}
        />
        <StatCard
          label="Pump access"
          value={pumpLabel}
          hint={`Device ${device.deviceId || 'not linked'}`}
          icon={Power}
          tone={pumpTone}
        />
        <StatCard label="Signal strength" value={formatSignal(device.signal)} hint="Last heartbeat" icon={Signal} tone="blue" />
        <StatCard
          label="Readings today"
          value={device.readingsToday || 0}
          hint={`Flow rate ${device.flowRate || 'not reported'}`}
          icon={Activity}
          tone="teal"
        />
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Meter details</h3>
              <p className="card-subtitle">{device.name || 'No device linked'}</p>
            </div>
            <StatusBadge status={device.status} />
          </div>

          <dl className="detail-grid">
            <div>
              <dt>
                <Cpu size={15} /> Device ID
              </dt>
              <dd>{device.deviceId || 'Not linked'}</dd>
            </div>
            <div>
              <dt>Household</dt>
              <dd>{device.household || 'Household'}</dd>
            </div>
            <div>
              <dt>
                <Gauge size={15} /> Firmware
              </dt>
              <dd>{device.firmware || 'Not reported'}</dd>
            </div>
            <div>
              <dt>IP address</dt>
              <dd>{device.ipAddress || 'Not reported'}</dd>
            </div>
            <div>
              <dt>Installed on</dt>
              <dd>{device.installedOn || 'Unknown'}</dd>
            </div>
            <div>
              <dt>Uptime</dt>
              <dd>{device.uptime || 'Not reported'}</dd>
            </div>
            <div>
              <dt>Last error</dt>
              <dd>{device.error || 'None reported'}</dd>
            </div>
          </dl>

          <div className="device-note">
            <Radio size={16} />
            <span>
              Pump authorization is decided by the backend from unpaid penalties and allowance state. Device heartbeats and
              acknowledgements keep this status current.
            </span>
          </div>
        </article>

        <PumpStatus device={device} />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Recent activity</h3>
            <p className="card-subtitle">Readings, heartbeat, and pump authorization events</p>
          </div>
          <span className="badge badge-info">
            <Activity size={13} />
            {device.activity?.length || 0} events
          </span>
        </div>

        {device.activity?.length ? (
          <ol className="timeline">
            {device.activity.map((event) => (
              <li key={event.id} className={`timeline-item timeline-${event.tone}`}>
                <span className="timeline-dot" aria-hidden="true" />
                <div className="timeline-content">
                  <div>
                    <strong>{event.label}</strong>
                    <span>{event.time}</span>
                  </div>
                  <p>{event.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState title="No activity yet" message="Heartbeats and readings will appear after the device connects." />
        )}
      </section>
    </div>
  );
};

export default DeviceStatus;

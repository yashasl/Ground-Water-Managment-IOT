import { useEffect, useState } from 'react';
import { Activity, Cpu, Gauge, Power, Radio, RefreshCw, Signal, Wifi } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import PumpStatus from '../../components/dashboard/PumpStatus';
import deviceService from '../../services/deviceService';

const DeviceStatus = () => {
  const [device, setDevice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pinging, setPinging] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;

    deviceService
      .getDeviceStatus()
      .then((result) => {
        if (active) {
          setDevice(result);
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

  const handlePing = () => {
    setPinging(true);
    setMessage('');

    setTimeout(() => {
      setDevice((current) => ({ ...current, status: 'online', lastSeen: 'Just now' }));
      setPinging(false);
      setMessage('Demo heartbeat sent. The device status was refreshed locally; no hardware command was issued.');
    }, 700);
  };

  if (loading || !device) {
    return (
      <div className="page">
        <Loader label="Loading device status..." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Connected hardware"
        title="Device status"
        subtitle="Inspect the household meter, pump authorization, and recent device activity."
        actions={
          <button type="button" className="btn btn-secondary" onClick={handlePing} disabled={pinging}>
            <RefreshCw size={17} className={pinging ? 'spin' : ''} />
            {pinging ? 'Pinging...' : 'Refresh status'}
          </button>
        }
      />

      {message ? (
        <div className="alert alert-info" role="status">
          <span className="alert-icon">
            <Radio size={19} />
          </span>
          <div>
            <strong>Demo action completed</strong>
            <p>{message}</p>
          </div>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard label="Connectivity" value={device.status === 'online' ? 'Online' : 'Offline'} hint={`Last seen ${device.lastSeen}`} icon={Wifi} tone={device.status === 'online' ? 'green' : 'red'} />
        <StatCard label="Pump access" value={device.pumpStatus === 'restricted' ? 'Restricted' : 'Allowed'} hint={`Device ${device.deviceId}`} icon={Power} tone={device.pumpStatus === 'restricted' ? 'red' : 'green'} />
        <StatCard label="Signal strength" value={`${device.signal} dBm`} hint="Last heartbeat" icon={Signal} tone="blue" />
        <StatCard label="Readings today" value={device.readingsToday} hint={`Flow rate ${device.flowRate}`} icon={Activity} tone="teal" />
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Meter details</h3>
              <p className="card-subtitle">{device.name}</p>
            </div>
            <StatusBadge status={device.status} />
          </div>

          <dl className="detail-grid">
            <div>
              <dt>
                <Cpu size={15} /> Device ID
              </dt>
              <dd>{device.deviceId}</dd>
            </div>
            <div>
              <dt>Household</dt>
              <dd>{device.household}</dd>
            </div>
            <div>
              <dt>
                <Gauge size={15} /> Firmware
              </dt>
              <dd>{device.firmware}</dd>
            </div>
            <div>
              <dt>IP address</dt>
              <dd>{device.ipAddress}</dd>
            </div>
            <div>
              <dt>Installed on</dt>
              <dd>{device.installedOn}</dd>
            </div>
            <div>
              <dt>Uptime</dt>
              <dd>{device.uptime}</dd>
            </div>
          </dl>

          <div className="device-note">
            <Radio size={16} />
            <span>
              The backend rejects pump commands when the household is over its allowance. Device heartbeats keep this
              status current.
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
            {device.activity.length} events
          </span>
        </div>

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
      </section>
    </div>
  );
};

export default DeviceStatus;

import { Power, Radio, Wifi, WifiOff } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';

const PumpStatus = ({ device }) => {
  const isOnline = device?.status === 'online';
  const pumpStatus = device?.pumpStatus || 'unknown';
  const isRestricted = pumpStatus === 'restricted';
  const isAllowed = pumpStatus === 'allowed';
  const isUnlinked = pumpStatus === 'unlinked';
  const stateClass = isRestricted ? 'pump-restricted' : isAllowed ? 'pump-allowed' : 'pump-unknown';
  const StatusIcon = isOnline ? Wifi : WifiOff;

  return (
    <article className="card pump-card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Pump & device</h3>
          <p className="card-subtitle">{device?.deviceId || 'No device linked'}</p>
        </div>
        <StatusBadge status={device?.status} />
      </div>

      <div className={`pump-state ${stateClass}`}>
        <span className="pump-icon" aria-hidden="true">
          <Power size={24} />
        </span>
        <div>
          <span>Pump</span>
          <strong>{isRestricted ? 'OFF (restricted)' : isAllowed ? 'ON (allowed)' : isUnlinked ? 'Unlinked' : 'Unknown'}</strong>
        </div>
      </div>

      <dl className="pump-meta">
        <div>
          <dt>
            <StatusIcon size={14} /> Connectivity
          </dt>
          <dd>
            <span className={`presence-dot presence-dot-${isOnline ? 'online' : 'offline'}`} aria-hidden="true" />
            {isOnline ? 'Device Online' : 'Device Offline'}
          </dd>
        </div>
        <div>
          <dt>
            <Radio size={14} /> Last heartbeat
          </dt>
          <dd>{device?.lastSeen || 'Unknown'}</dd>
        </div>
        <div>
          <dt>Flow rate</dt>
          <dd>{device?.flowRate || '0.0 L/min'}</dd>
        </div>
      </dl>

      <p className="pump-note">
        {isRestricted
          ? 'Water delivery is stopped. This happens when the water allowance is used up, a penalty is unpaid, an administrator stops the pump, or the meter reports the pump as off.'
          : isAllowed
            ? 'Pump commands are authorised for this household.'
            : isUnlinked
              ? 'No meter is linked to this household. An administrator must register a device before pump access can be evaluated.'
              : 'No authoritative pump state is available yet. The backend will update this after the next device status or command acknowledgement.'}
      </p>
    </article>
  );
};

export default PumpStatus;

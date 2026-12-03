import { Power, Radio, Wifi, WifiOff } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';

const PumpStatus = ({ device }) => {
  const isOnline = device?.status === 'online';
  const isRestricted = device?.pumpStatus === 'restricted';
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

      <div className={`pump-state ${isRestricted ? 'pump-restricted' : 'pump-allowed'}`}>
        <span className="pump-icon" aria-hidden="true">
          <Power size={24} />
        </span>
        <div>
          <span>Pump access</span>
          <strong>{isRestricted ? 'Restricted' : 'Allowed'}</strong>
        </div>
      </div>

      <dl className="pump-meta">
        <div>
          <dt>
            <StatusIcon size={14} /> Connectivity
          </dt>
          <dd>{isOnline ? 'Online' : 'Offline'}</dd>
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
          ? 'The backend will reject pump activation while the household is over its allowance.'
          : 'Pump commands are authorised for this household.'}
      </p>
    </article>
  );
};

export default PumpStatus;

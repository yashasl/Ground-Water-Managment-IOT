import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const icons = {
  danger: AlertTriangle,
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info,
};

const ThresholdAlert = ({ alert }) => {
  if (!alert) {
    return null;
  }

  const Icon = icons[alert.type] || Info;
  const tone = alert.type || 'info';

  return (
    <div className={`alert alert-${tone}`} role="alert">
      <span className="alert-icon" aria-hidden="true">
        <Icon size={19} />
      </span>
      <div>
        <strong>{alert.title}</strong>
        <p>{alert.message}</p>
      </div>
    </div>
  );
};

export default ThresholdAlert;

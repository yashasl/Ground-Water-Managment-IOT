import { Activity } from 'lucide-react';

const StatCard = ({ label, value, hint, icon: Icon = Activity, tone = 'blue', trend }) => {
  return (
    <article className={`stat-card stat-${tone}`}>
      <div className="stat-card-top">
        <span className="stat-icon" aria-hidden="true">
          <Icon size={20} />
        </span>
        {trend ? <span className={`stat-trend stat-trend-${tone}`}>{trend}</span> : null}
      </div>
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      {hint ? <p className="stat-hint">{hint}</p> : null}
    </article>
  );
};

export default StatCard;

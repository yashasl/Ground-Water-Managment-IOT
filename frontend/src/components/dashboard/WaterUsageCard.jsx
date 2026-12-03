import { Droplets, Gauge, TrendingUp } from 'lucide-react';
import { formatLitres, getUsagePercentage, getUsageTone } from '../../utils/formatWater';

const WaterUsageCard = ({ usage }) => {
  if (!usage) {
    return null;
  }

  const percentage = usage.percentage ?? getUsagePercentage(usage.consumed, usage.allowance);
  const tone = getUsageTone(percentage);

  return (
    <article className={`card usage-card usage-card-${tone}`}>
      <div className="card-header">
        <div>
          <h3 className="card-title">Usage vs allowance</h3>
          <p className="card-subtitle">{usage.cycleLabel || usage.period}</p>
        </div>
        <span className={`usage-percent usage-percent-${tone}`}>{percentage}%</span>
      </div>

      <div className="usage-meter" role="img" aria-label={`${percentage}% of allowance used`}>
        <span className={`usage-meter-fill usage-meter-${tone}`} style={{ width: `${Math.min(percentage, 100)}%` }} />
      </div>

      <div className="usage-split">
        <div>
          <span className="usage-label">
            <Droplets size={14} /> Consumed
          </span>
          <strong>{formatLitres(usage.consumed)}</strong>
        </div>
        <div>
          <span className="usage-label">
            <Gauge size={14} /> Allowance
          </span>
          <strong>{formatLitres(usage.allowance)}</strong>
        </div>
        <div>
          <span className="usage-label">
            <TrendingUp size={14} /> Excess
          </span>
          <strong>{formatLitres(usage.excess || 0)}</strong>
        </div>
      </div>

      <p className="usage-footnote">
        {percentage > 100
          ? 'Pump access is restricted until the penalty is paid or the allowance is increased.'
          : 'You are within the current cycle allowance. Keep tracking daily usage.'}
      </p>
    </article>
  );
};

export default WaterUsageCard;

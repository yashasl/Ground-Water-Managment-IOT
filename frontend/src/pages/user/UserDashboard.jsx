import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CreditCard,
  Droplets,
  Gauge,
  ShoppingCart,
  TrendingUp,
  Waves,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import ThresholdAlert from '../../components/dashboard/ThresholdAlert';
import UsageChart from '../../components/dashboard/UsageChart';
import PumpStatus from '../../components/dashboard/PumpStatus';
import WaterUsageCard from '../../components/dashboard/WaterUsageCard';
import ConsumptionChart from '../../components/charts/ConsumptionChart';
import dashboardService from '../../services/dashboardService';
import LiveIndicator from '../../components/common/LiveIndicator';
import useLiveUpdates from '../../hooks/useLiveUpdates';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres, formatPreciseLitres } from '../../utils/formatWater';

const UserDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const navigate = useNavigate();

  // silent: refresh in place (live update) without the full-page loader, and
  // keep the last good data if a background refresh fails.
  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    try {
      const result = await dashboardService.getUserDashboard();
      setData(result);
      setError('');
    } catch (requestError) {
      if (!silent) {
        setError(
          requestError.response?.data?.message || requestError.message || 'Unable to load your household dashboard.',
        );
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const liveState = useLiveUpdates(() => loadDashboard({ silent: true }));

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading your household dashboard..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div>
            <strong>Dashboard unavailable</strong>
            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <Loader label="Loading your household dashboard..." />
      </div>
    );
  }

  const { currentUsage, dailyUsage, weeklyUsage, monthlyUsage, recentReadings, outstandingPenalty, device, alerts, paymentSummary, entitlement } =
    data;
  const periodText = entitlement?.period === 'daily' ? 'today' : entitlement?.period === 'monthly' ? 'this month' : 'in total';
  const pumpStatus = device.pumpStatus || 'unknown';
  const pumpLabel = pumpStatus === 'restricted' ? 'Restricted' : pumpStatus === 'allowed' ? 'Allowed' : pumpStatus === 'unlinked' ? 'Unlinked' : 'Unknown';
  const pumpTone = pumpStatus === 'restricted' ? 'red' : pumpStatus === 'allowed' ? 'green' : 'amber';

  return (
    <div className="page">
      <PageHeader
        eyebrow="Household overview"
        title="Your water, at a glance"
        subtitle={`Current cycle ${currentUsage.cycleLabel}. Readings are refreshed from your linked meter.`}
        actions={
          <>
            <LiveIndicator state={liveState} />
            <Link to="/water-history" className="btn btn-secondary">
              <Waves size={17} />
              View usage history
            </Link>
          </>
        }
      />

      <div className="alert-stack">
        {alerts.filter((alert) => alert.id !== 'entitlement-exhausted').map((alert) => (
          <ThresholdAlert key={alert.id} alert={alert} />
        ))}
      </div>

      {entitlement ? (
        <section className="stats-grid">
          <StatCard
            label={`Used ${periodText}`}
            value={formatPreciseLitres(entitlement.consumedLitres)}
            hint={`Free allowance ${formatPreciseLitres(entitlement.freeAllowanceLitres)} ${periodText}`}
            icon={Droplets}
            tone="blue"
          />
          <StatCard
            label="Free water left"
            value={formatPreciseLitres(entitlement.remainingFreeLitres)}
            hint={entitlement.resetsAt ? `Resets ${new Date(entitlement.resetsAt).toLocaleString('en-IN')}` : 'Does not reset'}
            icon={Gauge}
            tone={entitlement.remainingFreeLitres > 0 ? 'teal' : 'red'}
          />
          <StatCard
            label="Purchased water left"
            value={formatPreciseLitres(entitlement.remainingPaidLitres)}
            hint={`${formatPreciseLitres(entitlement.purchasedLitres)} purchased in total`}
            icon={CreditCard}
            tone="amber"
          />
          <StatCard
            label="Total available"
            value={formatPreciseLitres(entitlement.totalAvailableLitres)}
            hint={entitlement.exhausted ? 'Water delivery stopped' : 'Water delivery allowed'}
            icon={Waves}
            tone={entitlement.exhausted ? 'red' : 'green'}
            trend={entitlement.exhausted ? 'Buy water' : undefined}
          />
        </section>
      ) : null}

      {entitlement?.exhausted ? (
        <div className="alert alert-danger alert-zero-balance" role="alert">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div className="alert-zero-balance-body">
            <strong>Your water balance is 0 litres. Purchase additional water to continue.</strong>
            <p>
              {entitlement.reason === 'FREE_ALLOWANCE_EXHAUSTED'
                ? `Your free ${formatPreciseLitres(entitlement.freeAllowanceLitres)} ${periodText} is used up and you have no purchased water.`
                : 'Your free allowance and all purchased water are used up.'}{' '}
              Water delivery is stopped. It restarts after the payment is verified and the meter confirms the new
              authorization.
            </p>
          </div>
          <button type="button" className="btn btn-danger" onClick={() => navigate('/payments#buy-water')}>
            <ShoppingCart size={17} />
            BUY NOW
          </button>
        </div>
      ) : null}

      <section className="stats-grid">
        <StatCard
          label="Consumed this cycle"
          value={formatLitres(currentUsage.consumed)}
          hint={`Updated ${currentUsage.updatedAt}`}
          icon={Droplets}
          tone="blue"
          trend={`${currentUsage.percentage}% of allowance`}
        />
        <StatCard
          label="Cycle allowance"
          value={formatLitres(currentUsage.allowance)}
          hint={currentUsage.period}
          icon={Gauge}
          tone="teal"
        />
        <StatCard
          label="Remaining allowance"
          value={formatLitres(currentUsage.remaining)}
          hint={currentUsage.excess ? `${formatLitres(currentUsage.excess)} above the limit` : 'Within the limit'}
          icon={Waves}
          tone="amber"
        />
        <StatCard
          label="Pump access"
          value={pumpLabel}
          hint={`Last seen ${device.lastSeen}`}
          icon={TrendingUp}
          tone={pumpTone}
          trend={device.status === 'online' ? 'Device online' : 'Device offline'}
        />
      </section>

      <section className="dashboard-main-grid">
        <UsageChart
          data={dailyUsage}
          title="Daily consumption"
          subtitle="Litres recorded over the last 14 days"
        >
          <Link to="/water-history" className="btn btn-sm btn-ghost">
            Full history <ArrowRight size={14} />
          </Link>
        </UsageChart>
        <PumpStatus device={device} />
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Weekly pattern</h3>
              <p className="card-subtitle">The last eight weeks of metered usage</p>
            </div>
          </div>
          <ConsumptionChart data={weeklyUsage} height={260} />
        </article>
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Monthly totals</h3>
              <p className="card-subtitle">Consumption across the current reporting period</p>
            </div>
          </div>
          <ConsumptionChart data={monthlyUsage} height={260} colors={['#8cc8ef', '#69b4e6', '#45a0dd', '#2589cf', '#1474c4', '#0f5f9e']} />
        </article>
      </section>

      <section className="grid-2">
        <WaterUsageCard usage={currentUsage} />

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Penalty & payments</h3>
              <p className="card-subtitle">Keep your pump authorized</p>
            </div>
            <StatusBadge status={outstandingPenalty.status} />
          </div>

          <div className="payment-summary-grid">
            <div>
              <span>Outstanding</span>
              <strong>{formatCurrency(outstandingPenalty.amount)}</strong>
            </div>
            <div>
              <span>Next due</span>
              <strong>{outstandingPenalty.dueDate}</strong>
            </div>
            <div>
              <span>Paid this year</span>
              <strong>{formatCurrency(paymentSummary.totalPaid)}</strong>
            </div>
          </div>

          <div className="payment-summary-note">
            <CalendarDays size={16} />
            <span>Razorpay checkout is available from the payments page. Pump access is re-checked by the backend after every verified payment.</span>
          </div>

          <Link to="/payments" className="btn btn-primary btn-block">
            <CreditCard size={17} />
            Review payments
          </Link>
        </article>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Recent readings</h3>
            <p className="card-subtitle">Every event is verified by the backend before it appears here</p>
          </div>
          <Link to="/water-history" className="btn btn-sm btn-ghost">
            View all <ArrowRight size={14} />
          </Link>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Recorded</th>
                <th>Device</th>
                <th>Volume</th>
                <th>Event ID</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentReadings.slice(0, 6).map((reading) => (
                <tr key={reading.id}>
                  <td>{reading.recordedAt}</td>
                  <td>{reading.deviceId}</td>
                  <td className="table-strong">{formatLitres(reading.litres)}</td>
                  <td className="table-mono">{reading.eventId}</td>
                  <td>
                    <StatusBadge status={reading.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {currentUsage.excess ? (
        <div className="alert alert-warning" role="status">
          <span className="alert-icon">
            <AlertTriangle size={19} />
          </span>
          <div>
            <strong>Allowance exceeded by {formatLitres(currentUsage.excess)}</strong>
            <p>Pay the outstanding penalty or contact an administrator to review your household allowance.</p>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default UserDashboard;

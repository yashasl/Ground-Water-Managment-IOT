import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CreditCard,
  Droplets,
  Gauge,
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
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres } from '../../utils/formatWater';

const UserDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    dashboardService
      .getUserDashboard()
      .then((result) => {
        if (active) {
          setData(result);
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

  if (loading || !data) {
    return (
      <div className="page">
        <Loader label="Loading your household dashboard..." />
      </div>
    );
  }

  const { currentUsage, dailyUsage, weeklyUsage, monthlyUsage, recentReadings, outstandingPenalty, device, alerts, paymentSummary } =
    data;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Household overview"
        title="Your water, at a glance"
        subtitle={`Current cycle ${currentUsage.cycleLabel}. Readings are refreshed from your linked meter.`}
        actions={
          <Link to="/water-history" className="btn btn-secondary">
            <Waves size={17} />
            View usage history
          </Link>
        }
      />

      <div className="alert-stack">
        {alerts.map((alert) => (
          <ThresholdAlert key={alert.id} alert={alert} />
        ))}
      </div>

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
          value={device.pumpStatus === 'restricted' ? 'Restricted' : 'Allowed'}
          hint={`Last seen ${device.lastSeen}`}
          icon={TrendingUp}
          tone="red"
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
            <span>Demo checkout is available now. Razorpay test mode arrives in the payment phase.</span>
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

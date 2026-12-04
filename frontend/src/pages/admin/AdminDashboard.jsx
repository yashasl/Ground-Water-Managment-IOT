import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CreditCard,
  Droplets,
  Gauge,
  TrendingUp,
  Users,
  Wifi,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Loader from '../../components/common/Loader';
import ThresholdAlert from '../../components/dashboard/ThresholdAlert';
import UsageTrendChart from '../../components/charts/UsageTrendChart';
import ConsumptionChart from '../../components/charts/ConsumptionChart';
import HouseholdTable from '../../components/admin/HouseholdTable';
import DeviceStatusTable from '../../components/admin/DeviceStatusTable';
import PaymentHistory from '../../components/payment/PaymentHistory';
import adminService from '../../services/adminService';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatCompactLitres } from '../../utils/formatWater';

const AdminDashboard = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getDashboard()
      .then((result) => {
        if (active) {
          setData(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load the administration overview.',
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

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading administration overview..." />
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
            <strong>Administration overview unavailable</strong>
            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <Loader label="Loading administration overview..." />
      </div>
    );
  }

  const { stats, dailyUsage, monthlyUsage, households, devices, alerts, payments } = data;
  const atRisk = households.filter((row) => row.status === 'Exceeded' || row.status === 'Warning');
  const onlinePercentage = stats.totalDevices > 0 ? Math.round((stats.onlineDevices / stats.totalDevices) * 100) : 0;
  const offlinePercentage = stats.totalDevices > 0 ? 100 - onlinePercentage : 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Administration"
        title="Network overview"
        subtitle="Monitor households, devices, allowances, penalties, and collections across the groundwater network."
        actions={
          <Link to="/admin/reports" className="btn btn-secondary">
            <BarChart3 size={17} />
            Open reports
          </Link>
        }
      />

      <div className="alert-stack">
        {alerts.map((alert) => (
          <ThresholdAlert key={alert.id} alert={alert} />
        ))}
      </div>

      <section className="stats-grid stats-grid-admin">
        <StatCard label="Households" value={stats.totalHouseholds} hint={`${stats.newHouseholds} new this month`} icon={Users} tone="blue" />
        <StatCard label="Devices online" value={stats.onlineDevices} hint={`${stats.offlineDevices} offline`} icon={Wifi} tone="green" />
        <StatCard label="Total consumption" value={formatCompactLitres(stats.totalConsumption)} hint="Current reporting period" icon={Droplets} tone="teal" />
        <StatCard label="Outstanding penalties" value={formatCurrency(stats.outstandingPenalties)} hint={`${stats.allowancesExceeded} households over allowance`} icon={AlertTriangle} tone="red" />
        <StatCard label="Payments this month" value={formatCurrency(stats.paymentsThisMonth)} hint="Verified collections" icon={CreditCard} tone="blue" />
        <StatCard label="Collection rate" value={`${stats.collectionRate}%`} hint="Of issued penalties" icon={TrendingUp} tone="green" />
        <StatCard label="Allowances exceeded" value={stats.allowancesExceeded} hint="Pump restricted" icon={Gauge} tone="amber" />
        <StatCard label="Average consumption" value={formatCompactLitres(stats.averageConsumption)} hint="Per household" icon={BarChart3} tone="violet" />
      </section>

      <section className="dashboard-main-grid">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Daily network usage</h3>
              <p className="card-subtitle">Litres recorded across the last 14 days</p>
            </div>
            <Link to="/admin/reports" className="btn btn-sm btn-ghost">
              Reports <ArrowRight size={14} />
            </Link>
          </div>
          <UsageTrendChart data={dailyUsage} height={300} />
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Device health</h3>
              <p className="card-subtitle">Connectivity across registered meters</p>
            </div>
          </div>

          <div className="distribution">
            <div className="distribution-row">
              <div className="distribution-label">
                <span>Online</span>
                <strong>{stats.onlineDevices}</strong>
              </div>
              <span className="distribution-meter">
                <span className="distribution-fill distribution-online" style={{ width: `${onlinePercentage}%` }} />
              </span>
              <span className="distribution-percent">{onlinePercentage}%</span>
            </div>
            <div className="distribution-row">
              <div className="distribution-label">
                <span>Offline</span>
                <strong>{stats.offlineDevices}</strong>
              </div>
              <span className="distribution-meter">
                <span className="distribution-fill distribution-offline" style={{ width: `${offlinePercentage}%` }} />
              </span>
              <span className="distribution-percent">{offlinePercentage}%</span>
            </div>
          </div>

          <div className="admin-quick-links">
            <Link to="/admin/devices" className="admin-quick-link">
              <span>Review devices</span>
              <ArrowRight size={15} />
            </Link>
            <Link to="/admin/penalties" className="admin-quick-link">
              <span>Follow up penalties</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </article>
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Monthly consumption</h3>
              <p className="card-subtitle">Network totals across the last six months</p>
            </div>
          </div>
          <ConsumptionChart data={monthlyUsage} height={270} colors={['#8cc8ef', '#69b4e6', '#45a0dd', '#2589cf', '#1474c4', '#0f5f9e']} />
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Households at risk</h3>
              <p className="card-subtitle">Exceeded or close to the allowance threshold</p>
            </div>
            <Link to="/admin/allowances" className="btn btn-sm btn-ghost">
              Manage <ArrowRight size={14} />
            </Link>
          </div>
          <HouseholdTable rows={atRisk.slice(0, 5)} compact />
        </article>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Device register</h3>
            <p className="card-subtitle">Latest heartbeat and pump authorization status</p>
          </div>
          <Link to="/admin/devices" className="btn btn-sm btn-ghost">
            View all <ArrowRight size={14} />
          </Link>
        </div>
        <DeviceStatusTable rows={devices.slice(0, 5)} />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Recent payments</h3>
            <p className="card-subtitle">Latest Razorpay orders and verified transactions across the network</p>
          </div>
          <Link to="/admin/payments" className="btn btn-sm btn-ghost">
            Payment register <ArrowRight size={14} />
          </Link>
        </div>
        <PaymentHistory payments={payments.slice(0, 5)} />
      </section>
    </div>
  );
};

export default AdminDashboard;

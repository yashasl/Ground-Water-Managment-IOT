import { useEffect, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { AlertTriangle, BarChart3, Download, Droplets, TrendingUp, Users, Wallet } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Loader from '../../components/common/Loader';
import UsageTrendChart from '../../components/charts/UsageTrendChart';
import ConsumptionChart from '../../components/charts/ConsumptionChart';
import adminService from '../../services/adminService';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatCompactLitres, formatLitres } from '../../utils/formatWater';

const CurrencyTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="chart-tooltip">
      <strong>{payload[0].name}</strong>
      <span>{formatCurrency(payload[0].value)}</span>
    </div>
  );
};

const Reports = () => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    adminService
      .getReports()
      .then((result) => {
        if (active) {
          setReport(result);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load network reports.',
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

  const handleDownload = () => {
    if (!report?.monthlyTrend?.length) {
      return;
    }

    const lines = [['Month', 'Litres'], ...report.monthlyTrend.map((row) => [row.label, row.litres])];
    const csv = lines.map((line) => line.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'groundwater-monthly-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Preparing reports..." />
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
            <strong>Reports unavailable</strong>
            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="page">
        <Loader label="Preparing reports..." />
      </div>
    );
  }

  const { summary, monthlyTrend, topConsumers, statusDistribution, collection } = report;
  const totalDevices = statusDistribution.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Analytics"
        title="Network reports"
        subtitle="Consumption, collections, device health, and the highest-usage households in one view."
        actions={
          <button type="button" className="btn btn-primary" onClick={handleDownload}>
            <Download size={17} />
            Download CSV
          </button>
        }
      />

      <section className="stats-grid">
        <StatCard label="Total consumption" value={formatCompactLitres(summary.totalConsumption)} hint="Current reporting period" icon={Droplets} tone="blue" />
        <StatCard label="Average per household" value={formatCompactLitres(summary.averageConsumption)} hint={`${summary.totalDevices} registered devices`} icon={Users} tone="teal" />
        <StatCard label="Collection rate" value={`${summary.collectionRate}%`} hint="Of issued penalties" icon={TrendingUp} tone="green" />
        <StatCard label="Outstanding penalties" value={formatCurrency(summary.outstandingPenalties)} hint="Awaiting resolution" icon={Wallet} tone="amber" />
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Monthly consumption trend</h3>
              <p className="card-subtitle">Six-month network total</p>
            </div>
            <span className="badge badge-info">
              <BarChart3 size={13} /> Litres
            </span>
          </div>
          <UsageTrendChart data={monthlyTrend} height={300} />
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Top consuming households</h3>
              <p className="card-subtitle">Current cycle, highest first</p>
            </div>
          </div>
          <ConsumptionChart data={topConsumers} height={300} />
        </article>
      </section>

      <section className="grid-2">
        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Collections</h3>
              <p className="card-subtitle">Collected vs outstanding penalties</p>
            </div>
          </div>
          <div className="report-pie-layout">
            <div className="report-pie">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={collection} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={4} stroke="none">
                    {collection.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<CurrencyTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="report-legend">
              {collection.map((item) => (
                <div key={item.name}>
                  <span className="legend-dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  <strong>{formatCurrency(item.value)}</strong>
                </div>
              ))}
            </div>
          </div>
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Device distribution</h3>
              <p className="card-subtitle">Connectivity health across the register</p>
            </div>
          </div>
          <div className="distribution">
            {statusDistribution.map((item) => {
              const percentage = totalDevices > 0 ? Math.round((item.value / totalDevices) * 100) : 0;

              return (
                <div className="distribution-row" key={item.name}>
                  <div className="distribution-label">
                    <span>{item.name}</span>
                    <strong>{item.value}</strong>
                  </div>
                  <span className="distribution-meter">
                    <span className="distribution-fill" style={{ width: `${percentage}%`, background: item.color }} />
                  </span>
                  <span className="distribution-percent">{percentage}%</span>
                </div>
              );
            })}
          </div>
          <dl className="report-highlight-list">
            <div>
              <dt>Active devices</dt>
              <dd>{summary.activeDevices}</dd>
            </div>
            <div>
              <dt>Total devices</dt>
              <dd>{summary.totalDevices}</dd>
            </div>
            <div>
              <dt>Average household usage</dt>
              <dd>{formatLitres(summary.averageConsumption)}</dd>
            </div>
          </dl>
        </article>
      </section>
    </div>
  );
};

export default Reports;

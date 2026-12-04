import { useMemo, useState } from 'react';
import { CalendarDays, Download, Droplets, Gauge, TrendingUp, Waves } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import StatusBadge from '../../components/common/StatusBadge';
import Loader from '../../components/common/Loader';
import EmptyState from '../../components/common/EmptyState';
import UsageTrendChart from '../../components/charts/UsageTrendChart';
import ConsumptionChart from '../../components/charts/ConsumptionChart';
import { useWaterUsage } from '../../hooks/useWaterUsage';
import { formatLitres } from '../../utils/formatWater';

const rangeOptions = [7, 14, 30];
const viewOptions = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

const WaterHistory = () => {
  const { data, loading, error } = useWaterUsage();
  const [range, setRange] = useState(14);
  const [view, setView] = useState('daily');

  const chartData = useMemo(() => {
    if (!data) {
      return [];
    }

    if (view === 'weekly') {
      return data.weeklyUsage;
    }

    if (view === 'monthly') {
      return data.monthlyUsage;
    }

    return data.dailyUsage.slice(-range);
  }, [data, range, view]);

  const summary = useMemo(() => {
    if (!data?.dailyUsage?.length) {
      return { total: 0, average: 0, peak: null };
    }

    const values = data.dailyUsage.map((entry) => entry.litres);
    const total = values.reduce((sum, value) => sum + value, 0);
    const peak = data.dailyUsage.reduce((current, entry) => (entry.litres > current.litres ? entry : current), data.dailyUsage[0]);

    return {
      total,
      average: Math.round(total / values.length),
      peak,
    };
  }, [data]);

  const handleExport = () => {
    if (!data?.readings?.length) {
      return;
    }

    const header = ['Recorded', 'Device', 'Litres', 'Event ID', 'Status'];
    const lines = data.readings.map((reading) => [reading.recordedAt, reading.deviceId, reading.litres, reading.eventId, reading.status]);
    const csv = [header, ...lines].map((line) => line.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = 'groundwater-readings.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="page">
        <Loader label="Loading water usage history..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <Droplets size={19} />
          </span>
          <div>
            <strong>Unable to load water history</strong>
            <p>{error.response?.data?.message || error.message || 'Please refresh the page and try again.'}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <EmptyState title="No water history yet" message="Meter readings will appear after the device sends telemetry." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Water usage"
        title="Consumption history"
        subtitle="Explore daily readings, weekly patterns, and monthly totals for your household."
        actions={
          <button type="button" className="btn btn-secondary" onClick={handleExport}>
            <Download size={17} />
            Export readings
          </button>
        }
      />

      <section className="stats-grid">
        <StatCard
          label="14-day total"
          value={formatLitres(summary.total)}
          hint="Across the visible daily records"
          icon={Droplets}
          tone="blue"
        />
        <StatCard
          label="Daily average"
          value={formatLitres(summary.average)}
          hint="Average over the same period"
          icon={TrendingUp}
          tone="teal"
        />
        <StatCard
          label="Peak day"
          value={formatLitres(summary.peak?.litres || 0)}
          hint={summary.peak?.label || 'No readings'}
          icon={Waves}
          tone="amber"
        />
        <StatCard
          label="Cycle allowance"
          value={formatLitres(data.currentUsage.allowance)}
          hint={`${data.currentUsage.percentage}% consumed`}
          icon={Gauge}
          tone={data.currentUsage.percentage > 100 ? 'red' : 'green'}
        />
      </section>

      <section className="card">
        <div className="card-header card-header-wrap">
          <div>
            <h3 className="card-title">Usage trend</h3>
            <p className="card-subtitle">
              {view === 'daily'
                ? `Showing the last ${range} days`
                : view === 'weekly'
                  ? 'Showing the last eight weeks'
                  : 'Showing the last six months'}
            </p>
          </div>
          <div className="filter-bar">
            <div className="segmented" role="group" aria-label="Usage grouping">
              {viewOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`segmented-btn ${view === option.id ? 'segmented-btn-active' : ''}`}
                  onClick={() => setView(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {view === 'daily' ? (
              <div className="segmented" role="group" aria-label="Date range">
                {rangeOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`segmented-btn ${range === option ? 'segmented-btn-active' : ''}`}
                    onClick={() => setRange(option)}
                  >
                    {option}D
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {view === 'daily' ? (
          <UsageTrendChart data={chartData} height={310} />
        ) : (
          <ConsumptionChart data={chartData} height={310} colors={['#8cc8ef', '#69b4e6', '#45a0dd', '#2589cf', '#1474c4', '#0f5f9e']} />
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Reading log</h3>
            <p className="card-subtitle">Verified meter events from the linked device</p>
          </div>
          <span className="badge badge-info">
            <CalendarDays size={13} />
            {data.readings.length} events
          </span>
        </div>

        {data.readings.length ? (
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
                {data.readings.map((reading) => (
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
        ) : (
          <EmptyState title="No readings yet" message="Meter events will appear here after the device sends its first reading." />
        )}
      </section>
    </div>
  );
};

export default WaterHistory;

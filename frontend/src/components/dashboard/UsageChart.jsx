import UsageTrendChart from '../charts/UsageTrendChart';

const UsageChart = ({ data = [], title = 'Water usage trend', subtitle, children }) => {
  return (
    <article className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">{title}</h3>
          {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      <UsageTrendChart data={data} />
    </article>
  );
};

export default UsageChart;

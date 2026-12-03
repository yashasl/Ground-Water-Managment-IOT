import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompactLitres, formatLitres } from '../../utils/formatWater';

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      <span>{formatLitres(payload[0].value)}</span>
    </div>
  );
};

const ConsumptionChart = ({
  data = [],
  dataKey = 'litres',
  xKey = 'label',
  color = '#1474c4',
  height = 280,
  colors,
}) => {
  return (
    <div className="chart-canvas" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid strokeDasharray="4 4" stroke="#dce8f2" vertical={false} />
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: '#64748b', fontSize: 12 }} tickFormatter={formatCompactLitres} width={70} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(20, 116, 196, 0.06)' }} />
          <Bar dataKey={dataKey} radius={[8, 8, 0, 0]} maxBarSize={46}>
            {data.map((entry, index) => (
              <Cell key={entry[xKey] || index} fill={colors?.[index % colors.length] || color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default ConsumptionChart;

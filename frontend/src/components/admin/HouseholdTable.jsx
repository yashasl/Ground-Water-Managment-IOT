import { ChevronRight } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatLitres, getUsagePercentage } from '../../utils/formatWater';

const HouseholdTable = ({ rows = [], onSelect, compact = false }) => {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Household</th>
            {!compact ? <th>Device</th> : null}
            <th>Allowance</th>
            <th>Consumed</th>
            <th>Usage</th>
            <th>Status</th>
            <th>Penalty</th>
            {onSelect ? <th aria-label="Actions" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const percentage = getUsagePercentage(row.consumed, row.allowance);

            return (
              <tr key={row.id}>
                <td>
                  <div className="table-primary">{row.name}</div>
                  <div className="table-secondary">
                    {row.id} · {row.address}
                  </div>
                </td>
                {!compact ? <td>{row.deviceId}</td> : null}
                <td>{formatLitres(row.allowance)}</td>
                <td>{formatLitres(row.consumed)}</td>
                <td>
                  <div className="inline-usage">
                    <span>{percentage}%</span>
                    <span className="mini-meter">
                      <span
                        className={`mini-meter-fill ${percentage > 100 ? 'mini-danger' : percentage >= 90 ? 'mini-warning' : 'mini-success'}`}
                        style={{ width: `${Math.min(percentage, 100)}%` }}
                      />
                    </span>
                  </div>
                </td>
                <td>
                  <StatusBadge status={row.status} />
                </td>
                <td className={row.penalty ? 'table-strong' : ''}>{formatCurrency(row.penalty)}</td>
                {onSelect ? (
                  <td>
                    <button type="button" className="btn btn-sm btn-ghost table-action" onClick={() => onSelect(row)}>
                      View <ChevronRight size={14} />
                    </button>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default HouseholdTable;

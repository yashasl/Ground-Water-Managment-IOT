import { ChevronRight } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';

const DeviceStatusTable = ({ rows = [], onSelect }) => {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Device</th>
            <th>Household</th>
            <th>Status</th>
            <th>Pump</th>
            <th>Signal</th>
            <th>Last seen</th>
            <th>Firmware</th>
            {onSelect ? <th aria-label="Actions" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <div className="table-primary">{row.id}</div>
                <div className="table-secondary">{row.name}</div>
              </td>
              <td>{row.household}</td>
              <td>
                <StatusBadge status={row.status} />
              </td>
              <td>
                <StatusBadge status={row.pump} />
              </td>
              <td>{row.signal} dBm</td>
              <td>{row.lastSeen}</td>
              <td>{row.firmware}</td>
              {onSelect ? (
                <td>
                  <button type="button" className="btn btn-sm btn-ghost table-action" onClick={() => onSelect(row)}>
                    View <ChevronRight size={14} />
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default DeviceStatusTable;

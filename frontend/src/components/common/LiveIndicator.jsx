// Small "Live" badge showing the state of the live-update connection.
const LABELS = {
  live: { text: 'Live', className: 'badge-success' },
  connecting: { text: 'Connecting…', className: 'badge-neutral' },
  reconnecting: { text: 'Reconnecting…', className: 'badge-warning' },
  off: { text: 'Live updates off', className: 'badge-neutral' },
};

const LiveIndicator = ({ state }) => {
  const label = LABELS[state] || LABELS.off;
  return (
    <span className={`badge ${label.className}`} title="Updates appear automatically without refreshing the page">
      <span className={`live-dot live-dot-${state}`} aria-hidden="true" />
      {label.text}
    </span>
  );
};

export default LiveIndicator;

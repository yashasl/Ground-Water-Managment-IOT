import { Inbox } from 'lucide-react';

const EmptyState = ({ title = 'Nothing here yet', message, icon: Icon = Inbox, action }) => {
  return (
    <div className="empty-state">
      <span className="empty-state-icon" aria-hidden="true">
        <Icon size={26} />
      </span>
      <h3>{title}</h3>
      {message ? <p>{message}</p> : null}
      {action ? <div className="empty-state-action">{action}</div> : null}
    </div>
  );
};

export default EmptyState;

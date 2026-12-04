import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

const pageTitles = {
  '/dashboard': 'Household dashboard',
  '/water-history': 'Water usage history',
  '/payments': 'Payments & penalties',
  '/device': 'Device status',
  '/profile': 'My profile',
  '/admin': 'Administration overview',
  '/admin/users': 'Manage households',
  '/admin/devices': 'Manage devices',
  '/admin/allowances': 'Water allowances',
  '/admin/penalties': 'Penalties',
  '/admin/payments': 'Payments',
  '/admin/reports': 'Reports',
};

const getInitials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

const Navbar = ({ onMenuClick }) => {
  const { user, isDemo, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const title = pageTitles[location.pathname] || 'Groundwater management';
  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="btn btn-icon btn-ghost topbar-menu" onClick={onMenuClick} aria-label="Open navigation">
          <Menu size={20} />
        </button>
        <div>
          <p className="topbar-context">{today}</p>
          <h2 className="topbar-title">{title}</h2>
        </div>
      </div>

      <div className="topbar-right">
        {isDemo ? (
          <span className="demo-pill">
            <ShieldCheck size={14} />
            Demo mode
          </span>
        ) : null}

        <button
          type="button"
          className="btn btn-icon btn-ghost notification-button"
          aria-label="Notifications are not available yet"
          title="Notifications are not available yet"
          disabled
        >
          <Bell size={19} />
        </button>

        <div className="topbar-user">
          <span className="avatar">{getInitials(user?.name)}</span>
          <div className="topbar-user-copy">
            <strong>{user?.name || 'Guest'}</strong>
            <span>{user?.role === 'admin' ? 'Administrator' : 'Resident'}</span>
          </div>
        </div>

        <button type="button" className="btn btn-icon btn-ghost" onClick={handleLogout} aria-label="Sign out" title="Sign out">
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
};

export default Navbar;

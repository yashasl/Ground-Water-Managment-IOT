import { NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CreditCard,
  Cpu,
  Droplets,
  Gauge,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { demoMode } from '../../utils/withMockFallback';

const userNavigation = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/water-history', label: 'Water usage', icon: Droplets },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/device', label: 'Device status', icon: Cpu },
  { to: '/profile', label: 'My profile', icon: UserRound },
];

const adminNavigation = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Households', icon: Users },
  { to: '/admin/devices', label: 'Devices', icon: Cpu },
  { to: '/admin/allowances', label: 'Allowances', icon: Gauge },
  { to: '/admin/penalties', label: 'Penalties', icon: AlertTriangle },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
  { to: '/profile', label: 'My profile', icon: UserRound },
];

const Sidebar = ({ open, onClose }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const navigation = user?.role === 'admin' ? adminNavigation : userNavigation;
  const sectionLabel = user?.role === 'admin' ? 'Administration' : 'Household';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand">
        <span className="brand-mark" aria-hidden="true">
          <Droplets size={24} />
        </span>
        <div>
          <strong>Groundwater</strong>
          <span>Management system</span>
        </div>
        <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close navigation">
          <X size={18} />
        </button>
      </div>

      <div className="sidebar-role">
        <span>{sectionLabel}</span>
        <span className="role-chip">
          <ShieldCheck size={13} />
          {user?.role === 'admin' ? 'Administrator' : 'Resident'}
        </span>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {navigation.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            onClick={onClose}
          >
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-note">
          <ShieldCheck size={17} />
          <div>
            <strong>{demoMode ? 'Demo workspace' : 'Secure workspace'}</strong>
            <span>
              {demoMode
                ? 'Interface data is simulated until the API is connected.'
                : 'Readings, penalties, payments, and pump status are loaded from the backend.'}
            </span>
          </div>
        </div>
        <button type="button" className="sidebar-logout" onClick={handleLogout}>
          <LogOut size={18} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;

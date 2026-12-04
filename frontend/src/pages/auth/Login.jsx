import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Droplets,
  Eye,
  EyeOff,
  Gauge,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
  Waves,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { demoAccounts } from '../../data/mockData';
import { demoMode } from '../../utils/withMockFallback';

const Login = () => {
  const { login, loginDemo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: '' }));
    setServerError('');
  };

  const validate = () => {
    const nextErrors = {};

    if (!form.email.trim()) {
      nextErrors.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!form.password) {
      nextErrors.password = 'Password is required.';
    }

    setFieldErrors(nextErrors);

    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validate()) {
      return;
    }

    setLoading(true);
    setServerError('');

    try {
      const session = await login({ email: form.email.trim(), password: form.password });
      const fallbackPath = session.user.role === 'admin' ? '/admin' : '/dashboard';
      navigate(location.state?.from?.pathname || fallbackPath, { replace: true });
    } catch (error) {
      setServerError(error.response?.data?.message || error.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = (role) => {
    const session = loginDemo(role);

    navigate(session.user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
  };

  return (
    <div className="auth-page">
      <section className="auth-brand">
        <div className="auth-orb auth-orb-one" aria-hidden="true" />
        <div className="auth-orb auth-orb-two" aria-hidden="true" />
        <div className="auth-brand-inner">
          <div className="auth-brand-top">
            <span className="brand-mark brand-mark-lg">
              <Droplets size={28} />
            </span>
            <span>Groundwater Management</span>
          </div>

          <h1>Water intelligence for every household.</h1>
          <p className="auth-brand-copy">
            Monitor groundwater usage, manage allowances, settle penalties, and control pump access from one clear
            workspace.
          </p>

          <div className="auth-feature-list">
            <div>
              <span className="auth-feature-icon">
                <Waves size={18} />
              </span>
              <div>
                <strong>Live usage visibility</strong>
                <span>Daily, weekly, and monthly consumption in one view.</span>
              </div>
            </div>
            <div>
              <span className="auth-feature-icon">
                <Gauge size={18} />
              </span>
              <div>
                <strong>Allowance guardrails</strong>
                <span>Automatic threshold alerts and penalty tracking.</span>
              </div>
            </div>
            <div>
              <span className="auth-feature-icon">
                <ShieldCheck size={18} />
              </span>
              <div>
                <strong>Authoritative controls</strong>
                <span>The backend remains the source of truth for every command.</span>
              </div>
            </div>
          </div>

          <div className="auth-brand-stats">
            <div>
              <strong>MQTT</strong>
              <span>Device telemetry</span>
            </div>
            <div>
              <strong>Razorpay</strong>
              <span>Verified payments</span>
            </div>
            <div>
              <strong>JWT</strong>
              <span>Signed access</span>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <Link to="/" className="auth-mobile-brand">
            <span className="brand-mark">
              <Droplets size={20} />
            </span>
            <span>Groundwater</span>
          </Link>

          <div className="auth-heading">
            <span className="badge badge-info">Secure sign in</span>
            <h2>Welcome back</h2>
            <p>{demoMode ? 'Use your account or open a demo workspace to explore the interface.' : 'Use your registered household or administrator account.'}</p>
          </div>

          {serverError ? (
            <div className="alert alert-danger" role="alert">
              <span className="alert-icon">
                <Lock size={18} />
              </span>
              <div>
                <strong>Sign in failed</strong>
                <p>{serverError}</p>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">
                Email address
              </label>
              <div className="input-shell">
                <Mail size={17} />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  className="form-input input-with-icon"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={form.email}
                  onChange={updateField}
                  aria-invalid={Boolean(fieldErrors.email)}
                />
              </div>
              {fieldErrors.email ? <p className="form-error">{fieldErrors.email}</p> : null}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <div className="input-shell">
                <Lock size={17} />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input input-with-icon input-with-action"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={updateField}
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {fieldErrors.password ? <p className="form-error">{fieldErrors.password}</p> : null}
            </div>

            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
              {loading ? <span className="spinner spinner-sm" aria-hidden="true" /> : <ArrowRight size={18} />}
              <span>{loading ? 'Signing in...' : 'Sign in'}</span>
            </button>
          </form>

          {demoMode ? (
            <>
              <div className="auth-divider">
                <span>or open a demo workspace</span>
              </div>

              <div className="demo-account-grid">
                <button type="button" className="demo-account" onClick={() => handleDemo('user')}>
                  <span className="demo-account-icon">
                    <UserRound size={18} />
                  </span>
                  <span>
                    <strong>Resident demo</strong>
                    <small>{demoAccounts.user.email}</small>
                    <small>Password: {demoAccounts.user.password}</small>
                  </span>
                </button>
                <button type="button" className="demo-account" onClick={() => handleDemo('admin')}>
                  <span className="demo-account-icon demo-account-icon-admin">
                    <ShieldCheck size={18} />
                  </span>
                  <span>
                    <strong>Admin demo</strong>
                    <small>{demoAccounts.admin.email}</small>
                    <small>Password: {demoAccounts.admin.password}</small>
                  </span>
                </button>
              </div>
            </>
          ) : null}

          <p className="auth-switch">
            New household? <Link to="/register">Create an account</Link>
          </p>
        </div>
        <p className="auth-legal">
          {demoMode
            ? 'Demo environment · Mock data is enabled. No real payments or pump commands are processed.'
            : 'Secure environment · Razorpay payments are verified by the backend and pump commands are backend-authoritative.'}
        </p>
      </section>
    </div>
  );
};

export default Login;

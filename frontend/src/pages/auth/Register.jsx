import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Droplets,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Waves,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { demoMode } from '../../utils/withMockFallback';

const initialForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
  password: '',
  confirmPassword: '',
};

const Register = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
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

    if (form.name.trim().length < 2) {
      nextErrors.name = 'Full name must be at least 2 characters.';
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (form.phone && !/^[+]?[0-9 -]{7,20}$/.test(form.phone.trim())) {
      nextErrors.phone = 'Phone number must contain 7 to 20 valid characters.';
    }

    if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    } else if (!/[a-z]/.test(form.password) || !/[A-Z]/.test(form.password) || !/[0-9]/.test(form.password)) {
      nextErrors.password = 'Use uppercase, lowercase, and numeric characters.';
    }

    if (form.confirmPassword !== form.password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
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
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        address: form.address.trim() || undefined,
        password: form.password,
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setServerError(error.response?.data?.message || error.message || 'Unable to create your account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-brand auth-brand-register">
        <div className="auth-orb auth-orb-one" aria-hidden="true" />
        <div className="auth-orb auth-orb-two" aria-hidden="true" />
        <div className="auth-brand-inner">
          <div className="auth-brand-top">
            <span className="brand-mark brand-mark-lg">
              <Droplets size={28} />
            </span>
            <span>Groundwater Management</span>
          </div>

          <h1>Join a more transparent water network.</h1>
          <p className="auth-brand-copy">
            Create a household account to follow your allowance, see every reading, and resolve penalties before they
            affect pump access.
          </p>

          <div className="auth-feature-list">
            <div>
              <span className="auth-feature-icon">
                <Waves size={18} />
              </span>
              <div>
                <strong>Every litre accounted for</strong>
                <span>Device readings are tied to a unique event ID.</span>
              </div>
            </div>
            <div>
              <span className="auth-feature-icon">
                <CheckCircle2 size={18} />
              </span>
              <div>
                <strong>Clear allowance status</strong>
                <span>Know when you are close to the limit before it is exceeded.</span>
              </div>
            </div>
            <div>
              <span className="auth-feature-icon">
                <ShieldCheck size={18} />
              </span>
              <div>
                <strong>Protected account</strong>
                <span>Passwords are hashed by the backend when the API is running.</span>
              </div>
            </div>
          </div>

          {demoMode ? (
            <div className="auth-callout">
              <strong>Demo account available</strong>
              <span>You can also explore the interface from the login page without creating an account.</span>
            </div>
          ) : null}
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card auth-card-wide">
          <Link to="/" className="auth-mobile-brand">
            <span className="brand-mark">
              <Droplets size={20} />
            </span>
            <span>Groundwater</span>
          </Link>

          <div className="auth-heading">
            <span className="badge badge-info">New household</span>
            <h2>Create your account</h2>
            <p>Add your household details. Allowance and device linking can be completed by an administrator.</p>
          </div>

          {serverError ? (
            <div className="alert alert-danger" role="alert">
              <span className="alert-icon">
                <Lock size={18} />
              </span>
              <div>
                <strong>Registration failed</strong>
                <p>{serverError}</p>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="register-name">
                Full name
              </label>
              <div className="input-shell">
                <User size={17} />
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  className="form-input input-with-icon"
                  placeholder="Aarav Sharma"
                  autoComplete="name"
                  value={form.name}
                  onChange={updateField}
                  aria-invalid={Boolean(fieldErrors.name)}
                />
              </div>
              {fieldErrors.name ? <p className="form-error">{fieldErrors.name}</p> : null}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="register-email">
                Email address
              </label>
              <div className="input-shell">
                <Mail size={17} />
                <input
                  id="register-email"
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

            <div className="form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="register-phone">
                  Phone <span className="form-optional">(optional)</span>
                </label>
                <div className="input-shell">
                  <Phone size={17} />
                  <input
                    id="register-phone"
                    name="phone"
                    type="tel"
                    className="form-input input-with-icon"
                    placeholder="+91 98765 40001"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={updateField}
                    aria-invalid={Boolean(fieldErrors.phone)}
                  />
                </div>
                {fieldErrors.phone ? <p className="form-error">{fieldErrors.phone}</p> : null}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="register-address">
                  Address <span className="form-optional">(optional)</span>
                </label>
                <div className="input-shell">
                  <MapPin size={17} />
                  <input
                    id="register-address"
                    name="address"
                    type="text"
                    className="form-input input-with-icon"
                    placeholder="Colony, city"
                    autoComplete="street-address"
                    value={form.address}
                    onChange={updateField}
                  />
                </div>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="register-password">
                  Password
                </label>
                <div className="input-shell">
                  <Lock size={17} />
                  <input
                    id="register-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    className="form-input input-with-icon input-with-action"
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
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

              <div className="form-group">
                <label className="form-label" htmlFor="register-confirm">
                  Confirm password
                </label>
                <div className="input-shell">
                  <Lock size={17} />
                  <input
                    id="register-confirm"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    className="form-input input-with-icon"
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={updateField}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  />
                </div>
                {fieldErrors.confirmPassword ? <p className="form-error">{fieldErrors.confirmPassword}</p> : null}
              </div>
            </div>

            <p className="form-hint">
              Use at least 8 characters with uppercase, lowercase, and a number.{' '}
              {demoMode
                ? 'Demo mode stores the session only in this browser.'
                : 'Your session is stored in this browser and validated by the backend.'}
            </p>

            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
              {loading ? <span className="spinner spinner-sm" aria-hidden="true" /> : <ArrowRight size={18} />}
              <span>{loading ? 'Creating account...' : 'Create account'}</span>
            </button>
          </form>

          <p className="auth-switch">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
        <p className="auth-legal">
          {demoMode
            ? 'Demo environment · No real payments, pump commands, or water data are processed.'
            : 'Your account data is stored by the Groundwater Management API. Payments use the backend Razorpay integration.'}
        </p>
      </section>
    </div>
  );
};

export default Register;

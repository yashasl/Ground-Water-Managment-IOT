import { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Home, Mail, MapPin, Phone, Save, ShieldCheck, UserRound } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { formatDate } from '../../utils/formatDate';

const Profile = () => {
  const { user, isDemo, updateProfile } = useAuth();
  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    address: user?.address || '',
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm({
      name: user?.name || '',
      phone: user?.phone || '',
      address: user?.address || '',
    });
  }, [user]);

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setMessage('');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');

    try {
      await updateProfile({
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        address: form.address.trim() || undefined,
      });
      setMessage('Your profile was updated.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to update your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Account"
        title="My profile"
        subtitle="Keep your household contact details current so administrators can reach you about allowances and penalties."
        actions={<StatusBadge status={user?.accountStatus || 'active'} />}
      />

      {message ? (
        <div className="alert alert-success" role="status">
          <span className="alert-icon">
            <CheckCircle2 size={19} />
          </span>
          <div>
            <strong>Profile saved</strong>
            <p>{message}</p>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="alert alert-danger" role="alert">
          <span className="alert-icon">
            <UserRound size={19} />
          </span>
          <div>
            <strong>Unable to save profile</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : null}

      <section className="profile-layout">
        <article className="card profile-summary-card">
          <span className="profile-avatar">{user?.name?.slice(0, 2).toUpperCase() || 'GW'}</span>
          <h3>{user?.name}</h3>
          <p>{user?.email}</p>
          <StatusBadge status={user?.accountStatus || 'active'} />

          <dl className="profile-summary-list">
            <div>
              <dt>
                <ShieldCheck size={15} /> Role
              </dt>
              <dd>{user?.role === 'admin' ? 'Administrator' : 'Resident'}</dd>
            </div>
            <div>
              <dt>
                <Home size={15} /> Household
              </dt>
              <dd>{user?.householdName || user?.householdId || 'Not linked yet'}</dd>
            </div>
            <div>
              <dt>
                <CalendarDays size={15} /> Joined
              </dt>
              <dd>{formatDate(user?.joinedOn || user?.created_at)}</dd>
            </div>
          </dl>

          {isDemo ? (
            <p className="profile-demo-note">
              You are signed in with a demo session. Profile changes are saved only in this browser.
            </p>
          ) : null}
        </article>

        <article className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Contact details</h3>
              <p className="card-subtitle">Email is managed by the administrator and cannot be edited here.</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="profile-form">
            <div className="form-group">
              <label className="form-label" htmlFor="profile-name">
                Full name
              </label>
              <div className="input-shell">
                <UserRound size={17} />
                <input
                  id="profile-name"
                  name="name"
                  type="text"
                  className="form-input input-with-icon"
                  value={form.name}
                  onChange={updateField}
                  autoComplete="name"
                  required
                  minLength={2}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="profile-email">
                Email address
              </label>
              <div className="input-shell">
                <Mail size={17} />
                <input id="profile-email" type="email" className="form-input input-with-icon" value={user?.email || ''} readOnly />
              </div>
              <p className="form-hint">Contact an administrator to change the account email.</p>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="profile-phone">
                Phone number
              </label>
              <div className="input-shell">
                <Phone size={17} />
                <input
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  className="form-input input-with-icon"
                  value={form.phone}
                  onChange={updateField}
                  autoComplete="tel"
                  placeholder="+91 98765 40001"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="profile-address">
                Household address
              </label>
              <div className="input-shell input-shell-textarea">
                <MapPin size={17} />
                <textarea
                  id="profile-address"
                  name="address"
                  className="form-input input-with-icon"
                  value={form.address}
                  onChange={updateField}
                  rows={3}
                  placeholder="Colony, street, city"
                  autoComplete="street-address"
                />
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <span className="spinner spinner-sm" aria-hidden="true" /> : <Save size={17} />}
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </article>
      </section>
    </div>
  );
};

export default Profile;

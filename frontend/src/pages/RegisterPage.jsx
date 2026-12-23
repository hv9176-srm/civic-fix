import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getPasswordStrength, validateEmail, validatePhone } from '../utils/format';
import { Layout } from '../components/Layout';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const strength = getPasswordStrength(form.password);

  const setField = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.full_name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!validateEmail(form.email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!validatePhone(form.phone)) {
      setError('Please enter a valid phone number (10–15 digits) or leave it blank.');
      return;
    }
    if (!strength.isValid) {
      setError('Password must be at least 8 characters with uppercase, numbers, or symbols.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name,
        email: form.email,
        phone: form.phone,
        password: form.password,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="auth-wrap">
        <div className="card card-pad-lg auth-card">
          <div className="flex items-center gap-2 mb-3">
            <span className="brand-mark" style={{ width: 32, height: 32 }}>
              <ShieldCheck size={18} />
            </span>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Create Citizen Account</h1>
          </div>
          <p className="text-sm text-secondary mb-4">
            Your email and phone stay private and are never shown on the public issues map.
          </p>

          {error && (
            <div className="alert alert-error mb-4" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack" noValidate>
            <div className="form-group">
              <label htmlFor="reg-name" className="form-label">
                Full name *
              </label>
              <input
                id="reg-name"
                type="text"
                className="input"
                placeholder="e.g., Priya Menon"
                value={form.full_name}
                onChange={setField('full_name')}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="reg-email" className="form-label">
                Email address *
              </label>
              <input
                id="reg-email"
                type="email"
                className="input"
                placeholder="you@example.com"
                autoComplete="email"
                value={form.email}
                onChange={setField('email')}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="reg-phone" className="form-label">
                Phone number <span className="text-muted font-semibold">(optional)</span>
              </label>
              <input
                id="reg-phone"
                type="tel"
                className="input"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={setField('phone')}
              />
            </div>

            <div className="form-group">
              <div className="form-label-row">
                <label htmlFor="reg-password" className="form-label">
                  Password *
                </label>
                {form.password && (
                  <span className="text-xs font-semibold" style={{ color: strength.color }}>
                    {strength.label}
                  </span>
                )}
              </div>
              <input
                id="reg-password"
                type="password"
                className="input"
                placeholder="Min 8 characters"
                autoComplete="new-password"
                value={form.password}
                onChange={setField('password')}
                required
              />
              {form.password && (
                <div className="strength-meter">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="strength-bar"
                      style={{ background: strength.score >= i ? strength.color : undefined }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="reg-confirm" className="form-label">
                Confirm password *
              </label>
              <input
                id="reg-confirm"
                type="password"
                className="input"
                placeholder="Re-enter password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={setField('confirmPassword')}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg mt-2" disabled={submitting}>
              <UserPlus size={18} />
              {submitting ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <p className="text-sm text-secondary mt-4" style={{ textAlign: 'center', marginBottom: 0 }}>
            Already registered?{' '}
            <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}

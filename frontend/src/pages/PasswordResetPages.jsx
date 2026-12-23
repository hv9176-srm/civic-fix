import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { api } from '../services/api';
import { getPasswordStrength, validateEmail } from '../utils/format';
import { Layout } from '../components/Layout';

const linkStyle = { color: 'var(--primary)', fontWeight: 600 };

function ResetCard({ title, error, success, children }) {
  return (
    <Layout>
      <div className="auth-wrap">
        <div className="card card-pad-lg auth-card">
          <div className="flex items-center gap-2 mb-3">
            <span className="brand-mark" style={{ width: 32, height: 32 }}>
              <KeyRound size={18} />
            </span>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>{title}</h1>
          </div>
          {error && (
            <div className="alert alert-error mb-4" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}
          {success ? (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{success}</span>
            </div>
          ) : (
            children
          )}
          <p className="text-sm mt-4" style={{ textAlign: 'center', marginBottom: 0 }}>
            <Link to="/login" style={linkStyle}>
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setSuccess(res.detail);
    } catch (err) {
      setError(err.message || 'Could not send the reset link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResetCard title="Forgot password" error={error} success={success}>
      <p className="text-sm text-secondary mb-4">Enter your email and we will send you a link to choose a new one.</p>
      <form onSubmit={handleSubmit} className="stack" noValidate>
        <div className="form-group">
          <label htmlFor="forgot-email" className="form-label">
            Email address
          </label>
          <input
            id="forgot-email"
            type="email"
            className="input"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
          {submitting ? 'Sending...' : 'Send reset link'}
        </button>
      </form>
    </ResetCard>
  );
}

export function ResetPasswordPage() {
  // The emailed link carries the one-time token after "#".
  const [token] = useState(() => window.location.hash.slice(1));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(token ? '' : 'This link is incomplete. Please open it from your email again.');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!getPasswordStrength(password).isValid) {
      setError('Password must be at least 8 characters with uppercase, numbers, or symbols.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await api.resetPassword(token, password);
      setSuccess('Your password was changed. You can sign in with it now.');
    } catch (err) {
      setError(err.message || 'Could not change the password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResetCard title="Choose a new password" error={error} success={success}>
      <form onSubmit={handleSubmit} className="stack" noValidate>
        <div className="form-group">
          <label htmlFor="reset-password" className="form-label">
            New password
          </label>
          <input
            id="reset-password"
            type="password"
            className="input"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="form-group">
          <label htmlFor="reset-confirm" className="form-label">
            Repeat new password
          </label>
          <input
            id="reset-confirm"
            type="password"
            className="input"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || !token}>
          {submitting ? 'Saving...' : 'Change password'}
        </button>
      </form>
      <p className="text-sm text-secondary mt-4" style={{ textAlign: 'center', marginBottom: 0 }}>
        Link not working?{' '}
        <Link to="/forgot-password" style={linkStyle}>
          Get a new one
        </Link>
      </p>
    </ResetCard>
  );
}

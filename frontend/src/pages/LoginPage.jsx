import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isMockMode } from '../services/api';
import { validateEmail } from '../utils/format';
import { Layout } from '../components/Layout';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email, password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = () => {
    setEmail('aarav@civicfix.demo');
    setPassword('CivicFix@2026');
    setError('');
  };

  return (
    <Layout>
      <div className="auth-wrap">
        <div className="card card-pad-lg auth-card">
          <div className="flex items-center gap-2 mb-3">
            <span className="brand-mark" style={{ width: 32, height: 32 }}>
              <ShieldCheck size={18} />
            </span>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Sign in to CivicFix</h1>
          </div>
          <p className="text-sm text-secondary mb-4">
            Report civic issues, track status updates, and view resolution proof.
          </p>

          {isMockMode && (
            <div className="alert alert-info mb-4" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="text-xs">
                <strong>Demo citizen:</strong> <code>aarav@civicfix.demo</code> / <code>CivicFix@2026</code>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={fillDemoAccount}>
                Fill
              </button>
            </div>
          )}

          {error && (
            <div className="alert alert-error mb-4" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack" noValidate>
            <div className="form-group">
              <label htmlFor="login-email" className="form-label">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                className="input"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                className="input"
                placeholder="Enter your password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {!isMockMode && (
                <Link to="/forgot-password" className="text-sm" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  Forgot password?
                </Link>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-lg mt-2" disabled={submitting}>
              <LogIn size={18} />
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="text-sm text-secondary mt-4" style={{ textAlign: 'center', marginBottom: 0 }}>
            New to CivicFix?{' '}
            <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 600 }}>
              Create citizen account
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}

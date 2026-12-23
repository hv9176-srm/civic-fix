import { useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isMockMode } from '../services/api';
import { API_BASE_URL } from '../utils/constants';
import { formatDateTime } from '../utils/format';
import { Layout } from '../components/Layout';

export function ProfilePage() {
  const { user, tokenExpiresAt, updatePreferences } = useAuth();
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleToggle = async (key) => {
    setSaving(true);
    setSavedMsg('');
    try {
      await updatePreferences({ [key]: !user[key] });
      setSavedMsg('Privacy preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <div className="container page-section" style={{ maxWidth: 760 }}>
        <div className="page-header">
          <div>
            <h1 className="page-title">Profile &amp; Privacy</h1>
            <p className="page-subtitle">Manage how your identity is protected across CivicFix.</p>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad">
            <h2 className="flex items-center gap-2" style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>
              <User size={18} color="#0f766e" /> Account Details
            </h2>
            <div className="form-grid-2">
              <div>
                <div className="text-xs text-muted font-semibold">Full Name</div>
                <div className="font-semibold mt-1">{user.full_name}</div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">Role</div>
                <div className="mt-1">
                  <span className="badge" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                    {user.role.toUpperCase()}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">Email (Private)</div>
                <div className="mt-1">{user.email}</div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">Phone (Private)</div>
                <div className="mt-1">{user.phone || 'Not provided'}</div>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <h2 className="flex items-center gap-2" style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>
              <Lock size={18} color="#0f766e" /> Privacy Preferences
            </h2>
            <div className="stack">
              <div className="toggle-row">
                <div>
                  <div className="text-sm font-semibold">Report anonymously by default</div>
                  <div className="text-xs text-muted">
                    Displays &ldquo;Anonymous Citizen&rdquo; on the public map while keeping your account verified for tracking.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(user.default_anonymous)}
                  className="toggle-btn"
                  disabled={saving}
                  onClick={() => handleToggle('default_anonymous')}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <div className="toggle-row">
                <div>
                  <div className="text-sm font-semibold">Status update notifications</div>
                  <div className="text-xs text-muted">
                    Receive email alerts when your complaint changes status, gets escalated, or is resolved with proof.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(user.email_notifications)}
                  className="toggle-btn"
                  disabled={saving}
                  onClick={() => handleToggle('email_notifications')}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            {savedMsg && (
              <div className="alert alert-success mt-3">
                <CheckCircle2 size={16} />
                <span>{savedMsg}</span>
              </div>
            )}
          </div>

          <div className="card card-pad">
            <h2 className="flex items-center gap-2" style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>
              <ShieldCheck size={18} color="#0f766e" /> Session &amp; Backend Connection
            </h2>
            <div className="form-grid-2 text-sm">
              <div>
                <div className="text-xs text-muted font-semibold">Active Mode</div>
                <div className="mt-1 font-semibold">
                  {isMockMode ? 'Persistent Dev Storage (localStorage + IndexedDB)' : 'Live FastAPI Backend'}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">API Endpoint</div>
                <div className="mt-1">
                  <code className="text-xs">{API_BASE_URL}</code>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">Member Since</div>
                <div className="mt-1">{formatDateTime(user.created_at)}</div>
              </div>
              <div>
                <div className="text-xs text-muted font-semibold">Session Expires</div>
                <div className="mt-1">{tokenExpiresAt ? formatDateTime(new Date(tokenExpiresAt).toISOString()) : 'Active'}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

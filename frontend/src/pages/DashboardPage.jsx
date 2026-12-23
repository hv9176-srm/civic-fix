import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  ChevronRight,
  ImageOff,
  MapPin,
  PlusCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api } from '../services/api';
import { COMPLAINT_STATUSES, ISSUE_CATEGORIES, SEVERITY_LEVELS } from '../utils/constants';
import { formatRelativeTime } from '../utils/format';
import { Layout } from '../components/Layout';
import {
  CategoryBadge,
  EscalatedBadge,
  PriorityPill,
  SeverityBadge,
  SlaBadge,
  StatusBadge,
} from '../components/Badges';

export function DashboardPage() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, in_progress: 0, resolved: 0, escalated: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastSynced, setLastSynced] = useState(null);

  const [filters, setFilters] = useState({
    search: '',
    status: 'all',
    category: 'all',
    severity: 'all',
    sort: 'newest',
  });

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMyComplaints(filters);
      setItems(res.items || []);
      setSummary(res.summary || { total: 0, active: 0, in_progress: 0, resolved: 0, escalated: 0 });
      setLastSynced(new Date().toISOString());
    } catch (err) {
      setError(err.message || 'Unable to load your complaints.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  // Light live-tracking poll every 30s while tab is visible
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadComplaints();
      }
    }, 30000);
    return () => clearInterval(id);
  }, [loadComplaints]);

  return (
    <Layout>
      <div className="container page-section">
        <div className="page-header">
          <div>
            <h1 className="page-title">My Complaints</h1>
            <p className="page-subtitle">
              Track live status updates, SLA deadlines, and resolution proof for every report you filed.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={loadComplaints} disabled={loading}>
              <RefreshCw size={15} />
              Refresh
            </button>
            <Link to="/report" className="btn btn-primary">
              <PlusCircle size={16} />
              Report Issue
            </Link>
          </div>
        </div>

        <div className="stats-grid">
          <div className="card stat-card">
            <span className="stat-label">Total Reported</span>
            <span className="stat-value tabular">{summary.total}</span>
          </div>
          <div className="card stat-card">
            <span className="stat-label">Active / In Progress</span>
            <span className="stat-value tabular" style={{ color: 'var(--info)' }}>
              {summary.active}
            </span>
          </div>
          <div className="card stat-card">
            <span className="stat-label">Resolved</span>
            <span className="stat-value tabular" style={{ color: 'var(--success)' }}>
              {summary.resolved}
            </span>
          </div>
          <div className="card stat-card">
            <span className="stat-label">Escalated</span>
            <span className="stat-value tabular" style={{ color: summary.escalated > 0 ? 'var(--danger)' : 'var(--text)' }}>
              {summary.escalated}
            </span>
          </div>
        </div>

        <div className="card filter-bar">
          <div className="filter-search">
            <Search size={16} />
            <input
              type="text"
              className="input"
              placeholder="Search title, reference ID, or street..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            />
          </div>

          <select
            className="select"
            aria-label="Status filter"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="all">All Statuses</option>
            <option value="escalated">Escalated</option>
            {COMPLAINT_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Category filter"
            value={filters.category}
            onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          >
            <option value="all">All Categories</option>
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.short}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Severity filter"
            value={filters.severity}
            onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
          >
            <option value="all">All Severities</option>
            {SEVERITY_LEVELS.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="Sort complaints"
            value={filters.sort}
            onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))}
          >
            <option value="newest">Newest First</option>
            <option value="priority_desc">Highest Priority</option>
            <option value="sla_asc">SLA Due Soonest</option>
          </select>
        </div>

        {error && (
          <div className="alert alert-error mb-4">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="page-loader">
            <div className="spinner" />
            <span className="text-sm">Loading your complaints...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="card empty-state">
            <h3 style={{ margin: 0 }}>No complaints found</h3>
            <p className="text-sm text-secondary" style={{ margin: 0 }}>
              {summary.total === 0
                ? 'You have not reported any civic issues yet. Submit your first report to start tracking.'
                : 'Try adjusting your search or filter selections.'}
            </p>
            <Link to="/report" className="btn btn-primary mt-2">
              <PlusCircle size={16} /> Report an Issue
            </Link>
          </div>
        ) : (
          <div className="complaint-list">
            {items.map((c) => (
              <Link key={c.id} to={`/complaints/${c.id}`} className="card complaint-card">
                <div className="complaint-thumb">
                  {c.images?.[0]?.url ? (
                    <img src={c.images[0].url} alt={c.title} />
                  ) : (
                    <ImageOff size={22} />
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-xs font-bold text-muted tabular">{c.reference_code}</span>
                    <StatusBadge status={c.status} />
                    <SeverityBadge severity={c.ai_analysis?.severity} />
                    {c.is_escalated && c.status !== 'resolved' && <EscalatedBadge level={c.escalation_level} />}
                    {c.resolution_proof && (
                      <span className="badge" style={{ background: '#d1fae5', color: '#065f46' }}>
                        <Camera size={12} /> Proof Available
                      </span>
                    )}
                  </div>

                  <h3 style={{ margin: '4px 0', fontSize: '1.03rem' }}>{c.title}</h3>
                  <p className="text-sm text-secondary" style={{ margin: '0 0 8px' }}>
                    {c.ai_analysis?.summary || c.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                    <CategoryBadge category={c.category} />
                    <span className="flex items-center gap-1">
                      <MapPin size={13} /> {c.location.area_label}
                    </span>
                    <SlaBadge slaDeadline={c.sla_deadline} status={c.status} />
                    <span>Updated {formatRelativeTime(c.updated_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <PriorityPill score={c.ai_analysis?.priority_score} />
                  <ChevronRight size={18} color="#94a3b8" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {lastSynced && (
          <p className="text-xs text-muted mt-4" style={{ textAlign: 'right' }}>
            Live tracking active · Last synced {formatRelativeTime(lastSynced)}
          </p>
        )}
      </div>
    </Layout>
  );
}

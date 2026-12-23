import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import { AlertTriangle, Camera, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  CATEGORY_MAP,
  COMPLAINT_STATUSES,
  DEFAULT_CENTER,
  ISSUE_CATEGORIES,
  SEVERITY_LEVELS,
  STATUS_MAP,
} from '../utils/constants';
import { formatRelativeTime } from '../utils/format';
import { Layout } from '../components/Layout';
import { CategoryBadge, EscalatedBadge, SeverityBadge, StatusBadge } from '../components/Badges';

function getPinColor(issue) {
  if (issue.is_escalated) return '#dc2626';
  return STATUS_MAP[issue.status]?.color || '#0f766e';
}

function makeIssueIcon(issue, isSelected) {
  const color = getPinColor(issue);
  const scale = isSelected ? 'transform:rotate(-45deg) scale(1.2);' : '';
  const cls = `civic-pin${issue.is_escalated ? ' escalated' : ''}`;
  return L.divIcon({
    className: 'civic-pin-wrapper',
    html: `<div class="${cls}" style="background:${color};${scale}"><div class="civic-pin-inner"></div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function NearbyMapPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markerMapRef = useRef({});
  const hasFittedBoundsRef = useRef(false);

  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [filters, setFilters] = useState({
    category: 'all',
    status: 'all',
    severity: 'all',
    search: '',
    mine_only: false,
  });

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMapIssues(filters);
      setIssues(res.items || []);
    } catch (err) {
      setError(err.message || 'Could not load map issues.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
      zoom: 12,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerMapRef.current = {};

    issues.forEach((issue) => {
      const marker = L.marker([issue.latitude, issue.longitude], {
        icon: makeIssueIcon(issue, false),
      });

      const statusMeta = STATUS_MAP[issue.status] || STATUS_MAP.submitted;
      const catMeta = CATEGORY_MAP[issue.category] || CATEGORY_MAP.other;

      const popupHtml = `
        <div class="map-popup-card">
          ${issue.thumbnail_url ? `<img src="${escapeHtml(issue.thumbnail_url)}" alt="" class="map-popup-img" />` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px">
            <span style="font-size:11px;font-weight:700;color:#64748b">${escapeHtml(issue.reference_code)}</span>
            <span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:99px;background:${statusMeta.bg};color:${statusMeta.color}">${escapeHtml(statusMeta.label)}</span>
          </div>
          <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:4px">${escapeHtml(issue.title)}</div>
          <div style="font-size:12px;color:#475569;margin-bottom:6px">${escapeHtml(catMeta.short)} · ${escapeHtml(issue.area_label)}</div>
          <div style="font-size:11px;color:#64748b;margin-bottom:8px">Priority <strong>${issue.priority_score}/100</strong> · By ${escapeHtml(issue.reporter_display)}</div>
          <button type="button" data-detail-id="${escapeHtml(issue.id)}" style="background:none;border:none;padding:0;cursor:pointer;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:#0f766e">View full tracking &rarr;</button>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('popupopen', (e) => {
        const btn = e.popup.getElement()?.querySelector('[data-detail-id]');
        if (btn) {
          btn.onclick = () => navigate(`/complaints/${encodeURIComponent(issue.id)}`);
        }
      });
      marker.on('click', () => setSelectedId(issue.id));
      marker.addTo(layer);
      markerMapRef.current[issue.id] = { marker, issue };
    });

    if (issues.length > 0 && !hasFittedBoundsRef.current) {
      const bounds = L.latLngBounds(issues.map((i) => [i.latitude, i.longitude]));
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
      hasFittedBoundsRef.current = true;
    }
  }, [issues, navigate]);

  useEffect(() => {
    Object.entries(markerMapRef.current).forEach(([id, entry]) => {
      entry.marker.setIcon(makeIssueIcon(entry.issue, id === selectedId));
    });
  }, [selectedId]);

  const focusIssue = (issue) => {
    setSelectedId(issue.id);
    const map = mapRef.current;
    const entry = markerMapRef.current[issue.id];
    if (map && entry) {
      map.flyTo([issue.latitude, issue.longitude], 15, { duration: 0.45 });
      entry.marker.openPopup();
    }
  };

  return (
    <Layout hideFooter>
      <div className="map-page-wrap">
        <aside className="map-sidebar">
          <div className="map-sidebar-head">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Nearby Issues</h1>
                <span className="text-xs text-muted tabular">
                  {loading ? 'Loading...' : `${issues.length} individual issue${issues.length === 1 ? '' : 's'} shown`}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadIssues}
                aria-label="Refresh issues"
              >
                <RefreshCw size={14} />
              </button>
            </div>

            <div className="filter-search">
              <Search size={15} />
              <input
                type="text"
                className="input"
                placeholder="Search issue, area, or ID..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              />
            </div>

            <div className="flex gap-2">
              <select
                className="select"
                aria-label="Filter by category"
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
                aria-label="Filter by status"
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
            </div>

            <div className="flex items-center justify-between gap-2">
              <select
                className="select"
                aria-label="Filter by severity"
                value={filters.severity}
                onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
                style={{ maxWidth: 150 }}
              >
                <option value="all">All Severities</option>
                {SEVERITY_LEVELS.map((sv) => (
                  <option key={sv.id} value={sv.id}>
                    {sv.label}
                  </option>
                ))}
              </select>

              {isAuthenticated && (
                <label className="flex items-center gap-2 text-xs font-semibold text-secondary" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={filters.mine_only}
                    onChange={(e) => setFilters((f) => ({ ...f, mine_only: e.target.checked }))}
                  />
                  My reports only
                </label>
              )}
            </div>
          </div>

          <div className="map-sidebar-list">
            {error && (
              <div className="alert alert-error text-xs">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}

            {!loading && issues.length === 0 && (
              <div className="empty-state" style={{ padding: '32px 12px' }}>
                <p className="text-sm text-secondary" style={{ margin: 0 }}>
                  No reported issues match these filters.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setFilters({ category: 'all', status: 'all', severity: 'all', search: '', mine_only: false })
                  }
                >
                  Clear filters
                </button>
              </div>
            )}

            {issues.map((issue) => (
              <button
                key={issue.id}
                type="button"
                className={`map-issue-item${selectedId === issue.id ? ' selected' : ''}`}
                onClick={() => focusIssue(issue)}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-muted tabular">{issue.reference_code}</span>
                  <span className="text-xs text-muted">{formatRelativeTime(issue.created_at)}</span>
                </div>
                <div className="text-sm font-bold" style={{ marginBottom: 6 }}>
                  {issue.title}
                </div>
                <div className="flex flex-wrap gap-1 mb-2" style={{ gap: 5 }}>
                  <StatusBadge status={issue.status} />
                  <SeverityBadge severity={issue.severity} />
                  {issue.is_escalated && <EscalatedBadge />}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="flex items-center gap-1">
                    <CategoryBadge category={issue.category} />
                    {issue.has_resolution_proof && (
                      <span className="badge" style={{ background: '#d1fae5', color: '#065f46' }}>
                        <Camera size={11} /> Proof
                      </span>
                    )}
                  </span>
                  <Link
                    to={`/complaints/${issue.id}`}
                    style={{ color: 'var(--primary)', fontWeight: 600 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    Details &rarr;
                  </Link>
                </div>
              </button>
            ))}
          </div>
        </aside>

        <section className="map-canvas-area">
          <div ref={mapElRef} style={{ width: '100%', height: '100%' }} aria-label="Interactive nearby civic issues map" />
          <div className="map-legend">
            <span className="legend-item">
              <span className="badge-dot" style={{ background: '#64748b' }} /> Submitted
            </span>
            <span className="legend-item">
              <span className="badge-dot" style={{ background: '#6366f1' }} /> Assigned
            </span>
            <span className="legend-item">
              <span className="badge-dot" style={{ background: '#d97706' }} /> In Progress
            </span>
            <span className="legend-item">
              <span className="badge-dot" style={{ background: '#059669' }} /> Resolved
            </span>
            <span className="legend-item">
              <span className="badge-dot" style={{ background: '#dc2626' }} /> Escalated
            </span>
          </div>
        </section>
      </div>
    </Layout>
  );
}

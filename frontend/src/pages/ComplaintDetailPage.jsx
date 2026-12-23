import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import L from 'leaflet';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  MessageSquarePlus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { CATEGORY_MAP, COMPLAINT_STATUSES, STATUS_MAP } from '../utils/constants';
import { formatConfidence, formatDateTime } from '../utils/format';
import { Layout } from '../components/Layout';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';
import {
  CategoryBadge,
  EscalatedBadge,
  SeverityBadge,
  SlaBadge,
  StatusBadge,
} from '../components/Badges';

function MiniLocationMap({ lat, lng }) {
  const ref = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: false,
      scrollWheelZoom: false,
      dragging: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OSM',
    }).addTo(map);
    L.marker([lat, lng], {
      icon: L.divIcon({
        className: 'civic-pin-wrapper',
        html: '<div class="civic-pin" style="background:#0f766e"><div class="civic-pin-inner"></div></div>',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
      }),
    }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [lat, lng]);

  return (
    <div
      ref={ref}
      style={{
        height: 170,
        width: '100%',
        borderRadius: 8,
        overflow: 'hidden',
        border: '1px solid var(--border)',
      }}
    />
  );
}

export function ComplaintDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [noteText, setNoteText] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ title: '', description: '', landmark: '', is_anonymous: true });
  const [editSaving, setEditSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadComplaint = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getComplaintById(id);
      setComplaint(data);
      setEditForm({
        title: data.title,
        description: data.description,
        landmark: data.location?.landmark || '',
        is_anonymous: Boolean(data.is_anonymous),
      });
    } catch (err) {
      setError(err.message || 'Complaint not found.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadComplaint();
  }, [loadComplaint]);

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setNoteSaving(true);
    setError('');
    try {
      const updated = await api.addCitizenNote(id, noteText.trim());
      setComplaint(updated);
      setNoteText('');
    } catch (err) {
      setError(err.message || 'Could not post follow-up note.');
    } finally {
      setNoteSaving(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setEditSaving(true);
    setError('');
    try {
      const updated = await api.updateComplaint(id, editForm);
      setComplaint(updated);
      setEditOpen(false);
    } catch (err) {
      setError(err.message || 'Could not update complaint.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleWithdraw = async () => {
    setDeleting(true);
    try {
      await api.deleteComplaint(id);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not withdraw complaint.');
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  if (loading && !complaint) {
    return (
      <Layout>
        <div className="page-loader">
          <div className="spinner" />
          <span className="text-sm">Loading complaint details...</span>
        </div>
      </Layout>
    );
  }

  if (!complaint) {
    return (
      <Layout>
        <div className="container page-section">
          <div className="card empty-state">
            <AlertCircle size={28} color="#dc2626" />
            <h2 style={{ margin: 0 }}>Complaint unavailable</h2>
            <p className="text-sm text-secondary" style={{ margin: 0 }}>
              {error || 'We could not find this complaint record.'}
            </p>
            <Link to="/map" className="btn btn-primary mt-2">
              Back to Nearby Map
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  const currentStep = STATUS_MAP[complaint.status]?.step ?? 0;
  const ai = complaint.ai_analysis;
  const canModify = Boolean(complaint.is_owner && complaint.status === 'submitted');

  return (
    <Layout>
      <div className="container page-section">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <Link to={complaint.is_owner ? '/dashboard' : '/map'} className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} />
            {complaint.is_owner ? 'Back to My Complaints' : 'Back to Nearby Map'}
          </Link>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadComplaint}>
              <RefreshCw size={14} /> Refresh
            </button>
            {canModify && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditOpen(true)}>
                  <Edit3 size={14} /> Edit
                </button>
                <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setDeleteOpen(true)}>
                  <Trash2 size={14} /> Withdraw
                </button>
              </>
            )}
          </div>
        </div>

        {location.state?.justCreated && (
          <div className="alert alert-success mb-4">
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <span>
              <strong>Complaint submitted!</strong> Your tracking ID is{' '}
              <code className="font-bold">{complaint.reference_code}</code>. AI analysis and routing recommendations are ready below.
            </span>
          </div>
        )}

        {error && (
          <div className="alert alert-error mb-4">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {complaint.is_escalated && complaint.status !== 'resolved' && (
          <div className="alert alert-error mb-4">
            <AlertTriangle size={19} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Automatically Escalated (Level {complaint.escalation_level || 1})</strong>
              <div className="text-sm">{complaint.escalation_reason}</div>
            </div>
          </div>
        )}

        {/* Title & Status Stepper */}
        <div className="card card-pad-lg mb-4">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-xs font-bold text-muted tabular">{complaint.reference_code}</span>
            <StatusBadge status={complaint.status} />
            <CategoryBadge category={complaint.category} />
            <SeverityBadge severity={ai?.severity} />
            {complaint.is_escalated && complaint.status !== 'resolved' && (
              <EscalatedBadge level={complaint.escalation_level} />
            )}
          </div>
          <h1 className="page-title" style={{ fontSize: '1.5rem' }}>
            {complaint.title}
          </h1>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-muted">
            <span>Reported {formatDateTime(complaint.created_at)}</span>
            <span className="flex items-center gap-1">
              <Shield size={13} /> {complaint.reporter_display}
            </span>
            <SlaBadge slaDeadline={complaint.sla_deadline} status={complaint.status} />
          </div>

          <div className="stepper mt-6">
            {COMPLAINT_STATUSES.map((s) => {
              const state = s.step < currentStep ? 'done' : s.step === currentStep ? 'current' : '';
              return (
                <div key={s.id} className={`step-item ${state}`}>
                  <div className="step-circle">
                    {s.step < currentStep ? <Check size={15} /> : s.step + 1}
                  </div>
                  <span className="step-label">{s.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="detail-grid">
          <div className="stack">
            {/* Resolution Proof Slider */}
            {complaint.resolution_proof && <BeforeAfterSlider proof={complaint.resolution_proof} />}

            {/* Description & Evidence Photos */}
            <div className="card card-pad">
              <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Citizen Report</h2>
              <p className="text-sm text-secondary" style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {complaint.description}
              </p>

              {complaint.images?.length > 0 && (
                <div
                  className="mt-4"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                    gap: 10,
                  }}
                >
                  {complaint.images.map((img) => (
                    <a
                      key={img.id}
                      href={img.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: '1px solid var(--border)',
                        display: 'block',
                        aspectRatio: '4/3',
                      }}
                    >
                      <img src={img.url} alt={img.filename} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Activity / Audit Timeline */}
            <div className="card card-pad">
              <h2 className="flex items-center gap-2" style={{ margin: '0 0 16px', fontSize: '1.05rem' }}>
                <Clock size={18} color="#0f766e" /> Activity &amp; Audit Timeline
              </h2>
              <div className="timeline">
                {(complaint.timeline || []).map((evt) => {
                  const tone =
                    evt.action === 'ESCALATED' ? 'escalated' : evt.action === 'RESOLVED' ? 'resolved' : '';
                  return (
                    <div key={evt.id} className="timeline-item">
                      <div className={`timeline-dot ${tone}`}>
                        {evt.action === 'ESCALATED' ? (
                          <AlertTriangle size={12} />
                        ) : evt.action === 'RESOLVED' ? (
                          <Check size={12} />
                        ) : (
                          <Clock size={11} />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold">{evt.label}</span>
                          <span className="text-xs text-muted">{formatDateTime(evt.timestamp)}</span>
                        </div>
                        <p className="text-sm text-secondary" style={{ margin: '2px 0 2px' }}>
                          {evt.detail}
                        </p>
                        <span className="text-xs text-muted">Actor: {evt.actor_label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {complaint.is_owner && (
                <form onSubmit={handleAddNote} className="mt-4 pt-4" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <label htmlFor="citizen-note" className="form-label mb-2" style={{ display: 'block' }}>
                    Add a follow-up note
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="citizen-note"
                      type="text"
                      className="input"
                      placeholder="Share an update (e.g., water level increased after rain)..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={noteSaving || !noteText.trim()}>
                      <MessageSquarePlus size={15} />
                      {noteSaving ? 'Posting...' : 'Post'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Right Column */}
          <div className="stack">
            {/* AI Analysis Card */}
            {ai && (
              <div className="card card-pad stack">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2" style={{ margin: 0, fontSize: '1.02rem' }}>
                    <Sparkles size={17} color="#0f766e" /> AI Analysis &amp; Priority
                  </h2>
                  <span className="text-xs font-bold tabular" style={{ color: 'var(--primary)' }}>
                    {ai.priority_score}/100
                  </span>
                </div>

                <div style={{ padding: 12, background: 'var(--primary-soft)', borderRadius: 8, border: '1px solid var(--primary-border)' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--primary)', marginBottom: 4 }}>
                    AI Complaint Summary
                  </div>
                  <p className="text-sm" style={{ margin: 0, color: '#134e4a' }}>
                    {ai.summary}
                  </p>
                </div>

                <div className="form-grid-2 text-sm">
                  <div>
                    <div className="text-xs text-muted">Detected Type</div>
                    <div className="font-semibold">
                      {CATEGORY_MAP[ai.detected_category]?.label || ai.detected_category}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Confidence</div>
                    <div className="font-semibold tabular">{formatConfidence(ai.category_confidence)}</div>
                  </div>
                </div>

                <p className="text-xs text-secondary" style={{ margin: 0 }}>
                  {ai.severity_reason}
                </p>

                {ai.priority_breakdown && (
                  <div className="stack" style={{ gap: 8 }}>
                    <div className="meter-row">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted">Severity Impact</span>
                        <span className="font-semibold tabular">{ai.priority_breakdown.severity_score}/45</span>
                      </div>
                      <div className="meter-track">
                        <div
                          className="meter-fill"
                          style={{ width: `${Math.min(100, (ai.priority_breakdown.severity_score / 45) * 100)}%`, background: '#dc2626' }}
                        />
                      </div>
                    </div>
                    <div className="meter-row">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted">Safety Impact</span>
                        <span className="font-semibold tabular">{ai.priority_breakdown.safety_impact_score}/35</span>
                      </div>
                      <div className="meter-track">
                        <div
                          className="meter-fill"
                          style={{ width: `${Math.min(100, (ai.priority_breakdown.safety_impact_score / 35) * 100)}%`, background: '#d97706' }}
                        />
                      </div>
                    </div>
                    <div className="meter-row">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted">Urgency</span>
                        <span className="font-semibold tabular">{ai.priority_breakdown.urgency_score}/20</span>
                      </div>
                      <div className="meter-track">
                        <div
                          className="meter-fill"
                          style={{ width: `${Math.min(100, (ai.priority_breakdown.urgency_score / 20) * 100)}%`, background: '#0f766e' }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="text-xs text-muted">Model: {ai.model_version}</div>
              </div>
            )}

            {/* Department & SLA */}
            <div className="card card-pad stack">
              <h2 className="flex items-center gap-2" style={{ margin: 0, fontSize: '1.02rem' }}>
                <Building2 size={17} color="#0f766e" /> Assigned Department
              </h2>
              <div className="text-sm font-bold">{complaint.department?.name || 'Pending Assignment'}</div>
              <div className="text-xs text-muted">
                Target SLA Deadline: <strong className="tabular">{formatDateTime(complaint.sla_deadline)}</strong>
              </div>
            </div>

            {/* Location Card */}
            <div className="card card-pad stack">
              <h2 className="flex items-center gap-2" style={{ margin: 0, fontSize: '1.02rem' }}>
                <MapPin size={17} color="#0f766e" /> Location
              </h2>
              <MiniLocationMap lat={complaint.location.latitude} lng={complaint.location.longitude} />
              <div className="text-sm">{complaint.location.address}</div>
              {complaint.is_owner && complaint.location.landmark && (
                <div className="text-xs text-muted">Landmark: {complaint.location.landmark}</div>
              )}
              <div className="text-xs text-muted tabular">
                {complaint.location.latitude.toFixed(5)}, {complaint.location.longitude.toFixed(5)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      {editOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit complaint">
          <div className="modal-card">
            <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem' }}>Edit Complaint</h2>
            <form onSubmit={handleSaveEdit} className="stack">
              <div className="form-group">
                <label className="form-label">Title</label>
                <input
                  type="text"
                  className="input"
                  value={editForm.title}
                  onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea
                  className="textarea"
                  value={editForm.description}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Landmark</label>
                <input
                  type="text"
                  className="input"
                  value={editForm.landmark}
                  onChange={(e) => setEditForm((f) => ({ ...f, landmark: e.target.value }))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editForm.is_anonymous}
                  onChange={(e) => setEditForm((f) => ({ ...f, is_anonymous: e.target.checked }))}
                />
                Display anonymously on public map
              </label>
              <div className="flex justify-between gap-2 mt-2">
                <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={editSaving}>
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Withdraw Confirm Modal */}
      {deleteOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Withdraw complaint">
          <div className="modal-card">
            <h2 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>Withdraw complaint?</h2>
            <p className="text-sm text-secondary" style={{ margin: '0 0 20px' }}>
              This will permanently remove <strong>{complaint.reference_code}</strong> before municipal review begins.
            </p>
            <div className="flex justify-between gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteOpen(false)}>
                Keep Complaint
              </button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleWithdraw}>
                {deleting ? 'Removing...' : 'Withdraw Complaint'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

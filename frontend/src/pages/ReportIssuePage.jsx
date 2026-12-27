import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Send,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, isMockMode } from '../services/api';
import {
  CATEGORY_MAP,
  DEFAULT_CENTER,
  DEPARTMENTS,
  ISSUE_CATEGORIES,
  MAX_IMAGES,
} from '../utils/constants';
import { formatConfidence, formatFileSize, validateImageFile } from '../utils/format';
import { Layout } from '../components/Layout';
import { LocationPicker } from '../components/LocationPicker';
import { SeverityBadge } from '../components/Badges';

export function ReportIssuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [autoDetect, setAutoDetect] = useState(true);
  const [category, setCategory] = useState('pothole');
  const [landmark, setLandmark] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(Boolean(user?.default_anonymous ?? true));
  const [location, setLocation] = useState({
    latitude: DEFAULT_CENTER.lat,
    longitude: DEFAULT_CENTER.lng,
    address: '',
    pinSet: false, // the starting position is only the city centre
  });

  const [selectedFiles, setSelectedFiles] = useState([]); // [{ id, file, previewUrl }]
  const uploadedRef = useRef(new Map()); // selected file id -> uploaded image
  const [dragging, setDragging] = useState(false);

  const [aiPreview, setAiPreview] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const addFiles = (fileList) => {
    setError('');
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const remaining = MAX_IMAGES - selectedFiles.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_IMAGES} images per complaint.`);
      return;
    }

    const validToAdd = [];
    for (const file of incoming.slice(0, remaining)) {
      const err = validateImageFile(file);
      if (err) {
        setError(err);
        continue;
      }
      validToAdd.push({
        id: `${file.name}_${file.size}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (incoming.length > remaining) {
      setError(`Only ${MAX_IMAGES} images are allowed. Extra files were skipped.`);
    }
    setSelectedFiles((prev) => [...prev, ...validToAdd]);
  };

  const removeFile = (id) => {
    setSelectedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  // Uploads only photos that were not sent yet, so preview and submit share one upload.
  const uploadSelected = async () => {
    const uploaded = uploadedRef.current;
    const waiting = selectedFiles.filter((f) => !uploaded.has(f.id));
    if (waiting.length > 0) {
      const res = await api.uploadImages(waiting.map((f) => f.file));
      waiting.forEach((f, i) => uploaded.set(f.id, res.images[i]));
    }
    return selectedFiles.map((f) => uploaded.get(f.id));
  };

  const handleRunAiPreview = async () => {
    setError('');
    if (title.trim().length < 4 && description.trim().length < 10) {
      setError('Enter a short title or description first so AI can analyze the issue.');
      return;
    }
    setAnalyzing(true);
    try {
      const images = await uploadSelected();
      const result = await api.analyzePreview({
        title,
        description,
        category_hint: autoDetect ? null : category,
        image_ids: images.map((img) => img.id),
      });
      setAiPreview(result);
    } catch (err) {
      setError(err.message || 'Could not run AI analysis preview.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (title.trim().length < 5) {
      setError('Please enter a clear title (at least 5 characters).');
      return;
    }
    if (description.trim().length < 15) {
      setError('Please describe the problem in at least 15 characters.');
      return;
    }
    if (!location.address.trim()) {
      setError('Please enter or search a street address / area for this issue.');
      return;
    }

    if (!location.pinSet) {
      setError('Please show where the issue is: click the map, search for the place, or use GPS.');
      return;
    }

    setSubmitting(true);
    try {
      const images = await uploadSelected();
      const imageIds = images.map((img) => img.id);
      const imageMeta = Object.fromEntries(images.map((img) => [img.id, { filename: img.filename }]));

      const created = await api.createComplaint({
        title: title.trim(),
        description: description.trim(),
        category: autoDetect ? null : category,
        auto_detect_category: autoDetect,
        latitude: location.latitude,
        longitude: location.longitude,
        address: location.address.trim(),
        landmark: landmark.trim(),
        is_anonymous: isAnonymous,
        image_ids: imageIds,
        image_meta: imageMeta,
      });

      selectedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      navigate(`/complaints/${created.id}`, { state: { justCreated: true } });
    } catch (err) {
      uploadedRef.current.clear(); // send the photos again on the next try
      setError(err.message || 'Failed to submit complaint. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="container page-section">
        <div className="page-header">
          <div>
            <h1 className="page-title">Report a Civic Issue</h1>
            <p className="page-subtitle">
              Add photos and a precise map pin. CivicFix analyzes severity, priority, and routing automatically.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="report-layout" noValidate>
          <div className="stack">
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Step 1: Details */}
            <div className="card card-pad stack">
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>1. Issue Details</h2>

              <div className="form-group">
                <label htmlFor="issue-title" className="form-label">
                  Short title *
                </label>
                <input
                  id="issue-title"
                  type="text"
                  className="input"
                  placeholder="e.g., Deep pothole near Metro bus stop"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <div className="form-label-row">
                  <label htmlFor="issue-desc" className="form-label">
                    Description *
                  </label>
                  <span className="text-xs text-muted tabular">{description.length}/1000</span>
                </div>
                <textarea
                  id="issue-desc"
                  className="textarea"
                  placeholder="Describe the size, hazard, how long it has been there, and any impact on commuters or pedestrians..."
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </div>

              <div className="toggle-row">
                <div>
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <Sparkles size={15} color="#0f766e" /> Auto-detect issue category with AI
                  </div>
                  <div className="text-xs text-muted">
                    Turn off if you prefer to choose the issue category manually.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoDetect}
                  className="toggle-btn"
                  onClick={() => setAutoDetect((v) => !v)}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              {!autoDetect && (
                <div className="category-grid">
                  {ISSUE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`category-tile${category === cat.id ? ' selected' : ''}`}
                      onClick={() => setCategory(cat.id)}
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: cat.color,
                        }}
                      />
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Step 2: Photos */}
            <div className="card card-pad stack">
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem' }}>2. Evidence Photos</h2>
                <p className="text-xs text-muted" style={{ margin: '2px 0 0' }}>
                  JPEG, PNG, or WebP · Max 5 MB per photo · Up to {MAX_IMAGES} images
                </p>
              </div>

              <div
                className={`dropzone${dragging ? ' dragging' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  addFiles(e.dataTransfer.files);
                }}
              >
                <ImagePlus size={28} color="#0f766e" style={{ margin: '0 auto 8px' }} />
                <div className="text-sm font-semibold">Click to upload or drag &amp; drop photos</div>
                <div className="text-xs text-muted mt-1">
                  Clear daytime photos help authorities resolve issues faster.
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {selectedFiles.length > 0 && (
                <div className="upload-previews">
                  {selectedFiles.map((item) => (
                    <div key={item.id} className="upload-preview">
                      <img src={item.previewUrl} alt={item.file.name} />
                      <button
                        type="button"
                        className="upload-remove-btn"
                        onClick={() => removeFile(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: 0,
                          padding: '3px 6px',
                          background: 'rgba(15,23,42,0.65)',
                          color: '#fff',
                          fontSize: '0.68rem',
                        }}
                      >
                        {formatFileSize(item.file.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Location */}
            <div className="card card-pad stack">
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>3. Exact Location</h2>
              <LocationPicker
                latitude={location.latitude}
                longitude={location.longitude}
                address={location.address}
                onChange={(patch) => setLocation((prev) => ({ ...prev, ...patch }))}
              />
              <div className="form-group">
                <label htmlFor="issue-landmark" className="form-label">
                  Nearby landmark <span className="text-muted font-semibold">(optional)</span>
                </label>
                <input
                  id="issue-landmark"
                  type="text"
                  className="input"
                  placeholder="e.g., Opposite City Pharmacy / Bus Stop #14"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Right sidebar: AI Preview + Privacy + Submit */}
          <div className="stack" style={{ position: 'sticky', top: 84 }}>
            <div className="card card-pad stack">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2" style={{ margin: 0, fontSize: '0.98rem' }}>
                  <Sparkles size={17} color="#0f766e" /> AI Analysis Preview
                </h3>
                {isMockMode && (
                  <span className="badge badge-category" title="Swaps to Member 2 FastAPI /ai/analyze in live mode">
                    Dev Adapter
                  </span>
                )}
              </div>

              <p className="text-xs text-secondary" style={{ margin: 0 }}>
                Preview how CivicFix will classify severity, priority score, and responsible department before submitting.
              </p>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRunAiPreview}
                disabled={analyzing}
              >
                <Sparkles size={15} />
                {analyzing ? 'Analyzing...' : 'Preview AI Triage'}
              </button>

              {aiPreview && (
                <div
                  className="stack"
                  style={{
                    gap: 10,
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold">
                      {CATEGORY_MAP[aiPreview.detected_category]?.label || aiPreview.detected_category}
                    </span>
                    <span className="text-xs font-semibold tabular" style={{ color: 'var(--primary)' }}>
                      Confidence: {formatConfidence(aiPreview.category_confidence)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SeverityBadge severity={aiPreview.severity} />
                    <span className="text-sm font-bold tabular">
                      Priority {aiPreview.priority_score}/100
                    </span>
                  </div>

                  <div className="text-xs text-secondary">{aiPreview.summary}</div>

                  <div className="text-xs">
                    <span className="text-muted">Routed to: </span>
                    <strong>{DEPARTMENTS[aiPreview.recommended_department_id]?.name || 'Municipal General Works'}</strong>
                  </div>
                </div>
              )}
            </div>

            <div className="card card-pad stack">
              <div className="toggle-row" style={{ padding: 10 }}>
                <div>
                  <div className="text-sm font-semibold flex items-center gap-1">
                    <Shield size={14} color="#0f766e" /> Post anonymously
                  </div>
                  <div className="text-xs text-muted">
                    Hides your name on the public map.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAnonymous}
                  className="toggle-btn"
                  onClick={() => setIsAnonymous((v) => !v)}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                <Send size={17} />
                {submitting ? 'Submitting Complaint...' : 'Submit Complaint'}
              </button>

              <div className="flex items-center gap-2 text-xs text-muted">
                <CheckCircle2 size={14} color="#059669" />
                <span>You&rsquo;ll receive a tracking ID immediately after submission.</span>
              </div>
            </div>
          </div>
        </form>
      </div>
    </Layout>
  );
}

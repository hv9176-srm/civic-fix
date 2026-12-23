import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Layout } from '../components/Layout';
import { SeverityBadge, StatusBadge } from '../components/Badges';

const FEATURES = [
  {
    icon: Sparkles,
    title: 'AI Issue & Severity Analysis',
    desc: 'Automatically classifies uploaded reports, estimates severity, summarizes descriptions, and computes a transparent priority score.',
  },
  {
    icon: MapPin,
    title: 'Interactive Nearby Map',
    desc: 'Explore reported potholes, garbage overflow, drainage issues, and streetlights across your city on an OpenStreetMap view.',
  },
  {
    icon: Clock,
    title: 'Live Tracking & Escalations',
    desc: 'Follow every status change from submission to resolution with SLA deadlines and automatic escalation warnings.',
  },
  {
    icon: Camera,
    title: 'Before & After Proof',
    desc: 'Authorities upload verifiable resolution photographs so citizens can visually confirm work was actually completed.',
  },
  {
    icon: Lock,
    title: 'Privacy by Default',
    desc: 'Report anonymously on public maps. Your personal email and phone number are never exposed to other citizens.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-Based Audit Trail',
    desc: 'Every assignment, status transition, and citizen follow-up note is recorded with clear timestamps and accountability.',
  },
];

const STEPS = [
  { num: '1', title: 'Snap & Locate', desc: 'Upload up to 4 photos and drop a GPS-verified pin on the map.' },
  { num: '2', title: 'AI Triage', desc: 'CivicFix detects category, severity, priority score, and department.' },
  { num: '3', title: 'Track Live', desc: 'Monitor SLA deadlines, escalation alerts, and timeline updates.' },
  { num: '4', title: 'Verify Proof', desc: 'Inspect side-by-side before & after photographs when resolved.' },
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <Layout>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="hero-kicker">
              <Sparkles size={14} /> AI-Powered Civic Issue Platform
            </span>
            <h1 className="hero-title">
              Report public issues. <span>Track real resolution.</span>
            </h1>
            <p className="hero-desc">
              CivicFix connects citizens with municipal departments using smart triage, live complaint tracking, SLA escalation alerts, and verifiable before-and-after proof.
            </p>
            <div className="hero-cta">
              <Link to={isAuthenticated ? '/report' : '/register'} className="btn btn-primary btn-lg">
                {isAuthenticated ? 'Report an Issue' : 'Get Started Free'}
                <ArrowRight size={18} />
              </Link>
              <Link to="/map" className="btn btn-secondary btn-lg">
                <MapPin size={18} />
                Explore Nearby Map
              </Link>
            </div>
            <div className="flex flex-wrap gap-4 mt-6 text-sm text-secondary">
              <span className="flex items-center gap-1">
                <CheckCircle2 size={16} color="#059669" /> Anonymous map reporting
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 size={16} color="#059669" /> OpenStreetMap powered
              </span>
              <span className="flex items-center gap-1">
                <CheckCircle2 size={16} color="#059669" /> JWT secured API ready
              </span>
            </div>
          </div>

          <div className="hero-preview-card">
            <img
              src="/demo/pothole_after.jpg"
              alt="Freshly patched city road resolved through CivicFix"
              className="hero-preview-img"
            />
            <div className="hero-preview-body">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-muted tabular">CFX-2026-1001</span>
                <div className="flex gap-2">
                  <SeverityBadge severity="high" />
                  <StatusBadge status="resolved" />
                </div>
              </div>
              <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>
                Deep pothole near Trinity Metro bus stop
              </h3>
              <p className="text-sm text-secondary" style={{ margin: 0 }}>
                Priority Score <strong className="tabular">84/100</strong> · Resolved with before/after photo proof by Roads &amp; Infrastructure Dept.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="page-section" style={{ paddingTop: 52 }}>
        <div className="container">
          <div style={{ maxWidth: 620, marginBottom: 28 }}>
            <h2 className="page-title">Built for transparency &amp; accountability</h2>
            <p className="page-subtitle">
              Everything citizens need to report infrastructure problems accurately and verify every step until closure.
            </p>
          </div>
          <div className="features-grid">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="card feature-card">
                <div className="feature-icon">
                  <Icon size={20} />
                </div>
                <h3 style={{ margin: '0 0 8px', fontSize: '1.02rem' }}>{title}</h3>
                <p className="text-sm text-secondary" style={{ margin: 0 }}>
                  {desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="page-section" style={{ paddingTop: 12 }}>
        <div className="container">
          <div className="card card-pad-lg">
            <div style={{ marginBottom: 24 }}>
              <h2 className="page-title" style={{ fontSize: '1.4rem' }}>
                How CivicFix works
              </h2>
            </div>
            <div className="steps-grid">
              {STEPS.map((s) => (
                <div key={s.num}>
                  <div className="step-num">{s.num}</div>
                  <h3 style={{ margin: '0 0 6px', fontSize: '0.98rem' }}>{s.title}</h3>
                  <p className="text-sm text-secondary" style={{ margin: 0 }}>
                    {s.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}

import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { CATEGORY_MAP, SEVERITY_MAP, STATUS_MAP } from '../utils/constants';
import { getSlaStatus } from '../utils/format';

export function StatusBadge({ status }) {
  const meta = STATUS_MAP[status] || STATUS_MAP.submitted;
  return (
    <span className="badge" style={{ background: meta.bg, color: meta.color }}>
      <span className="badge-dot" />
      {meta.label}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  const meta = SEVERITY_MAP[severity] || SEVERITY_MAP.medium;
  return (
    <span
      className="badge"
      style={{ background: meta.bg, color: meta.color, border: `1px solid ${meta.color}33` }}
    >
      {meta.label} Severity
    </span>
  );
}

export function CategoryBadge({ category }) {
  const meta = CATEGORY_MAP[category] || CATEGORY_MAP.other;
  return <span className="badge badge-category">{meta.short}</span>;
}

export function EscalatedBadge({ level = 1 }) {
  return (
    <span className="badge badge-escalated">
      <AlertTriangle size={12} />
      Escalated{level > 1 ? ` L${level}` : ''}
    </span>
  );
}

export function SlaBadge({ slaDeadline, status }) {
  const sla = getSlaStatus(slaDeadline, status);
  if (!sla) return null;

  if (sla.tone === 'success') {
    return (
      <span className="badge" style={{ background: '#d1fae5', color: '#065f46' }}>
        <CheckCircle2 size={12} />
        Closed
      </span>
    );
  }
  const styles =
    sla.tone === 'danger'
      ? { background: '#fef2f2', color: '#b91c1c' }
      : sla.tone === 'warning'
        ? { background: '#fef3c7', color: '#92400e' }
        : { background: '#f1f5f9', color: '#475569' };

  return (
    <span className="badge tabular" style={styles}>
      <Clock size={12} />
      SLA: {sla.label}
    </span>
  );
}

export function PriorityPill({ score }) {
  const num = Number(score || 0);
  const color = num >= 85 ? '#dc2626' : num >= 70 ? '#ea580c' : num >= 50 ? '#d97706' : '#059669';
  return (
    <div className="priority-pill">
      <span className="priority-pill-score tabular" style={{ color }}>
        {num}
      </span>
      <span className="priority-pill-label">Priority</span>
    </div>
  );
}

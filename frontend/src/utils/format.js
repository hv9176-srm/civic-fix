import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE_BYTES } from './constants';

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function validatePhone(phone) {
  if (!phone) return true; // optional
  return /^\+?[0-9\s-]{10,15}$/.test(String(phone).trim());
}

export function getPasswordStrength(password) {
  const value = String(password || '');
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value)) score += 1;
  if (/[0-9]/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  const labels = ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'];
  const colors = ['#dc2626', '#ea580c', '#d97706', '#059669', '#047857'];
  return {
    score,
    label: labels[score],
    color: colors[score],
    isValid: value.length >= 8 && score >= 2,
  };
}

export function validateImageFile(file) {
  if (!file) return 'Invalid file selected.';
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return `"${file.name}" must be a JPEG, PNG, or WebP image.`;
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" exceeds the 5 MB upload limit.`;
  }
  return null;
}

export function formatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso) {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  if (absSec < 60) return diffMs >= 0 ? 'just now' : 'in a moment';
  const mins = Math.floor(absSec / 60);
  if (mins < 60) return diffMs >= 0 ? `${mins}m ago` : `in ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return diffMs >= 0 ? `${hours}h ago` : `in ${hours}h`;
  const days = Math.floor(hours / 24);
  return diffMs >= 0 ? `${days}d ago` : `in ${days}d`;
}

export function getSlaStatus(slaDeadline, status) {
  if (!slaDeadline) return null;
  if (status === 'resolved' || status === 'rejected') {
    return { label: 'Resolved', tone: 'success', isOverdue: false };
  }
  const remainingMs = new Date(slaDeadline).getTime() - Date.now();
  const hours = Math.round(Math.abs(remainingMs) / (1000 * 60 * 60));
  if (remainingMs < 0) {
    const text = hours >= 24 ? `${Math.floor(hours / 24)}d overdue` : `${hours}h overdue`;
    return { label: text, tone: 'danger', isOverdue: true };
  }
  const text = hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h left` : `${hours}h left`;
  return { label: text, tone: hours <= 12 ? 'warning' : 'neutral', isOverdue: false };
}

export function formatConfidence(value) {
  return value == null ? 'Not available' : `${Math.round(value * 100)}%`;
}

export function getAreaLabel(address) {
  if (!address) return 'Bengaluru';
  const parts = String(address).split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) return parts.slice(0, 2).join(', ');
  return parts[0];
}

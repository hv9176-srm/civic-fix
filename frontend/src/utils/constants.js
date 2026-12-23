export const API_MODE = (import.meta.env.VITE_API_MODE || 'mock').toLowerCase();
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '');

export const DEFAULT_CENTER = {
  lat: Number(import.meta.env.VITE_DEFAULT_LAT) || 12.9716,
  lng: Number(import.meta.env.VITE_DEFAULT_LNG) || 77.5946,
};

export const MAX_IMAGES = 4;
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const ISSUE_CATEGORIES = [
  { id: 'pothole', label: 'Pothole', short: 'Pothole', departmentId: 'roads', color: '#dc2626' },
  { id: 'garbage', label: 'Garbage Accumulation', short: 'Garbage', departmentId: 'sanitation', color: '#d97706' },
  { id: 'damaged_road', label: 'Damaged Road', short: 'Damaged Road', departmentId: 'roads', color: '#ea580c' },
  { id: 'streetlight', label: 'Broken Streetlight', short: 'Streetlight', departmentId: 'electrical', color: '#ca8a04' },
  { id: 'drainage', label: 'Drainage Problem', short: 'Drainage', departmentId: 'drainage', color: '#0284c7' },
  { id: 'other', label: 'Other Infrastructure', short: 'Other', departmentId: 'general', color: '#475569' },
];

export const CATEGORY_MAP = Object.fromEntries(ISSUE_CATEGORIES.map((c) => [c.id, c]));

export const DEPARTMENTS = {
  roads: { id: 'roads', name: 'Roads & Infrastructure Dept.' },
  sanitation: { id: 'sanitation', name: 'Solid Waste & Sanitation Dept.' },
  electrical: { id: 'electrical', name: 'Street Lighting & Electrical Dept.' },
  drainage: { id: 'drainage', name: 'Stormwater & Drainage Dept.' },
  general: { id: 'general', name: 'Municipal General Works' },
};

export const COMPLAINT_STATUSES = [
  { id: 'submitted', label: 'Submitted', step: 0, color: '#64748b', bg: '#f1f5f9' },
  { id: 'under_review', label: 'Under Review', step: 1, color: '#0284c7', bg: '#e0f2fe' },
  { id: 'assigned', label: 'Assigned', step: 2, color: '#6366f1', bg: '#e0e7ff' },
  { id: 'in_progress', label: 'In Progress', step: 3, color: '#d97706', bg: '#fef3c7' },
  { id: 'resolved', label: 'Resolved', step: 4, color: '#059669', bg: '#d1fae5' },
];

// Not part of the normal progress steps, so it stays out of COMPLAINT_STATUSES.
const REJECTED = { id: 'rejected', label: 'Rejected', step: -1, color: '#b91c1c', bg: '#fef2f2' };

export const STATUS_MAP = Object.fromEntries([...COMPLAINT_STATUSES, REJECTED].map((s) => [s.id, s]));

export const SEVERITY_LEVELS = [
  { id: 'low', label: 'Low', color: '#059669', bg: '#ecfdf5', slaHours: 168 },
  { id: 'medium', label: 'Medium', color: '#d97706', bg: '#fffbeb', slaHours: 96 },
  { id: 'high', label: 'High', color: '#ea580c', bg: '#fff7ed', slaHours: 48 },
  { id: 'critical', label: 'Critical', color: '#dc2626', bg: '#fef2f2', slaHours: 24 },
];

export const SEVERITY_MAP = Object.fromEntries(SEVERITY_LEVELS.map((s) => [s.id, s]));

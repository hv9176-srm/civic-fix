import { API_MODE } from '../utils/constants';
import { apiFetch, clearStoredToken, setStoredToken } from './http';
import { mockApi } from './mockApi';

function toQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      sp.set(k, String(v));
    }
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

const liveApi = {
  async register(payload) {
    const res = await apiFetch('/auth/register', { method: 'POST', body: payload, auth: false });
    setStoredToken(res.access_token, res.expires_in);
    return res;
  },
  async login(payload) {
    const res = await apiFetch('/auth/login', { method: 'POST', body: payload, auth: false });
    setStoredToken(res.access_token, res.expires_in);
    return res;
  },
  forgotPassword(email) {
    return apiFetch('/auth/forgot-password', { method: 'POST', body: { email }, auth: false });
  },
  async resetPassword(token, newPassword) {
    await apiFetch('/auth/reset-password', {
      method: 'POST',
      body: { token, new_password: newPassword },
      auth: false,
    });
    clearStoredToken();
  },
  async logout() {
    clearStoredToken();
  },
  getMe() {
    return apiFetch('/auth/me');
  },
  updatePreferences(patch) {
    return apiFetch('/auth/me/preferences', { method: 'PATCH', body: patch });
  },
  uploadImages(files) {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return apiFetch('/uploads/images', { method: 'POST', body: fd, isFormData: true });
  },
  analyzePreview(payload) {
    return apiFetch('/ai/analyze', { method: 'POST', body: payload });
  },
  createComplaint(payload) {
    return apiFetch('/complaints', { method: 'POST', body: payload });
  },
  getMyComplaints(filters) {
    return apiFetch(`/complaints/mine${toQueryString(filters)}`);
  },
  getComplaintById(id) {
    return apiFetch(`/complaints/${encodeURIComponent(id)}`);
  },
  updateComplaint(id, patch) {
    return apiFetch(`/complaints/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
  },
  deleteComplaint(id) {
    return apiFetch(`/complaints/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  addCitizenNote(id, message) {
    return apiFetch(`/complaints/${encodeURIComponent(id)}/notes`, { method: 'POST', body: { message } });
  },
  getMapIssues(filters) {
    return apiFetch(`/issues/map${toQueryString(filters)}`, { auth: Boolean(filters?.mine_only) });
  },
};

export const isMockMode = API_MODE !== 'api';
export const api = isMockMode ? mockApi : liveApi;

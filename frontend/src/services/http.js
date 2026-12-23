import { API_BASE_URL } from '../utils/constants';

const TOKEN_KEY = 'civicfix_access_token';
const EXPIRES_KEY = 'civicfix_token_expires_at';

export function getStoredToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  const expiresAt = Number(localStorage.getItem(EXPIRES_KEY) || 0);
  if (!token) return null;
  if (expiresAt && Date.now() > expiresAt) {
    clearStoredToken();
    return null;
  }
  return token;
}

export function getTokenExpiry() {
  const expiresAt = Number(localStorage.getItem(EXPIRES_KEY) || 0);
  return expiresAt || null;
}

export function setStoredToken(token, expiresInSeconds = 3600) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXPIRES_KEY, String(Date.now() + expiresInSeconds * 1000));
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRES_KEY);
}

export class ApiError extends Error {
  constructor(message, status = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch(path, { method = 'GET', body, headers = {}, isFormData = false, auth = true } = {}) {
  const reqHeaders = { ...headers };
  if (!isFormData && body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: reqHeaders,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the CivicFix backend server. Check that FastAPI is running or switch VITE_API_MODE=mock.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (response.status === 204) return null;

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && (typeof data.detail === 'string' ? data.detail : data.detail?.[0]?.msg)) ||
      `Request failed (${response.status})`;
    throw new ApiError(message, response.status, data?.code || 'HTTP_ERROR');
  }

  return data;
}

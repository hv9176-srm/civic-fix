const KEY = "civicfix-admin-token";

export const token = {
  get: () => sessionStorage.getItem(KEY),
  set: (value) => sessionStorage.setItem(KEY, value),
  clear: () => sessionStorage.removeItem(KEY),
};

function message(detail) {
  if (Array.isArray(detail)) {
    return detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join(". ");
  }
  return detail || "Something went wrong. Please try again.";
}

async function send(path, { method = "GET", json, form } = {}) {
  const headers = {};
  if (token.get()) headers.Authorization = `Bearer ${token.get()}`;
  if (json) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: json ? JSON.stringify(json) : form,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the backend running?");
  }
  if (response.status === 401 && token.get()) {
    token.clear();
    window.dispatchEvent(new Event("signed-out"));
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(message(body.detail));
  }
  return response;
}

export async function api(path, options) {
  const response = await send(path, options);
  return response.status === 204 ? null : response.json();
}

/** Saves a file from the server. The login token cannot be sent with a plain link. */
export async function download(path, filename) {
  const url = URL.createObjectURL(await (await send(path)).blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}

export function query(params) {
  const entries = Object.entries(params).filter(([, v]) => v !== "" && v != null && v !== false);
  return `?${new URLSearchParams(entries)}`;
}

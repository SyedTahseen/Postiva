const REQUEST_TIMEOUT_MS = 30000;
// Calls where a 401 is an expected answer (bad credentials, "am I signed in?") rather than an expired session.
const AUTH_PROBES = ["/api/login", "/api/register", "/api/me", "/api/admin/"];

const STATUS_MESSAGES = {
  413: "That file is too large (4 GB maximum).",
  429: "Too many attempts. Please wait a few minutes and try again.",
  502: "The server is temporarily unavailable. Please try again.",
  503: "The server is temporarily unavailable. Please try again.",
  504: "The server took too long to respond. Please try again.",
};

function httpError(status, data) {
  const e = new Error(data?.error || STATUS_MESSAGES[status] || "Something went wrong. Please try again.");
  e.status = status;
  return e;
}

async function req(url, { timeout = REQUEST_TIMEOUT_MS, ...opts } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let r;
  try {
    r = await fetch(url, { credentials: "same-origin", signal: ctl.signal, ...opts });
  } catch (err) {
    const e = new Error(
      err?.name === "AbortError"
        ? "The server took too long to respond. Please try again."
        : "Can't reach Postiva. Check your internet connection and try again."
    );
    e.status = 0;
    throw e;
  } finally {
    clearTimeout(timer);
  }
  let d = null;
  try {
    d = await r.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!r.ok) {
    if (r.status === 401 && !AUTH_PROBES.some((p) => url.startsWith(p))) {
      window.dispatchEvent(new Event("postiva:session-expired"));
    }
    throw httpError(r.status, d);
  }
  return d;
}

const send = (method, body) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  publicInfo: () => req("/api/public/info"),
  me: () => req("/api/me"),
  // Talks to YouTube/Meta/TikTok/Drive in turn, so it is allowed to take longer than other calls.
  refreshAccounts: () => req("/api/accounts/refresh", { method: "POST", timeout: 120000 }),
  removeYoutubeChannel: (channel_id) => req(`/api/accounts/youtube/${encodeURIComponent(channel_id)}`, { method: "DELETE" }),
  login: (b) => req("/api/login", send("POST", b)),
  register: (b) => req("/api/register", send("POST", b)),
  logout: () => req("/api/logout", { method: "POST" }),
  posts: () => req("/api/posts"),
  updatePost: (id, b) => req(`/api/posts/${id}`, send("PATCH", b)),
  del: (id) => req(`/api/posts/${id}`, { method: "DELETE" }),
  retry: (id) => req(`/api/posts/${id}/retry`, { method: "POST" }),
  disconnect: (p) => req(`/api/disconnect/${p}`, { method: "POST" }),
  driveFiles: (q = "", pageToken = "") => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (pageToken) p.set("page_token", pageToken);
    const qs = p.toString();
    return req(`/api/drive/files${qs ? `?${qs}` : ""}`);
  },
  adminMe: () => req("/api/admin/me"),
  adminLogin: (b) => req("/api/admin/login", send("POST", b)),
  adminLogout: () => req("/api/admin/logout", { method: "POST" }),
  adminOverview: () => req("/api/admin/overview"),
  adminCreateUser: (b) => req("/api/admin/users", send("POST", b)),
  adminUpdateUser: (id, b) => req(`/api/admin/users/${id}`, send("PATCH", b)),
  adminDeleteUser: (id) => req(`/api/admin/users/${id}`, { method: "DELETE" }),
  adminDisconnectUser: (id, platform) => req(`/api/admin/users/${id}/disconnect/${platform}`, { method: "POST" }),
  adminDeletePost: (id) => req(`/api/admin/posts/${id}`, { method: "DELETE" }),
  adminRetryPost: (id) => req(`/api/admin/posts/${id}/retry`, { method: "POST" }),
};

function sendForm(method, url, form, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    x.withCredentials = true;
    x.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    x.onload = () => {
      let d = {};
      try {
        d = JSON.parse(x.responseText);
      } catch {
        /* ignore */
      }
      if (x.status >= 200 && x.status < 300) return resolve(d);
      if (x.status === 401) window.dispatchEvent(new Event("postiva:session-expired"));
      reject(httpError(x.status, d));
    };
    x.onerror = () => {
      const e = new Error("Network error. Check your connection and try again. Your upload did not finish.");
      e.status = 0;
      reject(e);
    };
    x.onabort = () => reject(new Error("Upload cancelled."));
    x.send(form);
  });
}

// XMLHttpRequest (not fetch) so we can show upload progress
export function createPost(form, onProgress) {
  return sendForm("POST", "/api/posts", form, onProgress);
}

export function updatePostForm(id, form, onProgress) {
  return sendForm("PATCH", `/api/posts/${id}`, form, onProgress);
}

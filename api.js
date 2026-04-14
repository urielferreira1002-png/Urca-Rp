/* ============================================================
   api.js — Helper para chamadas à API com autenticação JWT
   ============================================================ */

const API_BASE = '/api';

const Api = {
  getToken() {
    return localStorage.getItem('urca_token');
  },

  getUser() {
    try {
      const u = localStorage.getItem('urca_user');
      return u ? JSON.parse(u) : null;
    } catch { return null; }
  },

  setSession(token, user) {
    localStorage.setItem('urca_token', token);
    localStorage.setItem('urca_user', JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem('urca_token');
    localStorage.removeItem('urca_user');
  },

  isLoggedIn() {
    return !!this.getToken();
  },

  requireAuth() {
    if (!this.isLoggedIn()) {
      window.location.href = '/login.html';
      return false;
    }
    return true;
  },

  requireGuest() {
    if (this.isLoggedIn()) {
      window.location.href = '/dashboard.html';
      return false;
    }
    return true;
  },

  requireRole(...roles) {
    const user = this.getUser();
    if (!user) { window.location.href = '/login.html'; return false; }
    const hierarchy = { player:0, vip:1, helper:2, moderator:3, admin:4, owner:5 };
    const userLevel = hierarchy[user.role] ?? 0;
    const minRequired = Math.min(...roles.map(r => hierarchy[r] ?? 99));
    if (userLevel < minRequired) {
      window.location.href = '/dashboard.html';
      return false;
    }
    return true;
  },

  isStaff() {
    const user = this.getUser();
    if (!user) return false;
    return ['helper','moderator','admin','owner'].includes(user.role);
  },

  isAdmin() {
    const user = this.getUser();
    if (!user) return false;
    return ['admin','owner'].includes(user.role);
  },

  async request(method, path, body = null, options = {}) {
    const token = this.getToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const config = {
      method,
      headers,
      ...options
    };

    if (body && method !== 'GET') {
      config.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_BASE}${path}`, config);

    if (response.status === 401) {
      this.clearSession();
      if (!window.location.pathname.includes('login')) {
        window.location.href = '/login.html';
      }
      const data = await response.json().catch(() => ({ error: 'Sessão expirada.' }));
      throw new ApiError(data.error || 'Não autenticado.', 401);
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const msg = data?.error || data?.errors?.[0]?.msg || 'Erro desconhecido.';
      throw new ApiError(msg, response.status, data?.errors);
    }

    return data;
  },

  get(path)         { return this.request('GET', path); },
  post(path, body)  { return this.request('POST', path, body); },
  put(path, body)   { return this.request('PUT', path, body); },
  del(path)         { return this.request('DELETE', path); },
};

class ApiError extends Error {
  constructor(message, status, errors = null) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

window.Api = Api;
window.ApiError = ApiError;

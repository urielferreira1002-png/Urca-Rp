/* ============================================================
   notifications.js — Toast e notificações do sistema
   ============================================================ */

const Toast = {
  container: null,

  init() {
    if (this.container) return;
    this.container = document.createElement('div');
    this.container.className = 'toast-container';
    document.body.appendChild(this.container);
  },

  show(message, type = 'info', duration = 4000) {
    this.init();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = { success:'✅', error:'❌', warning:'⚠️', info:'ℹ️' };
    toast.innerHTML = `
      <span>${icons[type] || '🔔'}</span>
      <span style="flex:1">${message}</span>
      <button class="toast-close" onclick="this.parentElement.remove()">×</button>
    `;

    this.container.appendChild(toast);

    if (duration > 0) {
      setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(80px)';
        toast.style.transition = 'all .3s ease';
        setTimeout(() => toast.remove(), 300);
      }, duration);
    }

    return toast;
  },

  success(msg, dur)  { return this.show(msg, 'success', dur); },
  error(msg, dur)    { return this.show(msg, 'error',   dur); },
  warning(msg, dur)  { return this.show(msg, 'warning', dur); },
  info(msg, dur)     { return this.show(msg, 'info',    dur); },
};

/* ── Helpers de UI ─────────────────────────────────────────── */
function showLoading(btn, text = 'Aguarde...') {
  if (!btn) return;
  btn.dataset.originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner spinner-sm"></span> ${text}`;
}

function hideLoading(btn) {
  if (!btn) return;
  btn.disabled = false;
  btn.innerHTML = btn.dataset.originalText || btn.innerHTML;
}

function showFieldError(fieldId, message) {
  const field = document.getElementById(fieldId);
  if (!field) return;
  field.style.borderColor = 'var(--error)';
  let err = field.nextElementSibling;
  if (!err || !err.classList.contains('form-error')) {
    err = document.createElement('div');
    err.className = 'form-error';
    field.after(err);
  }
  err.textContent = message;
}

function clearFieldErrors() {
  document.querySelectorAll('.form-error').forEach(e => e.remove());
  document.querySelectorAll('.form-control').forEach(f => {
    f.style.borderColor = '';
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function formatDateShort(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric'
  });
}

function timeAgo(dateStr) {
  const now = Date.now();
  const diff = now - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return 'agora';
  if (mins < 60)  return `${mins}m atrás`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return `${hrs}h atrás`;
  const days = Math.floor(hrs / 24);
  return `${days}d atrás`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function getRoleBadge(role) {
  const labels = {
    owner: '👑 Owner', admin: '🛡️ Admin', moderator: '⚔️ Moderador',
    helper: '🔵 Helper', vip: '⭐ VIP', player: '🎮 Player'
  };
  return `<span class="role-badge role-${role}">${labels[role] || role}</span>`;
}

function getStatusBadge(status) {
  const labels = {
    pending:       '🕐 Pendente',
    approved:      '✅ Aprovado',
    rejected:      '❌ Recusado',
    revision:      '🔄 Revisão',
    open:          '🟢 Aberto',
    in_progress:   '🔵 Em Andamento',
    waiting_user:  '🟡 Aguardando',
    closed:        '⚫ Fechado',
    investigating: '🔍 Investigando',
    resolved:      '✅ Resolvido',
    dismissed:     '❌ Encerrado',
    active:        '✅ Ativo',
    banned:        '🚫 Banido',
  };
  const cls = status?.replace('_','-') || '';
  return `<span class="badge badge-${cls}">${labels[status] || status}</span>`;
}

window.Toast = Toast;
window.showLoading = showLoading;
window.hideLoading = hideLoading;
window.showFieldError = showFieldError;
window.clearFieldErrors = clearFieldErrors;
window.formatDate = formatDate;
window.formatDateShort = formatDateShort;
window.timeAgo = timeAgo;
window.escapeHtml = escapeHtml;
window.getRoleBadge = getRoleBadge;
window.getStatusBadge = getStatusBadge;

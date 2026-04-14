/* ============================================================
   main.js — Sidebar, navbar, notificações e páginas gerais
   ============================================================ */

document.addEventListener('DOMContentLoaded', async () => {
  initSidebar();
  initHamburger();

  if (Api.isLoggedIn()) {
    await loadUserInSidebar();
    await loadUnreadNotifications();
  }

  highlightActiveNav();
});

/* ── Sidebar e hamburger ──────────────────────────────────── */
function initSidebar() {
  // Fechar sidebar ao clicar no overlay
  const overlay = document.getElementById('sidebarOverlay');
  if (overlay) {
    overlay.addEventListener('click', closeSidebar);
  }
}

function initHamburger() {
  const btn = document.getElementById('hamburgerBtn');
  if (btn) btn.addEventListener('click', toggleSidebar);
}

function toggleSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (!sidebar) return;
  sidebar.classList.toggle('open');
  if (overlay) overlay.classList.toggle('active');
}

function closeSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.remove('open');
  if (overlay) overlay.classList.remove('active');
}

function highlightActiveNav() {
  const path = window.location.pathname;
  document.querySelectorAll('.nav-item').forEach(item => {
    const href = item.getAttribute('href') || '';
    if (href && path === href) {
      item.classList.add('active');
    }
  });
}

/* ── Carregar usuário na sidebar ─────────────────────────── */
async function loadUserInSidebar() {
  try {
    const user = Api.getUser();
    if (!user) return;

    const usernameEl = document.getElementById('sidebarUsername');
    const roleEl     = document.getElementById('sidebarRole');
    const avatarEl   = document.getElementById('sidebarAvatar');

    if (usernameEl) usernameEl.textContent = user.username;
    if (roleEl)     roleEl.textContent = user.role.charAt(0).toUpperCase() + user.role.slice(1);
    if (avatarEl)   avatarEl.textContent = user.username.charAt(0).toUpperCase();

    // mostrar/ocultar itens de staff
    const isStaffUser = ['helper','moderator','admin','owner'].includes(user.role);
    document.querySelectorAll('[data-staff-only]').forEach(el => {
      el.style.display = isStaffUser ? '' : 'none';
    });
  } catch (err) {
    console.error('Erro ao carregar usuário:', err);
  }
}

/* ── Notificações não lidas ──────────────────────────────── */
async function loadUnreadNotifications() {
  try {
    const notifBadge = document.getElementById('notifBadge');
    const notifList  = document.getElementById('notifList');
    if (!notifBadge && !notifList) return;

    const notifications = await Api.get('/users/notifications');
    const unread = notifications.filter(n => !n.read_at);

    if (notifBadge) {
      if (unread.length > 0) {
        notifBadge.textContent = unread.length > 9 ? '9+' : unread.length;
        notifBadge.style.display = '';
      } else {
        notifBadge.style.display = 'none';
      }
    }

    if (notifList) {
      if (notifications.length === 0) {
        notifList.innerHTML = '<div class="empty-state" style="padding:20px"><div class="empty-icon">🔔</div><p>Nenhuma notificação</p></div>';
      } else {
        notifList.innerHTML = notifications.slice(0, 10).map(n => `
          <div class="notif-item ${n.read_at ? '' : 'unread'}">
            <div class="notif-title">${escapeHtml(n.title)}</div>
            <div class="notif-message">${escapeHtml(n.message)}</div>
            <div class="notif-time">${timeAgo(n.created_at)}</div>
          </div>
        `).join('');
      }
    }
  } catch (err) {
    console.error('Erro ao carregar notificações:', err);
  }
}

/* ── Marcar notificações como lidas ──────────────────────── */
window.markNotificationsRead = async function() {
  try {
    await Api.put('/users/notifications/read');
    const badge = document.getElementById('notifBadge');
    if (badge) badge.style.display = 'none';
  } catch {}
};

/* ── Dashboard: carregar status, anúncios ────────────────── */
async function loadDashboard() {
  // Status FiveM
  loadServerStatus();

  // Anúncios recentes
  const annList = document.getElementById('announcementsList');
  if (annList) {
    try {
      const announcements = await Api.get('/announcements?limit=5');
      if (announcements.length === 0) {
        annList.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><p>Nenhum anúncio</p></div>';
      } else {
        annList.innerHTML = announcements.map(a => `
          <div class="announcement-card${a.pinned ? ' pinned' : ''}">
            <span class="ann-type type-${a.type}">${a.type}</span>
            ${a.pinned ? '<span style="font-size:.7rem;color:var(--accent);margin-left:4px">📌 Fixado</span>' : ''}
            <h4 style="margin:4px 0 6px">${escapeHtml(a.title)}</h4>
            <p style="font-size:.875rem;color:var(--text-secondary);line-height:1.6">${escapeHtml(a.content).substring(0, 200)}${a.content.length > 200 ? '...' : ''}</p>
            <div style="margin-top:8px;font-size:.75rem;color:var(--text-muted)">
              Por <strong>${escapeHtml(a.author_username)}</strong> · ${formatDateShort(a.created_at)}
            </div>
          </div>
        `).join('');
      }
    } catch (err) {
      annList.innerHTML = '<div class="empty-state"><p>Erro ao carregar anúncios.</p></div>';
    }
  }
}

/* ── Status do servidor FiveM ────────────────────────────── */
async function loadServerStatus() {
  const statusEl     = document.getElementById('serverStatus');
  const playerCountEl = document.getElementById('playerCount');
  const serverNameEl  = document.getElementById('serverName');
  const serverIpEl    = document.getElementById('serverIp');

  if (!statusEl) return;

  try {
    const data = await fetch('/api/fivem/status').then(r => r.json());

    if (statusEl) {
      statusEl.className = data.online ? 'dot-online' : 'dot-offline';
    }
    if (playerCountEl) playerCountEl.textContent = data.online ? `${data.players}/${data.maxPlayers}` : '—';
    if (serverNameEl)  serverNameEl.textContent  = data.name || 'Urca RP';
    if (serverIpEl)    serverIpEl.textContent    = data.ip || '—';

    // Lista de jogadores
    const playerListEl = document.getElementById('playerList');
    if (playerListEl && data.playerList) {
      playerListEl.innerHTML = data.playerList.length === 0
        ? '<p style="color:var(--text-muted);font-size:.85rem">Nenhum jogador online</p>'
        : data.playerList.map(p => `
          <div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--border)">
            <span style="font-size:.75rem;color:var(--text-muted)">#${p.id}</span>
            <span style="font-size:.875rem">${escapeHtml(p.name)}</span>
          </div>
        `).join('');
    }
  } catch {
    if (statusEl) statusEl.className = 'dot-offline';
    if (playerCountEl) playerCountEl.textContent = '—';
  }
}

// Exportar para uso global
window.loadDashboard = loadDashboard;
window.loadServerStatus = loadServerStatus;

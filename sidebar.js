/* sidebar.js — Renderiza a sidebar e carrega estado do usuário */

function renderSidebar(activePage) {
  const user = Api.getUser();
  const isStaff = user && ['helper','moderator','admin','owner'].includes(user.role);
  const isAdmin = user && ['admin','owner'].includes(user.role);

  const nav = [
    { section: 'Principal' },
    { href:'/dashboard.html', icon:'🏠', label:'Dashboard',    id:'dashboard' },
    { href:'/chat.html',      icon:'💬', label:'Chat',         id:'chat' },
    { section: 'Roleplay' },
    { href:'/whitelist.html', icon:'📋', label:'Whitelist',    id:'whitelist' },
    { href:'/profile.html',   icon:'👤', label:'Meu Perfil',   id:'profile' },
    { section: 'Suporte' },
    { href:'/tickets.html',   icon:'🎫', label:'Tickets',      id:'tickets' },
    { href:'/reports.html',   icon:'🚨', label:'Denúncias',    id:'reports' },
  ];

  if (isStaff) {
    nav.push({ section: 'Staff' });
    nav.push({ href:'/admin/', icon:'⚙️', label:'Painel Admin', id:'admin' });
  }

  let navHtml = '';
  nav.forEach(item => {
    if (item.section) {
      navHtml += `<div class="nav-section-label">${item.section}</div>`;
    } else {
      const active = activePage === item.id ? 'active' : '';
      navHtml += `
        <a href="${item.href}" class="nav-item ${active}">
          <span class="icon">${item.icon}</span>
          <span>${item.label}</span>
          ${item.id === 'tickets' ? '<span class="nav-badge hidden" id="ticketsBadge">!</span>' : ''}
        </a>
      `;
    }
  });

  const avatarContent = user?.username?.charAt(0).toUpperCase() || '?';

  const sidebarHtml = `
    <aside class="sidebar" id="mainSidebar">
      <div class="sidebar-logo">
        <div class="logo-icon">U</div>
        <div class="logo-text">
          <span class="name">Urca RP</span>
          <span class="tagline">FiveM Roleplay</span>
        </div>
      </div>

      <nav class="sidebar-nav" id="sidebarNav">
        ${navHtml}
      </nav>

      <div class="sidebar-footer">
        <div class="user-card" onclick="window.location.href='/profile.html'">
          <div class="avatar" id="sidebarAvatar">${avatarContent}</div>
          <div class="info">
            <div class="name" id="sidebarUsername">${user?.username || 'Carregando...'}</div>
            <div class="role" id="sidebarRole">${user?.role || ''}</div>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm btn-full" style="margin-top:6px;color:var(--text-muted)" onclick="logout()">
          🚪 Sair
        </button>
      </div>
    </aside>
    <div class="sidebar-overlay" id="sidebarOverlay"></div>
  `;

  // Inserir no início do body
  const wrapper = document.createElement('div');
  wrapper.innerHTML = sidebarHtml;
  document.body.insertBefore(wrapper.firstElementChild, document.body.firstChild);
  document.body.insertBefore(wrapper.firstElementChild, document.body.firstChild);
}

window.renderSidebar = renderSidebar;

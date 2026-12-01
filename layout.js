// =========================================================
// MON STOCK by NEXORA : layout.js
// Sidebar + barre supérieure partagées (pages privées)
// Usage : const ctx = await Layout.init('dashboard');
// =========================================================

const Layout = {
  nav: [
    { key: 'dashboard',  label: "Vue d'ensemble",  icon: 'layout-dashboard', href: 'dashboard.html' },
    { key: 'products',   label: 'Mes produits',    icon: 'package',          href: 'products.html' },
    { key: 'categories', label: 'Catégories',      icon: 'tags',             href: 'categories.html' },
    { key: 'stock-in',   label: 'Entrées de stock', icon: 'arrow-down-to-line', href: 'stock-in.html' },
    { key: 'stock-out',  label: 'Sorties de stock', icon: 'arrow-up-from-line', href: 'stock-out.html' },
    { key: 'sales',      label: 'Ventes',           icon: 'shopping-cart',    href: 'sales.html' },
    { key: 'alerts',     label: 'Alertes',         icon: 'bell-ring',        href: 'alerts.html' },
    { key: 'history',    label: 'Historique',      icon: 'history',          href: 'history.html' },
    { key: 'reports',    label: 'Rapports',        icon: 'bar-chart-3',      href: 'reports.html' },
    { key: 'settings',   label: 'Paramètres',      icon: 'settings',         href: 'settings.html' },
  ],

  async init(activeKey) {
    const session = await Auth.requireAuth();
    if (!session) return null;

    const store = await Auth.getStore(true);
    if (!store) {
      window.location.replace('onboarding.html');
      return null;
    }

    const { data: profile, error: profileError } = await db
      .from('profiles')
      .select('full_name, email')
      .eq('id', session.user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const fullName = profile?.full_name || session.user.email;
    this.render(activeKey, store, fullName, session.user.email);
    UI.icons();

    // Pastille rouge si des produits sont en stock faible
    this.refreshAlertDot(store.id);

    return { session, store, fullName };
  },

  render(activeKey, store, fullName, email) {
    const links = this.nav.map((n) => `
      <a class="nav-link ${n.key === activeKey ? 'active' : ''}" href="${n.href}">
        <i data-lucide="${n.icon}"></i><span>${n.label}</span>
      </a>`).join('');

    document.getElementById('app').innerHTML = `
      <aside class="sidebar" id="sidebar">
        <a class="sidebar-brand" href="dashboard.html" aria-label="Accueil MON STOCK">
          <img src="./logo.svg" alt="MON STOCK">
          <div>
            <div class="brand-name">MON STOCK</div>
            <div class="brand-by">by NEXORA</div>
          </div>
        </a>
        <nav class="nav">${links}</nav>
        <div class="sidebar-footer">NEXORA TECH · Build What’s Next.</div>
      </aside>
      <div class="sidebar-overlay" id="sidebar-overlay"></div>

      <div class="main">
        <header class="topbar">
          <button class="menu-toggle" id="menu-toggle" aria-label="Menu"><i data-lucide="menu"></i></button>
          <div class="topbar-store">${Utils.esc(store.store_name)}</div>

          <div class="topbar-search">
            <i data-lucide="search"></i>
            <input type="search" id="quick-search" placeholder="Rechercher un produit..." autocomplete="off">
          </div>

          <div class="topbar-actions">
            <a class="icon-btn" href="alerts.html" aria-label="Alertes">
              <i data-lucide="bell"></i><span class="dot hidden" id="alert-dot"></span>
            </a>
            <div class="dropdown" id="profile-dropdown">
              <button class="avatar" id="profile-btn" aria-label="Profil">${Utils.esc(Utils.initials(fullName))}</button>
              <div class="dropdown-menu">
                <div class="dropdown-head"><strong>${Utils.esc(fullName)}</strong><br>${Utils.esc(email)}</div>
                <a href="settings.html"><i data-lucide="settings"></i> Paramètres</a>
                <button id="logout-btn"><i data-lucide="log-out"></i> Déconnexion</button>
              </div>
            </div>
          </div>
        </header>
        <main class="content" id="content"></main>
      </div>`;

    this.bind();
  },

  bind() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    const toggle = (open) => {
      sidebar.classList.toggle('open', open);
      overlay.classList.toggle('show', open);
      document.getElementById('menu-toggle').setAttribute('aria-expanded', String(open));
    };
    const menuButton = document.getElementById('menu-toggle');
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.onclick = () => toggle(!sidebar.classList.contains('open'));
    overlay.onclick = () => toggle(false);
    sidebar.querySelectorAll('.nav-link').forEach((link) => link.addEventListener('click', () => toggle(false)));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') toggle(false);
    });

    const dd = document.getElementById('profile-dropdown');
    document.getElementById('profile-btn').onclick = (e) => { e.stopPropagation(); dd.classList.toggle('open'); };
    document.addEventListener('click', () => dd.classList.remove('open'));

    document.getElementById('logout-btn').onclick = () => Auth.signOut();

    // Recherche rapide : Entrée => page produits avec le terme
    document.getElementById('quick-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.value.trim()) {
        window.location.href = `products.html?q=${encodeURIComponent(e.target.value.trim())}`;
      }
    });
  },

  async refreshAlertDot(storeId) {
    try {
      const { data, error } = await db.from('products').select('quantity, alert_threshold').eq('store_id', storeId);
      if (error) throw error;
      const hasAlert = (data || []).some((p) => p.quantity <= p.alert_threshold);
      document.getElementById('alert-dot')?.classList.toggle('hidden', !hasAlert);
    } catch (error) {
      UI.showError(error);
    }
  },
};

window.Layout = Layout;
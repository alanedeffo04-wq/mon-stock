// =========================================================
// MON STOCK by NEXORA : ui.js
// Messages (toasts), confirmations, chargement, erreurs
// =========================================================

const UI = {
  // ---------- Icônes Lucide ----------
  icons() {
    if (window.lucide) window.lucide.createIcons();
  },

  // ---------- Toasts ----------
  toast(message, type = 'success', duration = 4000) {
    let box = document.querySelector('.toast-container');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toast-container';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => el.remove(), duration);
  },

  success(msg) { this.toast(msg, 'success'); },
  error(msg)   { this.toast(msg, 'error', 6000); },
  warning(msg) { this.toast(msg, 'warning'); },

  // ---------- Erreurs compréhensibles ----------
  friendlyError(err) {
    const raw = (err && (err.message || err.error_description)) || String(err || '');
    const map = [
      [/Invalid login credentials/i, 'Email ou mot de passe incorrect.'],
      [/Email not confirmed/i, 'Veuillez confirmer votre email avant de vous connecter.'],
      [/User already registered/i, 'Un compte existe déjà avec cet email.'],
      [/Password should be at least/i, 'Le mot de passe doit contenir au moins 6 caractères.'],
      [/products_store_sku_uq/i, 'Cette référence (SKU) existe déjà dans votre boutique.'],
      [/categories_store_name_uq/i, 'Cette catégorie existe déjà.'],
      [/violates foreign key constraint.*category/i, 'Cette catégorie est utilisée par des produits et ne peut pas être supprimée.'],
      [/Failed to fetch|NetworkError/i, 'Problème de connexion. Vérifiez votre internet.'],
      [/rate limit/i, 'Trop de tentatives. Réessayez dans quelques minutes.'],
    ];
    for (const [regex, text] of map) if (regex.test(raw)) return text;
    return raw || 'Une erreur est survenue. Veuillez réessayer.';
  },

  showError(err) {
    console.error(err);
    this.error(this.friendlyError(err));
  },

  // ---------- Bouton en chargement ----------
  setLoading(btn, loading, label) {
    if (!btn) return;
    if (loading) {
      btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> ${Utils.esc(label || 'Chargement...')}`;
    } else {
      btn.disabled = false;
      if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
      this.icons();
    }
  },

  loadingBlock() {
    return '<div class="loading-block"><span class="spinner"></span></div>';
  },

  // ---------- Page vide ----------
  emptyState({ icon = 'package', title, text, actionLabel, actionHref }) {
    return `
      <div class="empty">
        <div class="empty-icon"><i data-lucide="${icon}"></i></div>
        <h3>${Utils.esc(title)}</h3>
        <p>${Utils.esc(text || '')}</p>
        ${actionLabel ? `<a class="btn btn-primary" href="${actionHref}">${Utils.esc(actionLabel)}</a>` : ''}
      </div>`;
  },

  // ---------- Modale générique ----------
  // Retourne { el, close }. "html" = contenu de la modale (déjà sécurisé).
  modal(html) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(backdrop);

    const close = () => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });

    this.icons();
    return { el: backdrop.querySelector('.modal'), close };
  },

  // ---------- Confirmation (ex : suppression) ----------
  // Usage : if (await UI.confirm({ title, message })) { ... }
  confirm({ title = 'Confirmation', message = '', confirmLabel = 'Confirmer', danger = true }) {
    return new Promise((resolve) => {
      const { el, close } = this.modal(`
        <div class="modal-header"><h3>${Utils.esc(title)}</h3></div>
        <p class="text-muted">${Utils.esc(message)}</p>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-act="cancel">Annuler</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${Utils.esc(confirmLabel)}</button>
        </div>`);
      el.querySelector('[data-act="cancel"]').onclick = () => { close(); resolve(false); };
      el.querySelector('[data-act="ok"]').onclick = () => { close(); resolve(true); };
    });
  },
};

window.UI = UI;
// =========================================================
// MON STOCK by NEXORA : utils.js
// Formats, dates, devise, libellés, export CSV
// =========================================================

const Utils = {
  // ---------- Sécurité : échappe le HTML (anti-XSS) ----------
  esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  // ---------- Nombres et devise ----------
  formatNumber(n) {
    return new Intl.NumberFormat('fr-FR').format(Number(n) || 0);
  },

  formatMoney(amount, currency = 'XOF') {
    try {
      return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency,
        maximumFractionDigits: ['XOF', 'XAF', 'GNF', 'JPY'].includes(currency) ? 0 : 2,
      }).format(Number(amount) || 0);
    } catch {
      return `${this.formatNumber(amount)} ${currency}`;
    }
  },

  // ---------- Dates ----------
  formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  },

  formatDateTime(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  },

  // Date locale au format AAAA-MM-JJ (pour les filtres)
  toInputDate(date = new Date()) {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  },

  daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(0, 0, 0, 0);
    return d;
  },

  // ---------- Statut du stock ----------
  // Retourne { key, label, badge }
  stockStatus(quantity, threshold) {
    if (quantity <= 0) return { key: 'out', label: 'Rupture', badge: 'badge-out' };
    if (quantity <= threshold) return { key: 'low', label: 'Stock faible', badge: 'badge-low' };
    return { key: 'ok', label: 'Disponible', badge: 'badge-ok' };
  },

  // ---------- Libellés des motifs ----------
  reasonLabels: {
    purchase: 'Achat / réception',
    return: 'Retour client',
    initial: 'Stock initial',
    sale: 'Vente',
    damaged: 'Produit endommagé',
    loss: 'Perte',
    personal: 'Retrait personnel',
    adjustment: 'Ajustement de stock',
  },
  reasonLabel(key) {
    return this.reasonLabels[key] || key || '';
  },

  // ---------- Divers ----------
  initials(name) {
    return (name || '?')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');
  },

  debounce(fn, delay = 300) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  },

  getParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  },

  // ---------- Export CSV (compatible Excel français) ----------
  downloadCSV(filename, rows) {
    if (!rows || !rows.length) return;
    const headers = Object.keys(rows[0]);
    const escapeCell = (v) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const lines = [
      headers.map(escapeCell).join(';'),
      ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(';')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

window.Utils = Utils;
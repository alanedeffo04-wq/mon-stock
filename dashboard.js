// =========================================================
// MON STOCK by NEXORA : pages/dashboard.js
// =========================================================

(async function () {
  const ctx = await Layout.init('dashboard');
  if (!ctx) return;
  const { store } = ctx;
  const cur = store.currency;
  const content = document.getElementById('content');

  content.innerHTML = `
    <div class="dashboard-page">
    <div class="page-header">
      <div>
        <h1>Vue d'ensemble</h1>
        <p>${Utils.esc(store.store_name)}</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-secondary" href="stock-out.html"><i data-lucide="arrow-up-from-line"></i> Sortie</a>
        <a class="btn btn-secondary" href="sales.html"><i data-lucide="shopping-cart"></i> Vente</a>
        <a class="btn btn-primary" href="stock-in.html"><i data-lucide="arrow-down-to-line"></i> Entrée</a>
      </div>
    </div>

    <div class="grid grid-4 dashboard-stats" id="stats">${UI.loadingBlock()}</div>
    <p class="hint dashboard-pricing-note" id="pricing-note"></p>

    <div class="grid grid-main mt-16 dashboard-panels">
      <div class="card">
        <div class="card-header">
          <h3>Mouvements de stock</h3>
          <select class="select" id="range" style="width:auto">
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
          </select>
        </div>
        <div class="chart-box"><canvas id="chart"></canvas></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Alertes de stock</h3>
          <a href="alerts.html" class="btn btn-ghost btn-sm">Tout voir</a>
        </div>
        <div id="alerts">${UI.loadingBlock()}</div>
      </div>
    </div>

    <div class="card mt-16 dashboard-recent">
      <div class="card-header">
        <h3>Derniers mouvements</h3>
        <a href="history.html" class="btn btn-ghost btn-sm">Historique</a>
      </div>
      <div id="recent">${UI.loadingBlock()}</div>
    </div>
    </div>`;
  UI.icons();

  let chart = null;

  async function load() {
    try {
      // Produits
      const { data: products, error: e1 } = await db
        .from('products')
        .select('id, name, quantity, purchase_price, sale_price, alert_threshold')
        .eq('store_id', store.id);
      if (e1) throw e1;

      const { data: sales, error: salesError } = await db
        .from('stock_movements')
        .select('quantity, unit_sale_price, unit_cost_price, created_at')
        .eq('store_id', store.id)
        .eq('movement_type', 'out')
        .eq('reason', 'sale')
        .not('unit_sale_price', 'is', null)
        .not('unit_cost_price', 'is', null);
      if (salesError) throw salesError;

      const productRows = products || [];
      const totalProducts = productRows.length;
      const totalUnits = productRows.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
      const stockValue = productRows.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.purchase_price) || 0), 0);
      const pricedProducts = productRows.filter((p) => p.sale_price !== null && p.sale_price !== undefined);
      const resaleValue = pricedProducts.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.sale_price) || 0), 0);
      const potentialProfit = pricedProducts.reduce((s, p) =>
        s + (Number(p.quantity) || 0) * ((Number(p.sale_price) || 0) - (Number(p.purchase_price) || 0)), 0);
      const realizedProfit = (sales || []).reduce((sum, movement) => {
        if (movement.unit_sale_price == null || movement.unit_cost_price == null) return sum;
        return sum + (Number(movement.quantity) || 0) *
          (Number(movement.unit_sale_price) - Number(movement.unit_cost_price));
      }, 0);
      const alerts = productRows.filter((p) => (Number(p.quantity) || 0) <= (Number(p.alert_threshold) || 0));

      document.getElementById('stats').innerHTML = `
        ${statCard('package', 'Produits', Utils.formatNumber(totalProducts))}
        ${statCard('boxes', 'Unités en stock', Utils.formatNumber(totalUnits))}
        ${statCard('wallet', 'Valeur du stock (achat)', Utils.formatMoney(stockValue, cur), 'ok')}
        ${statCard('shopping-cart', 'Valeur de vente estimée', pricedProducts.length ? Utils.formatMoney(resaleValue, cur) : 'À renseigner')}
        ${statCard('trending-up', 'Bénéfice potentiel du stock', pricedProducts.length ? Utils.formatMoney(potentialProfit, cur) : 'À renseigner', 'ok')}
        ${statCard('circle-dollar-sign', 'Bénéfice réalisé', Utils.formatMoney(realizedProfit, store.currency), 'ok')}
        ${statCard('triangle-alert', 'Stock faible / rupture', Utils.formatNumber(alerts.length), 'warn')}`;
      const unpricedCount = totalProducts - pricedProducts.length;
      document.getElementById('pricing-note').textContent = unpricedCount
        ? `Valeurs de vente calculées sur ${pricedProducts.length} produit(s); ${unpricedCount} sans prix de vente sont exclus.`
        : 'Bénéfice potentiel estimé sur le stock actuel; les anciennes ventes sans prix enregistré ne sont pas incluses dans le bénéfice réalisé.';

      renderAlerts(alerts);
      await Promise.all([renderRecent(), renderChart()]);
      UI.icons();
    } catch (err) {
      UI.showError(err);
    }
  }

  function statCard(icon, label, value, tone = '') {
    return `
      <div class="card stat-card">
        <div class="stat-icon ${tone}"><i data-lucide="${icon}"></i></div>
        <div>
          <div class="stat-label">${label}</div>
          <div class="stat-value">${value}</div>
        </div>
      </div>`;
  }

  function renderAlerts(alerts) {
    const box = document.getElementById('alerts');
    if (!alerts.length) {
      box.innerHTML = UI.emptyState({ icon: 'check-circle', title: 'Tout va bien', text: 'Aucun produit en stock faible.' });
      return;
    }
    alerts.sort((a, b) => a.quantity - b.quantity);
    box.innerHTML = alerts.slice(0, 6).map((p) => {
      const s = Utils.stockStatus(p.quantity, p.alert_threshold);
      return `
        <div class="alert-item">
          <div><strong>${Utils.esc(p.name)}</strong><div class="hint">${p.quantity} en stock</div></div>
          <span class="badge ${s.badge}">${s.label}</span>
        </div>`;
    }).join('');
  }

  async function renderRecent() {
    const box = document.getElementById('recent');
    const { data, error } = await db
      .from('stock_movements')
      .select('product_name, movement_type, quantity, reason, created_at, user_id, unit_sale_price, unit_cost_price, profiles:user_id(full_name)')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(8);
    if (error) throw error;

    if (!data || !data.length) {
      box.innerHTML = UI.emptyState({
        icon: 'history', title: 'Aucun mouvement',
        text: 'Ajoutez un produit puis enregistrez une entrée de stock.',
        actionLabel: 'Ajouter un produit', actionHref: 'products.html',
      });
      return;
    }
    box.innerHTML = `
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Produit</th><th>Type</th><th>Quantité</th><th>Bénéfice réalisé</th><th>Date</th><th>Utilisateur</th></tr></thead>
        <tbody>${data.map((m) => `
          <tr>
            <td>${Utils.esc(m.product_name)}</td>
            <td><span class="badge ${m.movement_type === 'in' ? 'badge-in' : 'badge-out'}">${m.movement_type === 'in' ? 'Entrée' : 'Sortie'}</span></td>
            <td>${m.movement_type === 'in' ? '+' : '-'}${m.quantity}</td>
            <td>${m.reason === 'sale' && m.unit_sale_price != null && m.unit_cost_price != null
              ? Utils.formatMoney((Number(m.unit_sale_price) - Number(m.unit_cost_price)) * Number(m.quantity), cur)
              : '—'}</td>
            <td>${Utils.formatDateTime(m.created_at)}</td>
            <td>${Utils.esc(m.profiles?.full_name || '')}</td>
          </tr>`).join('')}
        </tbody></table></div>`;
  }

  async function renderChart() {
    if (!window.Chart) {
      const chartBox = document.getElementById('chart').parentElement;
      chartBox.innerHTML = '<p class="text-muted">Le graphique est temporairement indisponible.</p>';
      return;
    }
    const days = Number(document.getElementById('range').value);
    const start = Utils.daysAgo(days - 1);

    const { data, error } = await db
      .from('stock_movements')
      .select('movement_type, quantity, created_at')
      .eq('store_id', store.id)
      .gte('created_at', start.toISOString());
    if (error) throw error;

    const labels = [], ins = [], outs = [], index = {};
    for (let i = 0; i < days; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      index[Utils.toInputDate(d)] = i;
      labels.push(d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }));
      ins.push(0); outs.push(0);
    }
    (data || []).forEach((m) => {
      const i = index[Utils.toInputDate(m.created_at)];
      if (i === undefined) return;
      if (m.movement_type === 'in') ins[i] += m.quantity; else outs[i] += m.quantity;
    });

    if (chart) chart.destroy();
    chart = new Chart(document.getElementById('chart'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Entrées', data: ins, backgroundColor: '#1D4ED8', borderRadius: 4 },
          { label: 'Sorties', data: outs, backgroundColor: '#93C5FD', borderRadius: 4 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } },
      },
    });
  }

  document.getElementById('range').addEventListener('change', () => renderChart().catch(UI.showError.bind(UI)));
  load();
})();
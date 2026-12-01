// Shared screens for inventory, movement, reporting and store settings.
(async function () {
  const page = document.body.dataset.page;
  const config = {
    products: { key: 'products', title: 'Produits', subtitle: 'Gérez votre catalogue et les niveaux de stock.' },
    'stock-in': { key: 'stock-in', title: 'Entrée de stock', subtitle: 'Enregistrez une réception ou un retour.' },
    'stock-out': { key: 'stock-out', title: 'Sortie de stock', subtitle: 'Enregistrez une vente, une perte ou un retrait.' },
    sales: { key: 'sales', title: 'Ventes', subtitle: 'Suivez vos performances et consultez le classement de vos produits.' },
    alerts: { key: 'alerts', title: 'Alertes de stock', subtitle: 'Repérez rapidement les produits à réapprovisionner.' },
    history: { key: 'history', title: 'Historique des mouvements', subtitle: 'Consultez et exportez les mouvements récents.' },
    reports: { key: 'reports', title: 'Rapports', subtitle: 'Un aperçu clair de votre stock et de son activité.' },
    settings: { key: 'settings', title: 'Paramètres', subtitle: 'Mettez à jour les informations de votre boutique.' },
  }[page];
  if (!config) return;

  let context;
  try {
    context = await Layout.init(config.key);
  } catch (error) {
    UI.showError(error);
    return;
  }
  if (!context) return;

  const { store, session } = context;
  const content = document.getElementById('content');
  const currency = store.currency || 'XOF';
  const esc = Utils.esc;
  const hasSalePrice = (product) => product.sale_price !== null && product.sale_price !== undefined &&
    product.sale_price !== '' && Number.isFinite(Number(product.sale_price));

  function realizedProfit(movement) {
    if (movement.reason !== 'sale' || movement.movement_type !== 'out' ||
        movement.unit_sale_price == null || movement.unit_cost_price == null) return null;
    return (Number(movement.unit_sale_price) - Number(movement.unit_cost_price)) *
      (Number(movement.quantity) || 0);
  }

  function header(actions = '') {
    return `<div class="page-header">
      <div><h1>${config.title}</h1><p>${config.subtitle}</p></div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ''}
    </div>`;
  }

  async function getProducts() {
    const { data, error } = await db.from('products')
      .select('id, name, sku, quantity, purchase_price, sale_price, alert_threshold, category_id, created_at')
      .eq('store_id', store.id)
      .order('name');
    if (error) throw error;
    return data || [];
  }

  async function getCategories() {
    const { data, error } = await db.from('categories')
      .select('id, name')
      .eq('store_id', store.id)
      .order('name');
    if (error) throw error;
    return data || [];
  }

  function statusBadge(product) {
    const status = Utils.stockStatus(Number(product.quantity) || 0, Number(product.alert_threshold) || 0);
    return `<span class="badge ${status.badge}">${status.label}</span>`;
  }

  function generateProductReference(products) {
    const existing = new Set(products.map((product) => (product.sku || '').toLocaleUpperCase('fr')));
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    for (let attempt = 0; attempt < 20; attempt++) {
      let suffix;
      if (window.crypto && window.crypto.getRandomValues) {
        const values = new Uint32Array(1);
        window.crypto.getRandomValues(values);
        suffix = values[0].toString(36).toUpperCase().padStart(7, '0').slice(-7);
      } else {
        suffix = Math.random().toString(36).slice(2, 9).toUpperCase().padEnd(7, '0');
      }
      const reference = `MS-${date}-${suffix}`;
      if (!existing.has(reference)) return reference;
    }
    throw new Error('Impossible de générer une référence unique. Réessayez.');
  }

  async function renderProducts() {
    content.innerHTML = `${header('<button class="btn btn-primary" id="new-product" type="button"><i data-lucide="plus"></i> Nouveau produit</button>')}
      <section class="card">
        <div class="toolbar">
          <input class="input grow" id="product-search" type="search" placeholder="Nom ou référence..." aria-label="Rechercher un produit">
          <select class="select" id="category-filter" aria-label="Filtrer par catégorie"><option value="">Toutes les catégories</option></select>
        </div>
        <div id="product-list">${UI.loadingBlock()}</div>
      </section>`;
    UI.icons();

    try {
      const [products, categories] = await Promise.all([getProducts(), getCategories()]);
      const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
      const categoryFilter = document.getElementById('category-filter');
      categoryFilter.insertAdjacentHTML('beforeend', categories.map((category) =>
        `<option value="${esc(category.id)}">${esc(category.name)}</option>`
      ).join(''));

      function draw() {
        const search = document.getElementById('product-search').value.trim().toLocaleLowerCase('fr');
        const selected = categoryFilter.value;
        const rows = products.filter((product) => {
          const matchesText = !search || `${product.name} ${product.sku || ''}`.toLocaleLowerCase('fr').includes(search);
          return matchesText && (!selected || product.category_id === selected);
        });
        const list = document.getElementById('product-list');
        if (!rows.length) {
          list.innerHTML = UI.emptyState({
            icon: products.length ? 'search-x' : 'package',
            title: products.length ? 'Aucun résultat' : 'Aucun produit',
            text: products.length ? 'Modifiez vos filtres.' : 'Ajoutez votre premier produit pour commencer.',
          });
          UI.icons();
          return;
        }
        list.innerHTML = `<div class="table-wrap"><table class="table">
          <thead><tr><th>Produit</th><th>Catégorie</th><th>Stock</th><th>Seuil</th><th>Prix d’achat</th><th>Prix de vente</th><th>Marge unitaire</th><th>État</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${rows.map((product) => `<tr>
            <td><strong>${esc(product.name)}</strong>${product.sku ? `<div class="hint">${esc(product.sku)}</div>` : ''}</td>
            <td>${esc(categoryNames.get(product.category_id) || '—')}</td>
            <td>${Utils.formatNumber(product.quantity)}</td>
            <td>${Utils.formatNumber(product.alert_threshold)}</td>
            <td>${Utils.formatMoney(product.purchase_price, currency)}</td>
            <td>${product.sale_price == null ? '—' : Utils.formatMoney(product.sale_price, currency)}</td>
            <td>${product.sale_price == null ? '—' : Utils.formatMoney(Number(product.sale_price) - Number(product.purchase_price), currency)}</td>
            <td>${statusBadge(product)}</td>
            <td><div class="row-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-edit="${esc(product.id)}" aria-label="Modifier ${esc(product.name)}"><i data-lucide="pencil"></i></button>
              <button class="btn btn-ghost btn-sm" type="button" data-delete="${esc(product.id)}" aria-label="Supprimer ${esc(product.name)}"><i data-lucide="trash-2"></i></button>
            </div></td>
          </tr>`).join('')}</tbody></table></div>`;
        UI.icons();
        list.querySelectorAll('[data-edit]').forEach((button) => {
          button.addEventListener('click', () => openProductForm(
            products.find((product) => product.id === button.dataset.edit), categories, products, renderProducts
          ));
        });
        list.querySelectorAll('[data-delete]').forEach((button) => {
          button.addEventListener('click', () => deleteProduct(
            products.find((product) => product.id === button.dataset.delete), renderProducts
          ));
        });
      }

      const searchBox = document.getElementById('product-search');
      searchBox.value = Utils.getParam('q') || '';
      searchBox.addEventListener('input', Utils.debounce(draw, 150));
      categoryFilter.addEventListener('change', draw);
      document.getElementById('new-product').addEventListener('click', () =>
        openProductForm(null, categories, products, renderProducts));
      draw();
    } catch (error) {
      document.getElementById('product-list').innerHTML = '';
      UI.showError(error);
    }
  }

  function openProductForm(product, categories, products, reload) {
    const editing = Boolean(product);
    const reference = product?.sku || generateProductReference(products);
    const categoryOptions = categories.map((category) =>
      `<option value="${esc(category.id)}" ${product?.category_id === category.id ? 'selected' : ''}>${esc(category.name)}</option>`
    ).join('');
    const { el, close } = UI.modal(`
      <div class="modal-header"><h3>${editing ? 'Modifier le produit' : 'Nouveau produit'}</h3></div>
      <form id="product-form">
        <div class="form-group">
          <label for="product-name">Nom du produit</label>
          <input class="input" id="product-name" maxlength="120" value="${esc(product?.name || '')}" required>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="product-sku">Référence automatique</label>
            <input class="input" id="product-sku" value="${esc(reference)}" readonly>
          </div>
          <div class="form-group">
            <label for="product-category">Catégorie</label>
            <select class="select" id="product-category"><option value="">Sans catégorie</option>${categoryOptions}</select>
            <button class="btn btn-ghost btn-sm" id="add-category-inline" type="button">+ Créer une catégorie</button>
            ${categories.length ? '' : '<p class="hint">Aucune catégorie n’existe encore. Vous pouvez en créer une ici.</p>'}
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="product-quantity">${editing ? 'Stock actuel' : 'Stock initial'}</label>
            <input class="input" id="product-quantity" type="number" min="0" step="1" value="${Number(product?.quantity) || 0}" required>
            ${editing
              ? `<p class="hint">La modification sera enregistrée comme un ajustement de stock.</p><a href="stock-in.html?product=${encodeURIComponent(product.id)}">Enregistrer une entrée de stock</a>`
              : '<p class="hint">Le stock initial sera enregistré dans l’historique.</p>'}
          </div>
          <div class="form-group">
            <label for="product-threshold">Seuil d’alerte</label>
            <input class="input" id="product-threshold" type="number" min="0" step="1" value="${Number(product?.alert_threshold) || 0}" required>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="product-cost">Prix d’achat unitaire</label>
            <input class="input" id="product-cost" type="number" min="0" step="0.01" value="${Number(product?.purchase_price) || 0}" required>
          </div>
          <div class="form-group">
            <label for="product-sale">Prix de vente unitaire</label>
            <input class="input" id="product-sale" type="number" min="0" step="0.01" value="${product?.sale_price == null ? '' : Number(product.sale_price)}" required>
            <p class="hint" id="unit-margin"></p>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" type="button" data-cancel>Annuler</button>
          <button class="btn btn-primary" id="save-product" type="submit">Enregistrer</button>
        </div>
      </form>`);
    const form = el.querySelector('#product-form');
    const nameInput = el.querySelector('#product-name');
    const categorySelect = el.querySelector('#product-category');
    const costInput = el.querySelector('#product-cost');
    const saleInput = el.querySelector('#product-sale');
    const marginHint = el.querySelector('#unit-margin');
    const refreshMargin = () => {
      const cost = Number(costInput.value);
      const sale = Number(saleInput.value);
      marginHint.textContent = costInput.value !== '' && saleInput.value !== '' &&
        Number.isFinite(cost) && Number.isFinite(sale)
        ? `Marge brute unitaire estimée : ${Utils.formatMoney(sale - cost, currency)}`
        : '';
    };
    nameInput.focus();
    costInput.addEventListener('input', refreshMargin);
    saleInput.addEventListener('input', refreshMargin);
    refreshMargin();
    el.querySelector('[data-cancel]').addEventListener('click', close);
    el.querySelector('#add-category-inline').addEventListener('click', () =>
      openInlineCategoryForm(categories, categorySelect));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const newQty = Number(el.querySelector('#product-quantity').value);
      const threshold = Number(el.querySelector('#product-threshold').value);
      const cost = Number(costInput.value);
      const salePrice = Number(saleInput.value);
      if (!name || name.length > 120) return UI.warning('Saisissez un nom de produit valide.');
      if (!Number.isInteger(threshold) || threshold < 0 ||
          !Number.isInteger(newQty) || newQty < 0 ||
          !Number.isFinite(cost) || cost < 0 ||
          !Number.isFinite(salePrice) || salePrice < 0) {
        return UI.warning('Vérifiez le seuil, les quantités et les prix saisis.');
      }

      const button = el.querySelector('#save-product');
      UI.setLoading(button, true, 'Enregistrement...');
      let productUpdated = false;
      try {
        const values = {
          name,
          sku: reference,
          category_id: categorySelect.value || null,
          alert_threshold: threshold,
          purchase_price: cost,
          sale_price: salePrice,
        };
        if (editing) {
          const oldQty = Number(product.quantity) || 0;
          const { data, error } = await db.from('products').update(values)
            .eq('id', product.id).eq('store_id', store.id).eq('quantity', oldQty)
            .select('id').maybeSingle();
          if (error) throw error;
          if (!data) throw new Error('Le produit est introuvable ou vous ne pouvez pas le modifier.');
          productUpdated = true;
          if (newQty > oldQty) {
            const { error: movementError } = await db.rpc('register_stock_in', {
              p_product_id: product.id,
              p_quantity: newQty - oldQty,
              p_reason: 'adjustment',
              p_supplier: null,
              p_note: 'Ajustement depuis la fiche produit',
            });
            if (movementError) throw movementError;
          } else if (newQty < oldQty) {
            const { error: movementError } = await db.rpc('register_stock_out', {
              p_product_id: product.id,
              p_quantity: oldQty - newQty,
              p_reason: 'adjustment',
              p_note: 'Ajustement depuis la fiche produit',
            });
            if (movementError) throw movementError;
          }
        } else {
          const { data: created, error } = await db.from('products')
            .insert({ ...values, store_id: store.id })
            .select('id').single();
          if (error) throw error;
          if (!created) throw new Error('Le produit n’a pas pu être créé.');

          if (newQty > 0) {
            const { error: movementError } = await db.rpc('register_stock_in', {
              p_product_id: created.id,
              p_quantity: newQty,
              p_reason: 'initial',
              p_supplier: null,
              p_note: null,
            });
            if (movementError) {
              const { data: removed, error: rollbackError } = await db.from('products')
                .delete().eq('id', created.id).eq('store_id', store.id)
                .select('id').maybeSingle();
              if (rollbackError || !removed) {
                throw new Error(`Le produit a été créé, mais son mouvement initial n’a pas été enregistré et le produit n’a pas pu être annulé. Détail : ${movementError.message}`);
              }
              throw movementError;
            }
          }
        }
        close();
        UI.success(editing
          ? newQty !== Number(product.quantity) ? 'Produit et stock modifiés.' : 'Produit modifié.'
          : newQty > 0 ? 'Produit ajouté avec son stock initial.' : 'Produit ajouté.');
        await reload();
      } catch (error) {
        UI.setLoading(button, false);
        UI.showError(error);
        if (productUpdated) {
          close();
          await reload();
        }
      }
    });
  }

  function openInlineCategoryForm(categories, categorySelect) {
    const { el, close } = UI.modal(`
      <div class="modal-header"><h3>Nouvelle catégorie</h3></div>
      <form id="inline-category-form">
        <div class="form-group">
          <label for="inline-category-name">Nom de la catégorie</label>
          <input class="input" id="inline-category-name" maxlength="60" required>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" type="button" data-cancel>Annuler</button>
          <button class="btn btn-primary" id="save-inline-category" type="submit">Créer</button>
        </div>
      </form>`);
    const input = el.querySelector('#inline-category-name');
    input.focus();
    el.querySelector('[data-cancel]').addEventListener('click', close);
    el.querySelector('#inline-category-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) return UI.warning('Entrez un nom de catégorie.');
      if (categories.some((category) =>
        category.name.trim().toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr')
      )) return UI.warning('Une catégorie porte déjà ce nom.');

      const button = el.querySelector('#save-inline-category');
      UI.setLoading(button, true, 'Création...');
      try {
        const { data, error } = await db.from('categories')
          .insert({ store_id: store.id, name })
          .select('id, name').single();
        if (error) throw error;
        if (!data) throw new Error('La catégorie n’a pas pu être créée.');
        categories.push(data);
        const option = new Option(data.name, data.id);
        const before = Array.from(categorySelect.options).find((item) =>
          item.value && item.text.localeCompare(data.name, 'fr') > 0
        );
        categorySelect.add(option, before || null);
        categorySelect.value = data.id;
        close();
        UI.success('Catégorie créée et sélectionnée.');
      } catch (error) {
        UI.setLoading(button, false);
        UI.showError(error);
      }
    });
  }

  async function deleteProduct(product, reload) {
    if (!product) return;
    const confirmed = await UI.confirm({
      title: 'Supprimer ce produit ?',
      message: `« ${product.name} » sera supprimé définitivement.`,
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) return;
    try {
      const { error } = await db.from('products').delete()
        .eq('id', product.id).eq('store_id', store.id);
      if (error) throw error;
      UI.success('Produit supprimé.');
      await reload();
    } catch (error) {
      UI.showError(error);
    }
  }

  async function renderMovement() {
    const incoming = page === 'stock-in';
    const isSalesPage = page === 'sales';
    const title = incoming ? 'Entrée de stock' : isSalesPage ? 'Enregistrer une vente' : 'Sortie de stock';
    const reasons = incoming
      ? [['purchase', 'Achat / réception'], ['return', 'Retour client'], ['initial', 'Stock initial'], ['adjustment', 'Ajustement']]
      : isSalesPage
        ? [['sale', 'Vente']]
        : [['sale', 'Vente'], ['damaged', 'Produit endommagé'], ['loss', 'Perte'], ['personal', 'Retrait personnel'], ['adjustment', 'Ajustement']];
    content.innerHTML = `${header()}
      ${isSalesPage ? `<section class="card sales-dashboard">
        <div class="card-header">
          <div><h2>Tableau de bord des ventes</h2><p class="hint">Bénéfices calculés sur les ventes dont les prix sont enregistrés; classements basés sur les quantités.</p></div>
          <label class="sr-only" for="sales-period">Période des ventes</label>
          <select class="select sales-period" id="sales-period">
            <option value="7">7 derniers jours</option>
            <option value="30" selected>30 derniers jours</option>
            <option value="90">90 derniers jours</option>
            <option value="all">Depuis le début</option>
          </select>
        </div>
        <div class="grid grid-4 sales-stats" id="sales-stats">${UI.loadingBlock()}</div>
        <div class="grid grid-2 sales-rankings">
          <section class="sales-ranking">
            <h3>Produits les plus vendus</h3>
            <div id="top-selling">${UI.loadingBlock()}</div>
          </section>
          <section class="sales-ranking">
            <h3>Produits les moins vendus</h3>
            <div id="least-selling">${UI.loadingBlock()}</div>
          </section>
        </div>
      </section>` : ''}
      <div class="grid grid-main">
        <section class="card">
          <div class="card-header"><h2>${title}</h2></div>
          <form id="movement-form">
            <div class="form-group">
              <label for="movement-product">Produit</label>
              <select class="select" id="movement-product" required><option value="">Chargement...</option></select>
              <p class="hint" id="current-quantity"></p>
            </div>
            <div class="form-group">
              <label for="movement-quantity">Quantité</label>
              <input class="input" id="movement-quantity" type="number" min="1" step="1" required>
            </div>
            <div class="form-group hidden" id="sale-summary">
              <p class="hint" id="sale-summary-text"></p>
            </div>
            <div class="form-group">
              <label for="movement-reason">Motif</label>
              <select class="select" id="movement-reason" required>${reasons.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select>
            </div>
            ${incoming ? `<div class="form-group">
              <label for="movement-supplier">Fournisseur <span class="optional">(facultatif)</span></label>
              <input class="input" id="movement-supplier" maxlength="120">
            </div>` : ''}
            <div class="form-group">
              <label for="movement-note">Note <span class="optional">(facultatif)</span></label>
              <textarea class="textarea" id="movement-note" maxlength="500"></textarea>
            </div>
            <button class="btn ${incoming ? 'btn-primary' : 'btn-danger'} btn-block" id="save-movement" type="submit">Enregistrer ${incoming ? 'l’entrée' : isSalesPage ? 'la vente' : 'la sortie'}</button>
          </form>
        </section>
        <aside class="card">
          <h3>À savoir</h3>
          <p class="text-muted mt-16">${incoming
            ? 'La quantité sera ajoutée au stock du produit sélectionné.'
            : isSalesPage
              ? 'Une vente diminue le stock. Le prix et la date sont enregistrés par la fonction de vente.'
              : 'Une sortie supérieure au stock disponible est refusée.'}</p>
          <p class="mt-24"><a href="history.html">Consulter l’historique</a></p>
        </aside>
      </div>
      ${isSalesPage ? `<section class="card mt-16">
        <div class="card-header">
          <h2>Ventes récentes</h2>
          <a class="btn btn-ghost btn-sm" href="history.html">Historique complet</a>
        </div>
        <div id="sales-history">${UI.loadingBlock()}</div>
      </section>` : ''}`;
    try {
      const products = await getProducts();
      if (isSalesPage) {
        const periodSelect = document.getElementById('sales-period');
        periodSelect.addEventListener('change', () => {
          renderSalesDashboard(products).catch(showSalesDashboardError);
        });
        await renderSalesDashboard(products).catch(showSalesDashboardError);
      }
      const select = document.getElementById('movement-product');
      const quantityInput = document.getElementById('movement-quantity');
      const reasonSelect = document.getElementById('movement-reason');
      const saleSummary = document.getElementById('sale-summary');
      const saleSummaryText = document.getElementById('sale-summary-text');
      select.innerHTML = `<option value="">Choisir un produit</option>${products.map((product) =>
        `<option value="${esc(product.id)}">${esc(product.name)} — ${Utils.formatNumber(product.quantity)} en stock</option>`
      ).join('')}`;
      const requestedProductId = Utils.getParam('product');
      if (products.some((product) => product.id === requestedProductId)) select.value = requestedProductId;
      const quantityText = document.getElementById('current-quantity');
      const refreshProductFields = () => {
        const product = products.find((item) => item.id === select.value);
        quantityText.textContent = product ? `Stock actuel : ${Utils.formatNumber(product.quantity)}` : '';
        const saleMode = !incoming && (isSalesPage || reasonSelect.value === 'sale');
        saleSummary.classList.toggle('hidden', !saleMode);
        if (!saleMode) return;
        if (!product) {
          saleSummaryText.textContent = 'Sélectionnez un produit pour afficher le montant estimé.';
          return;
        }
        if (!hasSalePrice(product)) {
          saleSummaryText.textContent = 'Prix de vente non renseigné sur ce produit : modifiez sa fiche avant la vente.';
          return;
        }
        const amount = Number(quantityInput.value) || 0;
        const salePrice = Number(product.sale_price);
        const unitCost = Number(product.purchase_price) || 0;
        saleSummaryText.textContent = `Prix unitaire : ${Utils.formatMoney(salePrice, currency)} · Total estimé : ${Utils.formatMoney(salePrice * amount, currency)} · Bénéfice brut estimé : ${Utils.formatMoney((salePrice - unitCost) * amount, currency)}`;
      };
      select.addEventListener('change', refreshProductFields);
      quantityInput.addEventListener('input', refreshProductFields);
      reasonSelect.addEventListener('change', refreshProductFields);
      refreshProductFields();
      if (!products.length) {
        select.disabled = true;
        document.getElementById('save-movement').disabled = true;
        UI.warning('Ajoutez d’abord un produit pour enregistrer un mouvement.');
      }

      document.getElementById('movement-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const product = products.find((item) => item.id === select.value);
        const amount = Number(document.getElementById('movement-quantity').value);
        const reason = reasonSelect.value;
        const supplier = incoming ? document.getElementById('movement-supplier').value.trim() : '';
        const note = document.getElementById('movement-note').value.trim();
        if (!product) return UI.warning('Sélectionnez un produit.');
        if (!Number.isInteger(amount) || amount <= 0) return UI.warning('La quantité doit être un nombre entier positif.');
        if (!incoming && reason === 'sale' && !hasSalePrice(product)) {
          return UI.warning('Renseignez d’abord le prix de vente dans la fiche produit.');
        }
        const button = document.getElementById('save-movement');
        UI.setLoading(button, true, 'Enregistrement...');
        try {
          const args = {
            p_product_id: product.id,
            p_quantity: amount,
            p_reason: reason,
            p_note: note || null,
          };
          if (incoming) args.p_supplier = supplier || null;
          const { error } = await db.rpc(incoming ? 'register_stock_in' : 'register_stock_out', args);
          if (error) throw error;
          UI.success(`${incoming ? 'Entrée' : isSalesPage ? 'Vente' : 'Sortie'} enregistrée.`);
          document.getElementById('movement-form').reset();
          await renderMovement();
        } catch (error) {
          UI.showError(error);
          UI.setLoading(button, false);
        }
      });
      if (isSalesPage) await renderSalesHistory();
    } catch (error) {
      UI.showError(error);
    }
    UI.icons();
  }

  async function renderAlerts() {
    content.innerHTML = `${header('<a class="btn btn-primary" href="stock-in.html"><i data-lucide="plus"></i> Réapprovisionner</a>')}
      <section class="card"><div id="alert-list">${UI.loadingBlock()}</div></section>`;
    try {
      const products = await getProducts();
      const alerts = products.filter((product) =>
        (Number(product.quantity) || 0) <= (Number(product.alert_threshold) || 0)
      ).sort((a, b) => Number(a.quantity) - Number(b.quantity));
      const list = document.getElementById('alert-list');
      if (!alerts.length) {
        list.innerHTML = UI.emptyState({ icon: 'circle-check', title: 'Aucune alerte', text: 'Tous vos produits sont au-dessus de leur seuil.' });
        UI.icons();
        return;
      }
      list.innerHTML = `<div class="table-wrap"><table class="table">
        <thead><tr><th>Produit</th><th>Stock actuel</th><th>Seuil</th><th>État</th><th></th></tr></thead>
        <tbody>${alerts.map((product) => `<tr>
          <td><strong>${esc(product.name)}</strong></td>
          <td>${Utils.formatNumber(product.quantity)}</td>
          <td>${Utils.formatNumber(product.alert_threshold)}</td>
          <td>${statusBadge(product)}</td>
          <td><a class="btn btn-ghost btn-sm" href="stock-in.html">Ajouter du stock</a></td>
        </tr>`).join('')}</tbody></table></div>`;
      UI.icons();
    } catch (error) {
      document.getElementById('alert-list').innerHTML = '';
      UI.showError(error);
    }
  }

  async function getMovements({ limit = 500, from = '', to = '' } = {}) {
    let query = db.from('stock_movements')
      .select('product_name, movement_type, quantity, reason, created_at, unit_sale_price, unit_cost_price')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (from) query = query.gte('created_at', new Date(`${from}T00:00:00`).toISOString());
    if (to) query = query.lte('created_at', new Date(`${to}T23:59:59.999`).toISOString());
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  function movementTable(rows) {
    if (!rows.length) return UI.emptyState({
      icon: 'history',
      title: 'Aucun mouvement',
      text: 'Aucun mouvement ne correspond à ces filtres.',
      actionLabel: 'Enregistrer une entrée',
      actionHref: 'stock-in.html',
    });
    return `<div class="table-wrap"><table class="table">
      <thead><tr><th>Produit</th><th>Type</th><th>Quantité</th><th>Motif</th><th>Bénéfice réalisé</th><th>Date</th></tr></thead>
      <tbody>${rows.map((movement) => {
        const isIn = movement.movement_type === 'in';
        const profit = realizedProfit(movement);
        return `<tr>
          <td><strong>${esc(movement.product_name || 'Produit')}</strong></td>
          <td><span class="badge ${isIn ? 'badge-in' : 'badge-out'}">${isIn ? 'Entrée' : 'Sortie'}</span></td>
          <td>${isIn ? '+' : '−'}${Utils.formatNumber(movement.quantity)}</td>
          <td>${esc(Utils.reasonLabel(movement.reason))}</td>
          <td>${profit == null ? '—' : Utils.formatMoney(profit, currency)}</td>
          <td>${Utils.formatDateTime(movement.created_at)}</td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  async function renderSalesHistory() {
    const box = document.getElementById('sales-history');
    const movements = await getMovements({ limit: 500 });
    const sales = movements
      .filter((movement) => movement.movement_type === 'out' && movement.reason === 'sale')
      .slice(0, 10);
    box.innerHTML = sales.length
      ? movementTable(sales)
      : UI.emptyState({
        icon: 'shopping-cart',
        title: 'Aucune vente enregistrée',
        text: 'Les ventes réussies apparaîtront ici avec leur date et leur bénéfice.',
      });
    UI.icons();
  }

  async function renderSalesDashboard(products) {
    const period = document.getElementById('sales-period').value;
    const days = period === 'all' ? null : Number(period);
    const from = days ? Utils.daysAgo(days - 1).toISOString() : null;
    const sales = [];
    const pageSize = 1000;

    for (let offset = 0; ; offset += pageSize) {
      let query = db.from('stock_movements')
        .select('product_id, product_name, quantity, unit_sale_price, unit_cost_price, created_at')
        .eq('store_id', store.id)
        .eq('movement_type', 'out')
        .eq('reason', 'sale')
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (from) query = query.gte('created_at', from);
      const { data, error } = await query;
      if (error) throw error;
      const rows = data || [];
      sales.push(...rows);
      if (rows.length < pageSize) break;
    }

    const totals = sales.reduce((summary, movement) => {
      const quantity = Number(movement.quantity) || 0;
      summary.units += quantity;
      summary.transactions += 1;
      if (movement.unit_sale_price != null) {
        summary.revenue += Number(movement.unit_sale_price) * quantity;
      }
      if (movement.unit_sale_price != null && movement.unit_cost_price != null) {
        summary.profit += (Number(movement.unit_sale_price) - Number(movement.unit_cost_price)) * quantity;
      }
      return summary;
    }, { units: 0, transactions: 0, revenue: 0, profit: 0 });

    const rankedProducts = new Map(products.map((product) => [product.id, {
      id: product.id,
      name: product.name,
      quantity: 0,
      revenue: 0,
      profit: 0,
    }]));
    sales.forEach((movement) => {
      const id = movement.product_id || `name:${movement.product_name || 'Produit'}`;
      if (!rankedProducts.has(id)) {
        rankedProducts.set(id, {
          id,
          name: movement.product_name || 'Produit',
          quantity: 0,
          revenue: 0,
          profit: 0,
        });
      }
      const product = rankedProducts.get(id);
      const quantity = Number(movement.quantity) || 0;
      product.quantity += quantity;
      if (movement.unit_sale_price != null) product.revenue += Number(movement.unit_sale_price) * quantity;
      if (movement.unit_sale_price != null && movement.unit_cost_price != null) {
        product.profit += (Number(movement.unit_sale_price) - Number(movement.unit_cost_price)) * quantity;
      }
    });

    const allRanked = Array.from(rankedProducts.values());
    const topProducts = allRanked.filter((product) => product.quantity > 0)
      .sort((a, b) => b.quantity - a.quantity || b.profit - a.profit || a.name.localeCompare(b.name, 'fr'))
      .slice(0, 5);
    const leastProducts = allRanked
      .sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name, 'fr'))
      .slice(0, 5);

    document.getElementById('sales-stats').innerHTML = `
      ${salesStat('wallet', 'Chiffre d’affaires', Utils.formatMoney(totals.revenue, currency))}
      ${salesStat('trending-up', 'Bénéfice réalisé', Utils.formatMoney(totals.profit, currency), 'ok')}
      ${salesStat('boxes', 'Unités vendues', Utils.formatNumber(totals.units))}
      ${salesStat('receipt', 'Opérations de vente', Utils.formatNumber(totals.transactions))}`;
    document.getElementById('top-selling').innerHTML = salesRankingTable(topProducts);
    document.getElementById('least-selling').innerHTML = salesRankingTable(leastProducts);
    UI.icons();
  }

  function showSalesDashboardError(error) {
    ['sales-stats', 'top-selling', 'least-selling'].forEach((id) => {
      const target = document.getElementById(id);
      if (target) target.innerHTML = '<p class="text-muted">Ces données sont temporairement indisponibles.</p>';
    });
    UI.showError(error);
  }

  function salesStat(icon, label, value, tone = '') {
    return `<div class="card stat-card">
      <div class="stat-icon ${tone}"><i data-lucide="${icon}"></i></div>
      <div><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>
    </div>`;
  }

  function salesRankingTable(products) {
    if (!products.length) {
      return UI.emptyState({ icon: 'shopping-cart', title: 'Aucune vente', text: 'Les classements apparaîtront après vos premières ventes.' });
    }
    return `<div class="table-wrap"><table class="table">
      <thead><tr><th>Produit</th><th>Unités</th><th>Chiffre d’affaires</th><th>Bénéfice</th></tr></thead>
      <tbody>${products.map((product) => `<tr>
        <td><strong>${esc(product.name)}</strong></td>
        <td>${Utils.formatNumber(product.quantity)}</td>
        <td>${Utils.formatMoney(product.revenue, currency)}</td>
        <td>${Utils.formatMoney(product.profit, currency)}</td>
      </tr>`).join('')}</tbody></table></div>`;
  }

  async function renderHistory() {
    content.innerHTML = `${header('<button class="btn btn-secondary" id="export-movements" type="button"><i data-lucide="download"></i> Exporter CSV</button>')}
      <section class="card">
        <div class="toolbar">
          <input class="input grow" id="movement-search" type="search" placeholder="Rechercher un produit ou motif..." aria-label="Rechercher dans les mouvements">
          <label class="sr-only" for="date-from">Depuis</label><input class="input" id="date-from" type="date">
          <label class="sr-only" for="date-to">Jusqu’au</label><input class="input" id="date-to" type="date">
        </div>
        <div id="movement-list">${UI.loadingBlock()}</div>
      </section>`;
    try {
      const rows = await getMovements();
      let visibleRows = rows;
      const draw = () => {
        const term = document.getElementById('movement-search').value.trim().toLocaleLowerCase('fr');
        const from = document.getElementById('date-from').value;
        const to = document.getElementById('date-to').value;
        visibleRows = rows.filter((movement) => {
          const date = (movement.created_at || '').slice(0, 10);
          const matchesText = !term || `${movement.product_name || ''} ${Utils.reasonLabel(movement.reason)}`.toLocaleLowerCase('fr').includes(term);
          return matchesText && (!from || date >= from) && (!to || date <= to);
        });
        document.getElementById('movement-list').innerHTML = movementTable(visibleRows);
        UI.icons();
      };
      ['movement-search', 'date-from', 'date-to'].forEach((id) =>
        document.getElementById(id).addEventListener('input', Utils.debounce(draw, 120)));
      document.getElementById('export-movements').addEventListener('click', () => {
        if (!visibleRows.length) return UI.warning('Aucun mouvement à exporter.');
        Utils.downloadCSV('historique-mouvements.csv', visibleRows.map((movement) => ({
          Produit: movement.product_name || '',
          Type: movement.movement_type === 'in' ? 'Entrée' : 'Sortie',
          Quantité: movement.quantity,
          Motif: Utils.reasonLabel(movement.reason),
          'Bénéfice réalisé': realizedProfit(movement) == null ? '' : realizedProfit(movement),
          Date: Utils.formatDateTime(movement.created_at),
        })));
      });
      draw();
    } catch (error) {
      document.getElementById('movement-list').innerHTML = '';
      UI.showError(error);
    }
  }

  async function renderReports() {
    content.innerHTML = `${header('<button class="btn btn-secondary" id="export-report" type="button"><i data-lucide="download"></i> Exporter le stock</button>')}
      <div class="grid grid-3" id="report-stats">${UI.loadingBlock()}</div>
      <section class="card mt-16">
        <div class="card-header"><h2>Mouvements sur 30 jours</h2></div>
        <div id="report-movements">${UI.loadingBlock()}</div>
      </section>`;
    try {
      const [products, movements] = await Promise.all([getProducts(), getMovements({ limit: 1000 })]);
      const totalUnits = products.reduce((sum, product) => sum + (Number(product.quantity) || 0), 0);
      const stockValue = products.reduce((sum, product) =>
        sum + (Number(product.quantity) || 0) * (Number(product.purchase_price) || 0), 0);
      const pricedProducts = products.filter(hasSalePrice);
      const resaleValue = pricedProducts.reduce((sum, product) =>
        sum + (Number(product.quantity) || 0) * Number(product.sale_price), 0);
      const potentialProfit = pricedProducts.reduce((sum, product) =>
        sum + (Number(product.quantity) || 0) * (Number(product.sale_price) - (Number(product.purchase_price) || 0)), 0);
      const cutoff = Utils.daysAgo(29);
      const recent = movements.filter((movement) => new Date(movement.created_at) >= cutoff);
      const inCount = recent.filter((movement) => movement.movement_type === 'in')
        .reduce((sum, movement) => sum + (Number(movement.quantity) || 0), 0);
      const outCount = recent.filter((movement) => movement.movement_type === 'out')
        .reduce((sum, movement) => sum + (Number(movement.quantity) || 0), 0);
      const realized30d = recent.reduce((sum, movement) => sum + (realizedProfit(movement) || 0), 0);
      const unpricedCount = products.length - pricedProducts.length;
      document.getElementById('report-stats').innerHTML = `
        <div class="card stat-card"><div class="stat-icon"><i data-lucide="package"></i></div><div><div class="stat-label">Produits</div><div class="stat-value">${Utils.formatNumber(products.length)}</div></div></div>
        <div class="card stat-card"><div class="stat-icon ok"><i data-lucide="boxes"></i></div><div><div class="stat-label">Unités en stock</div><div class="stat-value">${Utils.formatNumber(totalUnits)}</div></div></div>
        <div class="card stat-card"><div class="stat-icon warn"><i data-lucide="wallet"></i></div><div><div class="stat-label">Valeur du stock (achat)</div><div class="stat-value">${Utils.formatMoney(stockValue, currency)}</div></div></div>
        <div class="card stat-card"><div class="stat-icon"><i data-lucide="shopping-cart"></i></div><div><div class="stat-label">Valeur de vente estimée</div><div class="stat-value">${pricedProducts.length ? Utils.formatMoney(resaleValue, currency) : 'À renseigner'}</div></div></div>
        <div class="card stat-card"><div class="stat-icon ok"><i data-lucide="trending-up"></i></div><div><div class="stat-label">Bénéfice potentiel du stock</div><div class="stat-value">${pricedProducts.length ? Utils.formatMoney(potentialProfit, currency) : 'À renseigner'}</div></div></div>
        <div class="card stat-card"><div class="stat-icon ok"><i data-lucide="circle-dollar-sign"></i></div><div><div class="stat-label">Bénéfice réalisé (30 jours)</div><div class="stat-value">${Utils.formatMoney(realized30d, currency)}</div></div></div>`;
      const pricingNote = unpricedCount
        ? `Valeurs de vente calculées sur ${pricedProducts.length} produit(s); ${unpricedCount} sans prix de vente sont exclus.`
        : 'Bénéfice réalisé calculé sur les ventes enregistrées avec leur prix réel; les anciennes ventes sans prix enregistré sont exclues.';
      document.getElementById('report-stats').insertAdjacentHTML('afterend', `<p class="hint">${esc(pricingNote)}</p>`);
      const last30 = recent.slice(0, 50);
      document.getElementById('report-movements').innerHTML = `<div class="grid grid-2 report-totals">
        <div class="alert-item"><span>Entrées sur 30 jours</span><strong class="text-success">${Utils.formatNumber(inCount)}</strong></div>
        <div class="alert-item"><span>Sorties sur 30 jours</span><strong class="text-danger">${Utils.formatNumber(outCount)}</strong></div>
      </div>
      <div class="mt-24">${movementTable(last30)}</div>`;
      document.getElementById('export-report').addEventListener('click', () => {
        Utils.downloadCSV('etat-du-stock.csv', products.map((product) => ({
          Produit: product.name,
          Référence: product.sku || '',
          Quantité: product.quantity,
          Seuil: product.alert_threshold,
          'Coût unitaire': product.purchase_price,
          'Prix de vente unitaire': product.sale_price == null ? '' : product.sale_price,
          'Valeur du stock': (Number(product.quantity) || 0) * (Number(product.purchase_price) || 0),
          'Valeur de vente estimée': product.sale_price == null ? '' : (Number(product.quantity) || 0) * Number(product.sale_price),
          'Bénéfice potentiel': product.sale_price == null ? '' :
            (Number(product.quantity) || 0) * (Number(product.sale_price) - (Number(product.purchase_price) || 0)),
        })));
        if (!products.length) UI.warning('Aucun produit à exporter.');
      });
      UI.icons();
    } catch (error) {
      document.getElementById('report-stats').innerHTML = '';
      document.getElementById('report-movements').innerHTML = '';
      UI.showError(error);
    }
  }

  function renderSettings() {
    const businessTypes = ['Accessoires', 'Téléphones et électronique', 'Vêtements et chaussures', 'Alimentation', 'Cosmétique et beauté', 'Quincaillerie', 'Autre'];
    const currencies = ['XAF', 'XOF', 'EUR', 'USD', 'MAD', 'GNF', 'CDF'];
    content.innerHTML = `${header()}
      <section class="card settings-card">
        <h2>Informations de la boutique</h2>
        <form id="settings-form" class="mt-24">
          <div class="form-group">
            <label for="settings-name">Nom de la boutique</label>
            <input class="input" id="settings-name" maxlength="120" value="${esc(store.store_name || '')}" required>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="settings-type">Type d’activité</label>
              <select class="select" id="settings-type">${businessTypes.map((type) =>
                `<option ${store.business_type === type ? 'selected' : ''}>${esc(type)}</option>`
              ).join('')}</select>
            </div>
            <div class="form-group">
              <label for="settings-country">Pays</label>
              <input class="input" id="settings-country" maxlength="80" value="${esc(store.country || '')}" required>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="settings-currency">Devise</label>
              <select class="select" id="settings-currency">${currencies.map((code) =>
                `<option value="${code}" ${store.currency === code ? 'selected' : ''}>${code}</option>`
              ).join('')}</select>
            </div>
            <div class="form-group">
              <label for="settings-phone">Téléphone <span class="optional">(facultatif)</span></label>
              <input class="input" id="settings-phone" type="tel" autocomplete="tel" value="${esc(store.phone || '')}">
            </div>
          </div>
          <button class="btn btn-primary" id="save-settings" type="submit">Enregistrer les modifications</button>
        </form>
      </section>`;
    document.getElementById('settings-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = document.getElementById('settings-name').value.trim();
      const country = document.getElementById('settings-country').value.trim();
      if (!name || !country) return UI.warning('Le nom de la boutique et le pays sont obligatoires.');
      const button = document.getElementById('save-settings');
      UI.setLoading(button, true, 'Enregistrement...');
      try {
        const values = {
          store_name: name,
          business_type: document.getElementById('settings-type').value,
          country,
          currency: document.getElementById('settings-currency').value,
          phone: document.getElementById('settings-phone').value.trim() || null,
        };
        const { data, error } = await db.from('stores').update(values)
          .eq('id', store.id).eq('owner_id', session.user.id).select('id').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('La boutique est introuvable ou vous ne pouvez pas la modifier.');
        Object.assign(store, values);
        const storeLabel = document.querySelector('.topbar-store');
        if (storeLabel) storeLabel.textContent = name;
        UI.success('Les paramètres ont été enregistrés.');
      } catch (error) {
        UI.showError(error);
      } finally {
        UI.setLoading(button, false);
      }
    });
  }

  const renderers = {
    products: renderProducts,
    'stock-in': renderMovement,
    'stock-out': renderMovement,
    sales: renderMovement,
    alerts: renderAlerts,
    history: renderHistory,
    reports: renderReports,
    settings: renderSettings,
  };
  await renderers[page]();
})();

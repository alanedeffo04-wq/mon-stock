// =========================================================
// MON STOCK by NEXORA : pages/categories.js
// Ajouter, modifier, supprimer (si non utilisée)
// =========================================================

(async function () {
  const ctx = await Layout.init('categories');
  if (!ctx) return;
  const { store } = ctx;
  const content = document.getElementById('content');

  content.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Catégories</h1>
        <p>Organisez vos produits par famille.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" id="add-btn"><i data-lucide="plus"></i> Nouvelle catégorie</button>
      </div>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input grow" id="category-search" type="search" placeholder="Rechercher une catégorie..." autocomplete="off">
      </div>
      <div id="list">${UI.loadingBlock()}</div>
    </div>`;
  UI.icons();

  let categoriesCache = [];
  let countsCache = {};

  async function load() {
    const box = document.getElementById('list');
    try {
      const { data: cats, error } = await db
        .from('categories')
        .select('id, name, created_at')
        .eq('store_id', store.id)
        .order('name');
      if (error) throw error;

      // Nombre de produits par catégorie
      const { data: prods, error: e2 } = await db
        .from('products')
        .select('category_id')
        .eq('store_id', store.id);
      if (e2) throw e2;
      categoriesCache = cats || [];
      countsCache = {};
      (prods || []).forEach((p) => {
        if (p.category_id) countsCache[p.category_id] = (countsCache[p.category_id] || 0) + 1;
      });

      if (!categoriesCache.length) {
        box.innerHTML = UI.emptyState({
          icon: 'tags',
          title: 'Aucune catégorie',
          text: 'Créez votre première catégorie (ex : Téléphones, Accessoires, Vêtements).',
        });
        return;
      }

      renderCategories(categoriesCache);
      UI.icons();
    } catch (err) {
      box.innerHTML = '';
      UI.showError(err);
    }
  }

  function renderCategories(categories) {
    const box = document.getElementById('list');
    if (!categories.length) {
      box.innerHTML = `
        <div class="empty">
          <div class="empty-icon"><i data-lucide="search-x"></i></div>
          <h3>Aucun résultat</h3>
          <p>Modifiez votre recherche.</p>
        </div>`;
      UI.icons();
      return;
    }
    box.innerHTML = `
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Nom</th><th>Produits</th><th>Créée le</th><th><span class="hidden">Actions</span></th></tr></thead>
          <tbody>${categories.map((c) => `
            <tr>
              <td><strong>${Utils.esc(c.name)}</strong></td>
              <td>${countsCache[c.id] || 0}</td>
              <td>${Utils.formatDate(c.created_at)}</td>
              <td>
                <div class="row-actions">
                  <button class="btn btn-ghost btn-sm" type="button" aria-label="Modifier ${Utils.esc(c.name)}" data-edit="${c.id}" data-name="${Utils.esc(c.name)}"><i data-lucide="pencil"></i></button>
                  <button class="btn btn-ghost btn-sm" type="button" aria-label="Supprimer ${Utils.esc(c.name)}" data-del="${c.id}" data-name="${Utils.esc(c.name)}" data-count="${countsCache[c.id] || 0}"><i data-lucide="trash-2"></i></button>
                </div>
              </td>
            </tr>`).join('')}
          </tbody></table></div>`;
      UI.icons();

      box.querySelectorAll('[data-edit]').forEach((b) =>
        b.onclick = () => openForm({ id: b.dataset.edit, name: b.dataset.name }));
      box.querySelectorAll('[data-del]').forEach((b) =>
        b.onclick = () => remove(b.dataset.del, b.dataset.name, Number(b.dataset.count)));
  }

  function openForm(cat) {
    const editing = !!cat;
    const { el, close } = UI.modal(`
      <div class="modal-header"><h3>${editing ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h3></div>
      <form id="cat-form" novalidate>
        <div class="form-group">
          <label for="cat-name">Nom de la catégorie</label>
          <input class="input" id="cat-name" type="text" maxlength="60" value="${editing ? Utils.esc(cat.name) : ''}" required>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-act="cancel">Annuler</button>
          <button type="submit" class="btn btn-primary" id="save-btn">Enregistrer</button>
        </div>
      </form>`);

    el.querySelector('[data-act="cancel"]').onclick = close;
    const input = el.querySelector('#cat-name');
    input.focus();

    el.querySelector('#cat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return UI.warning('Entrez un nom de catégorie.');
      if (name.length > 60) return UI.warning('Le nom ne peut pas dépasser 60 caractères.');
      const normalized = name.toLocaleLowerCase('fr');
      const duplicate = categoriesCache.some((category) =>
        category.id !== cat?.id && category.name.trim().toLocaleLowerCase('fr') === normalized
      );
      if (duplicate) return UI.warning('Une catégorie porte déjà ce nom.');

      const btn = el.querySelector('#save-btn');
      UI.setLoading(btn, true, 'Enregistrement...');
      try {
        const query = editing
          ? db.from('categories').update({ name }).eq('id', cat.id).eq('store_id', store.id)
          : db.from('categories').insert({ store_id: store.id, name });
        const { error } = await query;
        if (error) throw error;
        close();
        UI.success(editing ? 'Catégorie modifiée.' : 'Catégorie ajoutée.');
        await load();
      } catch (err) {
        UI.setLoading(btn, false);
        UI.showError(err);
      }
    });
  }

  async function remove(id, name, count) {
    if (count > 0) {
      return UI.warning(`« ${name} » contient ${count} produit(s). Déplacez-les d'abord dans une autre catégorie.`);
    }
    const ok = await UI.confirm({
      title: 'Supprimer la catégorie ?',
      message: `La catégorie « ${name} » sera supprimée définitivement.`,
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    try {
      const { error } = await db.from('categories').delete().eq('id', id).eq('store_id', store.id);
      if (error) throw error;
      UI.success('Catégorie supprimée.');
      await load();
    } catch (err) {
      UI.showError(err);
    }
  }

  document.getElementById('add-btn').onclick = () => openForm(null);
  const search = document.getElementById('category-search');
  search.addEventListener('input', Utils.debounce(() => {
    const term = search.value.trim().toLocaleLowerCase('fr');
    const filtered = term
      ? categoriesCache.filter((category) => category.name.toLocaleLowerCase('fr').includes(term))
      : categoriesCache;
    renderCategories(filtered);
  }, 150));
  load();
})();
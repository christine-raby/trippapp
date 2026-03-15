/**
 * layers.js — Layer CRUD, visibility toggles, panel rendering,
 *             auto-generated layers (rest stops, DOC), and layer picker.
 */

const Layers = (() => {
  /* ── State ──────────────────────────────────────────────────── */
  let _layers = [];          // [{ id, name, color, is_system, visible }]
  let _masterLayerId = null;
  let _todayLayerId  = null;

  // Callback called when visibility changes (so map can show/hide pins)
  let _onVisibilityChange = null;

  /* ── Accessors ───────────────────────────────────────────────── */
  function all()     { return _layers; }
  function get(id)   { return _layers.find(l => l.id === id); }
  function masterID(){ return _masterLayerId; }
  function todayID() { return _todayLayerId; }

  function isVisible(layerId) {
    const l = get(layerId);
    return l ? l.visible !== false : true;
  }

  /* ── Init: load layers from DB or cache ─────────────────────── */
  async function init(onVisibilityChange) {
    _onVisibilityChange = onVisibilityChange;

    try {
      if (DB.isReady()) {
        const { master, today } = await DB.ensureSystemLayers();
        _masterLayerId = master?.id;
        _todayLayerId  = today?.id;

        const rows = await DB.getLayers();
        _layers = rows.map(r => ({ ...r, visible: true }));
        Offline.cacheLayers(_layers);
      } else {
        throw new Error('DB not ready');
      }
    } catch {
      _layers = Offline.getCachedLayers().map(r => ({ ...r, visible: true }));
      // Find system layer IDs from cache
      const master = _layers.find(l => l.name === 'Master' && l.is_system);
      const today  = _layers.find(l => l.name === 'Today'  && l.is_system);
      _masterLayerId = master?.id;
      _todayLayerId  = today?.id;
    }

    render();
    return _layers;
  }

  /* ── Create a new custom layer ───────────────────────────────── */
  async function createLayer(name, color = _randomColor()) {
    const layer = await DB.createLayer({ name, color });
    const enriched = { ...layer, visible: true };
    _layers.push(enriched);
    Offline.cacheLayers(_layers);
    render();
    return enriched;
  }

  /* ── Rename a layer ──────────────────────────────────────────── */
  async function renameLayer(id, name) {
    await DB.renameLayer(id, name);
    const l = get(id);
    if (l) l.name = name;
    Offline.cacheLayers(_layers);
    render();
  }

  /* ── Delete a layer ──────────────────────────────────────────── */
  async function deleteLayer(id) {
    const l = get(id);
    if (!l || l.is_system) return;
    await DB.deleteLayer(id);
    _layers = _layers.filter(x => x.id !== id);
    Offline.cacheLayers(_layers);
    render();
    if (_onVisibilityChange) _onVisibilityChange();
  }

  /* ── Toggle layer visibility ─────────────────────────────────── */
  function toggleVisibility(id, visible) {
    const l = get(id);
    if (!l) return;
    l.visible = visible;
    if (_onVisibilityChange) _onVisibilityChange();
  }

  /* ── Render the layer list panel ─────────────────────────────── */
  function render() {
    const list = document.getElementById('layer-list');
    if (!list) return;

    list.innerHTML = '';

    _layers.forEach(layer => {
      const li = document.createElement('li');
      li.className = `layer-item${layer.visible !== false ? ' active' : ''}`;
      li.dataset.layerId = layer.id;

      const isSystem = layer.is_system;

      li.innerHTML = `
        <span class="layer-dot" style="background:${layer.color}"></span>
        <span class="layer-name" data-name="${layer.id}">${_escHtml(layer.name)}</span>
        ${isSystem ? '<span class="layer-system-badge">system</span>' : ''}
        <span class="layer-count" data-count="${layer.id}">—</span>
        <label class="layer-toggle" title="Show/hide layer">
          <input type="checkbox" ${layer.visible !== false ? 'checked' : ''} />
          <span class="layer-toggle-track"></span>
          <span class="layer-toggle-thumb"></span>
        </label>
        <div class="layer-actions-row">
          ${!isSystem ? `
            <button class="layer-btn" data-action="rename" data-layer="${layer.id}" title="Rename">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
            <button class="layer-btn danger" data-action="delete" data-layer="${layer.id}" title="Delete">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
              </svg>
            </button>
          ` : ''}
        </div>
      `;

      // Toggle visibility
      const checkbox = li.querySelector('input[type="checkbox"]');
      checkbox.addEventListener('change', () => {
        toggleVisibility(layer.id, checkbox.checked);
        li.classList.toggle('active', checkbox.checked);
      });

      // Rename
      const renameBtn = li.querySelector('[data-action="rename"]');
      if (renameBtn) {
        renameBtn.addEventListener('click', () => _startRename(layer.id, li));
      }

      // Delete
      const deleteBtn = li.querySelector('[data-action="delete"]');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', () => _confirmDelete(layer.id, layer.name));
      }

      list.appendChild(li);
    });
  }

  /* ── Update pin count badge ──────────────────────────────────── */
  function updateCount(layerId, count) {
    const el = document.querySelector(`[data-count="${layerId}"]`);
    if (el) el.textContent = count;
  }

  /* ── Inline rename ───────────────────────────────────────────── */
  function _startRename(layerId, li) {
    const nameEl = li.querySelector('.layer-name');
    const current = nameEl.textContent;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = current;
    input.className = 'layer-name-input';
    nameEl.replaceWith(input);
    input.focus();
    input.select();

    async function commit() {
      const newName = input.value.trim();
      if (newName && newName !== current) {
        try {
          await renameLayer(layerId, newName);
        } catch (e) {
          UI.toast('Could not rename layer', 'error');
          render();
        }
      } else {
        render();
      }
    }

    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { render(); }
    });
  }

  function _confirmDelete(layerId, name) {
    if (!confirm(`Delete layer "${name}"? Pins in this layer won't be deleted.`)) return;
    deleteLayer(layerId).catch(() => UI.toast('Could not delete layer', 'error'));
  }

  /* ── Layer picker modal (for move/duplicate) ─────────────────── */
  function openLayerPicker(title, excludeLayerId, onSelect) {
    const modal = document.getElementById('layer-picker-modal');
    document.getElementById('layer-picker-title').textContent = title;

    const list = document.getElementById('layer-picker-list');
    list.innerHTML = '';

    _layers
      .filter(l => l.id !== excludeLayerId && l.name !== 'Master')
      .forEach(layer => {
        const li = document.createElement('li');
        li.className = 'layer-pick-item';
        li.innerHTML = `
          <span class="layer-pick-dot" style="background:${layer.color}"></span>
          ${_escHtml(layer.name)}
        `;
        li.addEventListener('click', () => {
          UI.hideModal('layer-picker-modal');
          onSelect(layer.id);
        });
        list.appendChild(li);
      });

    document.getElementById('layer-picker-close').onclick = () =>
      UI.hideModal('layer-picker-modal');

    UI.showModal('layer-picker-modal');
  }

  /* ── Auto-generated layers (rest stops, DOC) ─────────────────── */
  async function generateAutoLayers() {
    if (Offline.isAutoLayersDone()) return;
    if (!DB.isReady() || !Offline.isOnline()) return;

    console.log('[Layers] Generating auto layers…');

    try {
      await _generateRestStopsLayer();
    } catch (e) {
      console.warn('[Layers] Rest stops layer failed:', e);
    }

    try {
      await _generateDOCParkingLayer();
    } catch (e) {
      console.warn('[Layers] DOC parking layer failed:', e);
    }

    Offline.markAutoLayersDone();
    render();
  }

  async function _overpassQuery(query) {
    const body = `[out:json][timeout:30];${query}`;
    const res = await fetch(CONFIG.OVERPASS_URL, {
      method: 'POST',
      body: new URLSearchParams({ data: body }),
    });
    if (!res.ok) throw new Error('Overpass request failed');
    return res.json();
  }

  async function _generateRestStopsLayer() {
    const bbox = CONFIG.NZ_BBOX;
    const data = await _overpassQuery(
      `node["highway"="rest_area"](${bbox});out body;`
    );

    if (!data.elements?.length) return;

    const layer = await DB.createLayer({ name: 'Rest Stops (NZ)', color: '#78350f' });
    _layers.push({ ...layer, visible: false }); // hidden by default

    const pins = data.elements.map(el => ({
      name: el.tags?.name || 'Rest Stop',
      category: 'rest_stop',
      lat: el.lat,
      lng: el.lon,
      address: null,
      phone: null,
      notes: null,
    }));

    const created = await DB.bulkInsertPins(pins);
    await DB.bulkAssignPinsToLayer(created.map(p => p.id), layer.id);
    updateCount(layer.id, created.length);
    UI.toast(`Added ${created.length} rest stops`, 'success');
  }

  async function _generateDOCParkingLayer() {
    const bbox = CONFIG.NZ_BBOX;
    const data = await _overpassQuery(
      `node["amenity"="parking"]["operator"~"DOC|Department of Conservation",i](${bbox});out body;`
    );

    if (!data.elements?.length) return;

    const layer = await DB.createLayer({ name: 'DOC Parking (NZ)', color: '#22c55e' });
    _layers.push({ ...layer, visible: false });

    const pins = data.elements.map(el => ({
      name: el.tags?.name || 'DOC Parking',
      category: 'doc',
      lat: el.lat,
      lng: el.lon,
      address: null,
      phone: null,
      notes: null,
    }));

    const created = await DB.bulkInsertPins(pins);
    await DB.bulkAssignPinsToLayer(created.map(p => p.id), layer.id);
    updateCount(layer.id, created.length);
    UI.toast(`Added ${created.length} DOC parking sites`, 'success');
  }

  /* ── Helpers ─────────────────────────────────────────────────── */
  const LAYER_COLORS = [
    '#0ea5e9','#f97316','#9b59b6','#eab308',
    '#22c55e','#ef4444','#ec4899','#14b8a6',
  ];
  let _colorIdx = 0;
  function _randomColor() {
    return LAYER_COLORS[_colorIdx++ % LAYER_COLORS.length];
  }

  function _escHtml(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ── Wire Add Layer button ───────────────────────────────────── */
  document.getElementById('btn-add-layer').addEventListener('click', async () => {
    const name = prompt('Layer name:');
    if (!name?.trim()) return;
    try {
      await createLayer(name.trim());
      UI.toast(`Layer "${name}" created`, 'success');
    } catch (e) {
      UI.toast('Could not create layer: ' + e.message, 'error');
    }
  });

  /* ── Wire AI layer button ────────────────────────────────────── */
  document.getElementById('btn-ai-layer').addEventListener('click', () => {
    UI.closeDrawer('drawer-layers');
    UI.openDrawer('drawer-ai');
  });

  return {
    init,
    all,
    get,
    masterID,
    todayID,
    isVisible,
    createLayer,
    renameLayer,
    deleteLayer,
    toggleVisibility,
    render,
    updateCount,
    openLayerPicker,
    generateAutoLayers,
  };
})();

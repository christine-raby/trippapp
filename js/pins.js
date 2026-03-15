/**
 * pins.js — Pin creation, marker rendering, category icons,
 *            pin detail popup, and address/phone lookup.
 */

const Pins = (() => {
  /* ── Category definitions ───────────────────────────────────── */
  const CATEGORIES = {
    beach:       { label: 'Beach',         emoji: '🏖',  color: '#0ea5e9' },
    restaurant:  { label: 'Restaurant',    emoji: '🍴',  color: '#f97316' },
    hotel:       { label: 'Hotel',         emoji: '🏨',  color: '#9b59b6' },
    activity:    { label: 'Activity',      emoji: '⭐',  color: '#eab308' },
    rest_stop:   { label: 'Rest Stop',     emoji: '☕',  color: '#78350f' },
    doc:         { label: 'DOC Site',      emoji: '🌿',  color: '#22c55e' },
    parking:     { label: 'Parking',       emoji: '🅿',  color: '#64748b' },
    custom:      { label: 'Custom',        emoji: '📍',  color: '#ec4899' },
  };

  /* ── State ──────────────────────────────────────────────────── */
  let _pins = [];            // [{ ...db fields, marker, layerIds[] }]
  let _map  = null;
  let _userLocation = null;
  let _activePinId  = null;  // currently shown in detail drawer
  let _pendingLatLng = null; // for new-pin long press
  let _selectedCategory = 'custom';

  // Notes save debounce timer
  let _notesSaveTimer = null;

  /* ── Init ───────────────────────────────────────────────────── */
  async function init(map) {
    _map = map;
    _buildCategoryPicker();

    try {
      if (DB.isReady()) {
        const rows = await DB.getPins();
        _pins = rows.map(r => ({
          ...r,
          layerIds: r.pin_layers?.map(x => x.layer_id) || [],
          marker: null,
        }));
        Offline.cachePins(_pins);
      } else {
        throw new Error('DB not ready');
      }
    } catch {
      _pins = Offline.getCachedPins().map(r => ({ ...r, marker: null }));
    }

    _pins.forEach(pin => _addMarker(pin));
    _wireNewPinFlow();
    _wirePinDetailPanel();
    return _pins;
  }

  /* ── Expose all pins ─────────────────────────────────────────── */
  function all() { return _pins; }

  function get(id) { return _pins.find(p => p.id === id); }

  /* ── Category helpers ────────────────────────────────────────── */
  function getCategoryInfo(category) {
    return CATEGORIES[category] || CATEGORIES.custom;
  }

  function allCategories() { return CATEGORIES; }

  /* ── Create a new pin ────────────────────────────────────────── */
  async function createPin({ lat, lng, category = 'custom', name = '', layerId }) {
    const cat = getCategoryInfo(category);
    const pinName = name.trim() || `${cat.label} pin`;

    const pin = await DB.createPin({ name: pinName, category, lat, lng });
    pin.layerIds = [];
    pin.marker = null;

    // Always assign to Master layer
    const masterId = Layers.masterID();
    if (masterId) {
      await DB.assignPinToLayer(pin.id, masterId);
      pin.layerIds.push(masterId);
    }

    // Also assign to given layer if specified
    if (layerId && layerId !== masterId) {
      await DB.assignPinToLayer(pin.id, layerId);
      pin.layerIds.push(layerId);
    }

    _pins.push(pin);
    _addMarker(pin);
    Offline.cachePins(_pins);

    // Update layer counts
    pin.layerIds.forEach(lid => {
      const count = _pins.filter(p => p.layerIds.includes(lid)).length;
      Layers.updateCount(lid, count);
    });

    return pin;
  }

  /* ── Delete a pin ────────────────────────────────────────────── */
  async function deletePin(id) {
    const pin = get(id);
    if (!pin) return;
    await DB.deletePin(id);
    if (pin.marker) pin.marker.setMap(null);
    _pins = _pins.filter(p => p.id !== id);
    Offline.cachePins(_pins);
    UI.closeDrawer('drawer-pin-detail');
    UI.toast('Pin deleted', 'success');
  }

  /* ── Save notes ──────────────────────────────────────────────── */
  async function saveNotes(id, notes) {
    const pin = get(id);
    if (!pin) return;
    pin.notes = notes;
    await DB.updatePin(id, { notes });
    Offline.cachePins(_pins);
  }

  /* ── Add Google Maps marker ──────────────────────────────────── */
  function _addMarker(pin) {
    if (!_map) return;
    const cat = getCategoryInfo(pin.category);

    const marker = new google.maps.Marker({
      position: { lat: pin.lat, lng: pin.lng },
      map: _map,
      title: pin.name,
      icon: _markerIcon(cat.emoji, cat.color),
      optimized: false,
    });

    marker.addListener('click', () => openPinDetail(pin.id));

    // Long-press on marker
    UI.onLongPress(marker.getDiv?.() || document.createElement('div'), () => {
      _openPinContextMenu(pin.id);
    });

    // Long-press via google maps — use touchstart duration trick
    let _longPressTimer = null;
    marker.addListener('mousedown', () => {
      _longPressTimer = setTimeout(() => _openPinContextMenu(pin.id), 600);
    });
    marker.addListener('mouseup', () => clearTimeout(_longPressTimer));
    marker.addListener('dragstart', () => clearTimeout(_longPressTimer));

    pin.marker = marker;
  }

  /* ── SVG marker icon ─────────────────────────────────────────── */
  function _markerIcon(emoji, color) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44">
        <path d="M18 0C8 0 0 8 0 18c0 13 18 26 18 26S36 31 36 18C36 8 28 0 18 0z"
              fill="${color}" stroke="white" stroke-width="2"/>
        <text x="18" y="24" font-size="14" text-anchor="middle" dominant-baseline="middle"
              style="font-family:sans-serif">${emoji}</text>
      </svg>`;
    return {
      url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new google.maps.Size(36, 44),
      anchor: new google.maps.Point(18, 44),
    };
  }

  /* ── Refresh marker visibility based on layer state ─────────── */
  function refreshVisibility() {
    _pins.forEach(pin => {
      if (!pin.marker) return;
      // Master layer overrides — if master is visible, show all
      const masterVisible = Layers.isVisible(Layers.masterID());
      if (masterVisible) {
        pin.marker.setMap(_map);
        return;
      }
      // Otherwise show if any of pin's layers are visible
      const visible = pin.layerIds.some(lid => Layers.isVisible(lid));
      pin.marker.setMap(visible ? _map : null);
    });
  }

  /* ── Open pin detail drawer ──────────────────────────────────── */
  async function openPinDetail(pinId) {
    const pin = get(pinId);
    if (!pin) return;
    _activePinId = pinId;

    const cat = getCategoryInfo(pin.category);
    UI.setText('pin-detail-name', pin.name);
    UI.setText('pin-detail-icon', cat.emoji);
    UI.setText('pin-detail-address', pin.address || 'Fetching…');
    UI.setText('pin-detail-phone', pin.phone || '—');
    UI.setText('pin-detail-distance', '—');

    const textarea = document.getElementById('pin-notes');
    if (textarea) textarea.value = pin.notes || '';

    // Layer tags
    const tagsEl = document.getElementById('pin-detail-layer-tags');
    if (tagsEl) {
      tagsEl.innerHTML = pin.layerIds.map(lid => {
        const l = Layers.get(lid);
        return l ? `<span class="layer-tag" style="border-color:${l.color}">${l.name}</span>` : '';
      }).join('');
    }

    UI.openDrawer('drawer-pin-detail');

    // Async: fetch address, phone, distance
    if (!pin.address) {
      _fetchAddressAndPhone(pin).then(({ address, phone }) => {
        if (_activePinId !== pinId) return;
        UI.setText('pin-detail-address', address || 'Unknown address');
        UI.setText('pin-detail-phone', phone || '—');
      });
    }

    if (_userLocation) {
      _calcDistanceFromUser(pin, _userLocation);
    }
  }

  /* ── Fetch address + phone via Geocoding & Places ───────────── */
  async function _fetchAddressAndPhone(pin) {
    try {
      const geocoder = new google.maps.Geocoder();
      const { results } = await geocoder.geocode({
        location: { lat: pin.lat, lng: pin.lng },
      });

      let address = null;
      let phone   = null;

      if (results?.length) {
        address = results[0].formatted_address;
        pin.address = address;
      }

      // Try Places for phone number (if there's a nearby business)
      try {
        const service = new google.maps.places.PlacesService(_map);
        const nearbyReq = {
          location: new google.maps.LatLng(pin.lat, pin.lng),
          radius: 50,
          type: ['establishment'],
        };

        await new Promise(resolve => {
          service.nearbySearch(nearbyReq, (results, status) => {
            if (status === google.maps.places.PlacesServiceStatus.OK && results?.length) {
              const placeId = results[0].place_id;
              service.getDetails({ placeId, fields: ['formatted_phone_number'] }, (place, s) => {
                if (s === google.maps.places.PlacesServiceStatus.OK && place?.formatted_phone_number) {
                  phone = place.formatted_phone_number;
                  pin.phone = phone;
                }
                resolve();
              });
            } else {
              resolve();
            }
          });
        });
      } catch { /* Places lookup optional */ }

      // Persist to DB
      await DB.updatePin(pin.id, { address, phone }).catch(() => {});
      Offline.cachePins(_pins);

      return { address, phone };
    } catch (e) {
      console.warn('[Pins] Address fetch failed:', e);
      return { address: null, phone: null };
    }
  }

  /* ── Calculate driving distance from user ────────────────────── */
  async function _calcDistanceFromUser(pin, userLatLng) {
    try {
      const service = new google.maps.DistanceMatrixService();
      service.getDistanceMatrix({
        origins: [userLatLng],
        destinations: [{ lat: pin.lat, lng: pin.lng }],
        travelMode: google.maps.TravelMode.DRIVING,
      }, (response, status) => {
        if (status !== 'OK') return;
        const el = response.rows[0]?.elements[0];
        if (el?.status === 'OK') {
          const text = `${el.distance.text} · ${el.duration.text} drive`;
          UI.setText('pin-detail-distance', text);
        }
      });
    } catch { /* non-critical */ }
  }

  /* ── Set user location (called from app.js on geolocation) ──── */
  function setUserLocation(latLng) {
    _userLocation = latLng;
  }

  /* ── Pin context menu (long-press on marker) ─────────────────── */
  let _contextPinId = null;

  function _openPinContextMenu(pinId) {
    _contextPinId = pinId;
    UI.showContextMenu('pin-context-menu');
  }

  document.getElementById('ctx-move').addEventListener('click', () => {
    UI.hideContextMenu('pin-context-menu');
    const pin = get(_contextPinId);
    if (!pin) return;
    Layers.openLayerPicker('Move to layer', null, async (toLayerId) => {
      try {
        // Move from first non-master layer
        const fromLayerId = pin.layerIds.find(id => id !== Layers.masterID());
        if (fromLayerId) {
          await DB.movePinToLayer(pin.id, fromLayerId, toLayerId);
          pin.layerIds = pin.layerIds.filter(id => id !== fromLayerId);
          if (!pin.layerIds.includes(toLayerId)) pin.layerIds.push(toLayerId);
        } else {
          await DB.assignPinToLayer(pin.id, toLayerId);
          if (!pin.layerIds.includes(toLayerId)) pin.layerIds.push(toLayerId);
        }
        Offline.cachePins(_pins);
        UI.toast('Pin moved', 'success');
      } catch (e) {
        UI.toast('Error: ' + e.message, 'error');
      }
    });
  });

  document.getElementById('ctx-duplicate').addEventListener('click', () => {
    UI.hideContextMenu('pin-context-menu');
    const pin = get(_contextPinId);
    if (!pin) return;
    Layers.openLayerPicker('Duplicate to layer', null, async (toLayerId) => {
      try {
        await DB.assignPinToLayer(pin.id, toLayerId);
        if (!pin.layerIds.includes(toLayerId)) pin.layerIds.push(toLayerId);
        Offline.cachePins(_pins);
        UI.toast('Pin duplicated to layer', 'success');
      } catch (e) {
        UI.toast('Error: ' + e.message, 'error');
      }
    });
  });

  document.getElementById('ctx-delete').addEventListener('click', () => {
    UI.hideContextMenu('pin-context-menu');
    if (!_contextPinId) return;
    const pin = get(_contextPinId);
    if (!pin) return;
    if (!confirm(`Delete "${pin.name}"?`)) return;
    deletePin(_contextPinId);
  });

  document.getElementById('ctx-cancel').addEventListener('click', () => {
    UI.hideContextMenu('pin-context-menu');
  });

  /* ── New pin long-press flow ─────────────────────────────────── */
  function _wireNewPinFlow() {
    // Category picker in add-pin menu
    _buildCategoryPicker();

    document.getElementById('add-pin-confirm').addEventListener('click', async () => {
      if (!_pendingLatLng) return;
      const name = document.getElementById('add-pin-name').value.trim();
      UI.hideAllContextMenus();
      UI.hideContextMenu('add-pin-menu');
      document.getElementById('add-pin-menu').classList.add('hidden');

      try {
        const pin = await createPin({
          lat: _pendingLatLng.lat(),
          lng: _pendingLatLng.lng(),
          category: _selectedCategory,
          name,
        });
        UI.toast(`Pin "${pin.name}" added`, 'success');
        openPinDetail(pin.id);
      } catch (e) {
        UI.toast('Could not add pin: ' + e.message, 'error');
      }
    });

    document.getElementById('add-pin-close').addEventListener('click', () => {
      document.getElementById('add-pin-menu').classList.add('hidden');
      _pendingLatLng = null;
    });
  }

  function showNewPinMenu(latLng) {
    _pendingLatLng = latLng;
    _selectedCategory = 'custom';
    document.getElementById('add-pin-name').value = '';
    document.getElementById('add-pin-coords').textContent =
      `${latLng.lat().toFixed(5)}, ${latLng.lng().toFixed(5)}`;

    // Reset category selection
    document.querySelectorAll('.category-chip').forEach(c => c.classList.remove('active'));
    const customChip = document.querySelector('[data-cat="custom"]');
    if (customChip) customChip.classList.add('active');

    document.getElementById('add-pin-menu').classList.remove('hidden');
  }

  function _buildCategoryPicker() {
    const grid = document.getElementById('category-picker');
    if (!grid || grid.childElementCount) return; // already built

    Object.entries(CATEGORIES).forEach(([key, cat]) => {
      const chip = document.createElement('button');
      chip.className = `category-chip${key === 'custom' ? ' active' : ''}`;
      chip.dataset.cat = key;
      chip.innerHTML = `<span class="cat-emoji">${cat.emoji}</span><span>${cat.label}</span>`;
      chip.style.color = cat.color;
      chip.addEventListener('click', () => {
        _selectedCategory = key;
        document.querySelectorAll('.category-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
      });
      grid.appendChild(chip);
    });
  }

  /* ── Wire pin detail panel buttons ──────────────────────────── */
  function _wirePinDetailPanel() {
    // Navigate button
    document.getElementById('btn-navigate').addEventListener('click', () => {
      const pin = get(_activePinId);
      if (!pin) return;
      const url = `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}&travelmode=driving`;
      window.open(url, '_blank');
    });

    // Save notes
    document.getElementById('btn-save-notes').addEventListener('click', async () => {
      const pin = get(_activePinId);
      if (!pin) return;
      const notes = document.getElementById('pin-notes').value;
      try {
        await saveNotes(pin.id, notes);
        UI.toast('Notes saved', 'success');
      } catch {
        UI.toast('Could not save notes', 'error');
      }
    });

    // Add to distance tool
    document.getElementById('btn-add-to-distance').addEventListener('click', () => {
      const pin = get(_activePinId);
      if (!pin) return;
      Distance.addPin(pin);
      UI.closeDrawer('drawer-pin-detail');
      UI.openDrawer('drawer-distance');
    });
  }

  /* ── Add pins from external data (import / AI) ───────────────── */
  async function addPinsToLayer(pinDataArray, layerId) {
    const created = await DB.bulkInsertPins(pinDataArray);
    const masterId = Layers.masterID();

    const allIds = created.map(p => p.id);
    if (masterId) await DB.bulkAssignPinsToLayer(allIds, masterId);
    await DB.bulkAssignPinsToLayer(allIds, layerId);

    created.forEach(pin => {
      pin.layerIds = [masterId, layerId].filter(Boolean);
      pin.marker   = null;
      _pins.push(pin);
      _addMarker(pin);
    });

    Offline.cachePins(_pins);
    return created;
  }

  return {
    init,
    all,
    get,
    getCategoryInfo,
    allCategories,
    createPin,
    deletePin,
    saveNotes,
    openPinDetail,
    setUserLocation,
    refreshVisibility,
    showNewPinMenu,
    addPinsToLayer,
  };
})();

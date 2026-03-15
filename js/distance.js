/**
 * distance.js — Multi-pin distance tool.
 *
 * Allows the user to select 2+ pins, then computes driving time/distance
 * between them (and from current location) using the Directions API.
 * All calculation happens inside the app — Google Maps only opens on "Navigate".
 */

const Distance = (() => {
  let _selectedPins = [];   // array of pin objects
  let _selectMode   = false;
  let _userLocation = null;

  /* ── Init ───────────────────────────────────────────────────── */
  function init() {
    _wireUI();
  }

  /* ── Set user location ───────────────────────────────────────── */
  function setUserLocation(latLng) {
    _userLocation = latLng;
  }

  /* ── Add a pin to the selection ──────────────────────────────── */
  function addPin(pin) {
    if (_selectedPins.find(p => p.id === pin.id)) return;
    _selectedPins.push(pin);
    _renderSelectedPins();
  }

  function removePin(pinId) {
    _selectedPins = _selectedPins.filter(p => p.id !== pinId);
    _renderSelectedPins();
  }

  function clearSelection() {
    _selectedPins = [];
    _renderSelectedPins();
    document.getElementById('distance-results').classList.add('hidden');
  }

  function isSelectMode() { return _selectMode; }

  /* ── Render the selected pins list ──────────────────────────── */
  function _renderSelectedPins() {
    const list = document.getElementById('distance-selected-pins');
    if (!list) return;

    list.innerHTML = '';

    if (!_selectedPins.length) {
      list.innerHTML = '<p class="drawer-hint">No pins selected yet. Tap a pin on the map, then "Add to distance tool".</p>';
      return;
    }

    _selectedPins.forEach(pin => {
      const cat = Pins.getCategoryInfo(pin.category);
      const item = document.createElement('div');
      item.className = 'distance-pin-item';
      item.innerHTML = `
        <span class="pin-cat-icon">${cat.emoji}</span>
        <span class="pin-name">${_esc(pin.name)}</span>
        <button class="remove-btn" data-pin="${pin.id}" title="Remove">✕</button>
      `;
      item.querySelector('.remove-btn').addEventListener('click', () => removePin(pin.id));
      list.appendChild(item);
    });
  }

  /* ── Calculate distances ─────────────────────────────────────── */
  async function calculate() {
    if (_selectedPins.length < 1) {
      UI.toast('Select at least one pin first', 'warning');
      return;
    }

    const resultsEl = document.getElementById('distance-results');
    resultsEl.innerHTML = '<div class="ai-loading"><div class="spinner"></div><span>Calculating…</span></div>';
    resultsEl.classList.remove('hidden');

    try {
      const results = [];

      // Distance from user to each pin
      if (_userLocation) {
        for (const pin of _selectedPins) {
          const leg = await _getDrivingInfo(
            _userLocation,
            new google.maps.LatLng(pin.lat, pin.lng)
          );
          results.push({
            type: 'from_user',
            fromLabel: 'Your location',
            toPin: pin,
            ...leg,
          });
        }
      }

      // Distance between sequential pins (if 2+)
      for (let i = 0; i < _selectedPins.length - 1; i++) {
        const from = _selectedPins[i];
        const to   = _selectedPins[i + 1];
        const leg  = await _getDrivingInfo(
          new google.maps.LatLng(from.lat, from.lng),
          new google.maps.LatLng(to.lat, to.lng)
        );
        results.push({
          type: 'between_pins',
          fromPin: from,
          toPin: to,
          ...leg,
        });
      }

      _renderResults(results);
    } catch (e) {
      resultsEl.innerHTML = `<div class="import-result error">Error: ${_esc(e.message)}</div>`;
    }
  }

  /* ── Directions API single leg ───────────────────────────────── */
  function _getDrivingInfo(origin, destination) {
    return new Promise((resolve, reject) => {
      const service = new google.maps.DirectionsService();
      service.route(
        {
          origin,
          destination,
          travelMode: google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (status === 'OK') {
            const leg = result.routes[0].legs[0];
            resolve({
              distance: leg.distance.text,
              duration: leg.duration.text,
              distanceM: leg.distance.value,
              durationS: leg.duration.value,
            });
          } else {
            resolve({ distance: 'N/A', duration: 'N/A', distanceM: 0, durationS: 0 });
          }
        }
      );
    });
  }

  /* ── Render results ──────────────────────────────────────────── */
  function _renderResults(results) {
    const el = document.getElementById('distance-results');
    el.innerHTML = '';

    results.forEach(r => {
      const card = document.createElement('div');
      card.className = 'distance-card';

      const fromLabel = r.type === 'from_user'
        ? '📍 Your location'
        : `${Pins.getCategoryInfo(r.fromPin.category).emoji} ${_esc(r.fromPin.name)}`;
      const toLabel = `${Pins.getCategoryInfo(r.toPin.category).emoji} ${_esc(r.toPin.name)}`;

      card.innerHTML = `
        <div class="distance-card-header">
          <div>
            <div class="distance-leg">
              <span class="distance-leg-icon">🚗</span>
              <span>${fromLabel} → ${toLabel}</span>
            </div>
            <div class="distance-value">${_esc(r.distance)}</div>
            <div class="distance-sub">${_esc(r.duration)}</div>
          </div>
          <button class="btn-navigate" style="width:auto;padding:10px 16px"
                  data-lat="${r.toPin.lat}" data-lng="${r.toPin.lng}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px">
              <polygon points="3 11 22 2 13 21 11 13 3 11"/>
            </svg>
            Navigate
          </button>
        </div>
      `;

      card.querySelector('.btn-navigate').addEventListener('click', (e) => {
        const lat = e.currentTarget.dataset.lat;
        const lng = e.currentTarget.dataset.lng;
        const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
        window.open(url, '_blank');
      });

      el.appendChild(card);
    });
  }

  /* ── Wire UI ─────────────────────────────────────────────────── */
  function _wireUI() {
    document.getElementById('btn-calculate-distance').addEventListener('click', calculate);

    document.getElementById('btn-clear-selection').addEventListener('click', clearSelection);

    // Select mode toggle (not strictly needed — we use "Add to distance tool" from pin detail)
    const toggle = document.getElementById('distance-mode-toggle');
    if (toggle) {
      toggle.addEventListener('change', () => {
        _selectMode = toggle.checked;
        UI.toast(_selectMode ? 'Select mode on — tap pins' : 'Select mode off', 'info', 1500);
      });
    }
  }

  function _esc(str) {
    return String(str || '')
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  return {
    init,
    addPin,
    removePin,
    clearSelection,
    calculate,
    setUserLocation,
    isSelectMode,
  };
})();

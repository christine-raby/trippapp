/**
 * offline.js — Service worker registration, localStorage caching of pin/layer
 *              data, and offline/online banner management.
 */

const Offline = (() => {
  const LS_PINS   = 'nztrip_pins';
  const LS_LAYERS = 'nztrip_layers';
  const banner = document.getElementById('offline-banner');

  /* ── Service worker registration ────────────────────────────── */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js')
      .then(reg => {
        console.log('[SW] Registered:', reg.scope);

        // Prompt for update when a new SW is waiting
        reg.addEventListener('updatefound', () => {
          const newSW = reg.installing;
          newSW.addEventListener('statechange', () => {
            if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
              // New version available — silently activate for a personal app
              newSW.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(err => console.warn('[SW] Registration failed:', err));
  }

  /* ── Online / offline detection ─────────────────────────────── */
  function updateBanner() {
    if (navigator.onLine) {
      banner.classList.add('hidden');
    } else {
      banner.classList.remove('hidden');
    }
  }

  window.addEventListener('online',  updateBanner);
  window.addEventListener('offline', updateBanner);

  /* ── LocalStorage cache helpers ─────────────────────────────── */
  function cachePins(pins) {
    try {
      localStorage.setItem(LS_PINS, JSON.stringify(pins));
    } catch (e) {
      console.warn('[Offline] Could not cache pins:', e);
    }
  }

  function cacheLayers(layers) {
    try {
      localStorage.setItem(LS_LAYERS, JSON.stringify(layers));
    } catch (e) {
      console.warn('[Offline] Could not cache layers:', e);
    }
  }

  function getCachedPins() {
    try {
      return JSON.parse(localStorage.getItem(LS_PINS)) || [];
    } catch {
      return [];
    }
  }

  function getCachedLayers() {
    try {
      return JSON.parse(localStorage.getItem(LS_LAYERS)) || [];
    } catch {
      return [];
    }
  }

  function hasCache() {
    return !!(localStorage.getItem(LS_PINS) || localStorage.getItem(LS_LAYERS));
  }

  /* ── Flag for auto-layer generation ─────────────────────────── */
  const AUTO_LAYER_FLAG = 'nztrip_autolayers_done';

  function isAutoLayersDone() {
    return localStorage.getItem(AUTO_LAYER_FLAG) === '1';
  }

  function markAutoLayersDone() {
    localStorage.setItem(AUTO_LAYER_FLAG, '1');
  }

  /* ── Init ─────────────────────────────────────────────────────── */
  function init() {
    registerSW();
    updateBanner();
  }

  return {
    init,
    cachePins,
    cacheLayers,
    getCachedPins,
    getCachedLayers,
    hasCache,
    isAutoLayersDone,
    markAutoLayersDone,
    isOnline: () => navigator.onLine,
  };
})();

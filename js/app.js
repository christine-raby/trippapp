/**
 * app.js — Main application entry point.
 *
 * Boot sequence:
 *  1. Register service worker, check online state  (Offline.init)
 *  2. Init DB connection                           (DB.init)
 *  3. Wait for Google Maps to call initMap()
 *  4. Init map                                     (MapModule.init)
 *  5. Init layers (load from DB or cache)          (Layers.init)
 *  6. Init pins (load from DB or cache)            (Pins.init)
 *  7. Init distance tool                           (Distance.init)
 *  8. Init import                                  (Import.init)
 *  9. Init AI                                      (AI.init)
 * 10. Wire FABs and global events
 * 11. Get geolocation
 * 12. Auto-generate NZ layers (first run only)
 */

const App = (() => {
  let _ready = false;

  /* ── Called by Google Maps callback ─────────────────────────── */
  async function onMapsReady() {
    if (_ready) return;
    _ready = true;

    console.log('[App] Google Maps ready — booting app');

    try {
      // 1. Map
      const map = MapModule.init();

      // 2. Layers
      await Layers.init(() => Pins.refreshVisibility());

      // 3. Pins
      await Pins.init(map);

      // 4. Other modules
      Distance.init();
      Import.init();
      AI.init();

      // 5. Wire global UI
      _wireFABs();
      _wireLayersPanel();

      // 6. Geolocation
      _initGeolocation();

      // 7. Auto-generate layers (async, non-blocking)
      Layers.generateAutoLayers().catch(console.warn);

      // 8. Handle shortcut URL parameter (?open=layers)
      const params = new URLSearchParams(window.location.search);
      if (params.get('open') === 'layers') UI.openDrawer('drawer-layers');

      console.log('[App] Boot complete');
    } catch (err) {
      console.error('[App] Boot error:', err);
      UI.toast('App failed to load: ' + err.message, 'error', 6000);
    }
  }

  /* ── Wire floating action buttons ───────────────────────────── */
  function _wireFABs() {
    document.getElementById('btn-layers').addEventListener('click', () => {
      UI.openDrawer('drawer-layers');
    });

    document.getElementById('btn-distance').addEventListener('click', () => {
      UI.openDrawer('drawer-distance');
    });

    document.getElementById('btn-import').addEventListener('click', () => {
      UI.openDrawer('drawer-import');
    });

    document.getElementById('btn-locate').addEventListener('click', () => {
      _goToUserLocation();
    });
  }

  /* ── Wire layers panel ───────────────────────────────────────── */
  function _wireLayersPanel() {
    // Refresh pin count badges when layers panel opens
    document.getElementById('btn-layers').addEventListener('click', () => {
      _refreshLayerCounts();
    });
  }

  function _refreshLayerCounts() {
    const pins = Pins.all();
    Layers.all().forEach(layer => {
      const count = pins.filter(p => p.layerIds?.includes(layer.id)).length;
      Layers.updateCount(layer.id, count);
    });
  }

  /* ── Geolocation ─────────────────────────────────────────────── */
  function _initGeolocation() {
    if (!navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latLng = new google.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
        MapModule.showUserLocation(pos.coords.latitude, pos.coords.longitude);
        Pins.setUserLocation(latLng);
        Distance.setUserLocation(latLng);
      },
      (err) => console.warn('[App] Geolocation denied:', err.message),
      { enableHighAccuracy: true, timeout: 10000 }
    );

    // Watch position for continuous updates
    navigator.geolocation.watchPosition(
      (pos) => {
        const latLng = new google.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
        MapModule.showUserLocation(pos.coords.latitude, pos.coords.longitude);
        Pins.setUserLocation(latLng);
        Distance.setUserLocation(latLng);
      },
      null,
      { enableHighAccuracy: true, maximumAge: 30000 }
    );
  }

  function _goToUserLocation() {
    if (!navigator.geolocation) {
      UI.toast('Location not available on this device', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        MapModule.panTo(pos.coords.latitude, pos.coords.longitude, 14);
        MapModule.showUserLocation(pos.coords.latitude, pos.coords.longitude);
      },
      () => UI.toast('Could not get location', 'warning')
    );
  }

  /* ── Boot on DOMContentLoaded (before Maps is ready) ────────── */
  document.addEventListener('DOMContentLoaded', () => {
    // Start offline support immediately (doesn't need Maps)
    Offline.init();
    DB.init();

    // Show a loading indicator if Maps takes a while
    const loadTimeout = setTimeout(() => {
      if (!_ready) {
        UI.toast('Loading map…', 'info', 5000);
      }
    }, 3000);

    // Clear it when app boots
    const origOnMapsReady = onMapsReady;
    App.onMapsReady = async function () {
      clearTimeout(loadTimeout);
      await origOnMapsReady();
    };
  });

  return { onMapsReady };
})();

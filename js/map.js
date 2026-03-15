/**
 * map.js — Google Maps initialisation, long-press-to-add-pin,
 *          and map utility helpers.
 */

const MapModule = (() => {
  let _map = null;
  let _userMarker = null;

  /* ── Init map ────────────────────────────────────────────────── */
  function init() {
    _map = new google.maps.Map(document.getElementById('map'), {
      center: CONFIG.MAP_CENTER,
      zoom:   CONFIG.MAP_ZOOM,
      mapTypeId: google.maps.MapTypeId.ROADMAP,

      // Hide default UI we don't need
      disableDefaultUI: true,
      zoomControl: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,

      // Show only what's useful
      gestureHandling: 'greedy', // single-finger pan on mobile

      // Dark-ish style to match the app theme
      styles: _mapStyles(),
    });

    _attachLongPress();
    return _map;
  }

  function getMap() { return _map; }

  /* ── Long-press on map → new pin ────────────────────────────── */
  function _attachLongPress() {
    let _timer = null;
    let _moved  = false;

    _map.addListener('mousedown', () => { _moved = false; });
    _map.addListener('drag',      () => { _moved = true; clearTimeout(_timer); });
    _map.addListener('zoom_changed', () => clearTimeout(_timer));

    // Touch-based long press
    const mapDiv = document.getElementById('map');

    let _touchTimer = null;
    let _touchStart = null;

    mapDiv.addEventListener('touchstart', (e) => {
      if (e.touches.length > 1) return; // ignore multi-touch
      _moved = false;
      _touchStart = e.touches[0];
      _touchTimer = setTimeout(() => {
        if (!_moved && _touchStart) {
          const latLng = _map.getProjection()?.fromPointToLatLng(
            new google.maps.Point(
              (_touchStart.clientX / window.innerWidth)  * _map.getDiv().offsetWidth,
              (_touchStart.clientY / window.innerHeight) * _map.getDiv().offsetHeight
            )
          );
          // Use pixelToLatLng via overlay
          _fromPixel(_touchStart.clientX, _touchStart.clientY);
        }
      }, 600);
    }, { passive: true });

    mapDiv.addEventListener('touchmove', () => {
      _moved = true;
      clearTimeout(_touchTimer);
      _touchTimer = null;
    }, { passive: true });

    mapDiv.addEventListener('touchend', () => {
      clearTimeout(_touchTimer);
      _touchTimer = null;
      _touchStart = null;
    }, { passive: true });

    // Mouse / desktop right-click fallback
    _map.addListener('rightclick', (e) => {
      Pins.showNewPinMenu(e.latLng);
    });

    // Desktop long press via mousedown + timeout
    let _mouseDownLatLng = null;
    _map.addListener('mousedown', (e) => {
      _moved = false;
      _mouseDownLatLng = e.latLng;
      _timer = setTimeout(() => {
        if (!_moved) Pins.showNewPinMenu(_mouseDownLatLng);
      }, 600);
    });
    _map.addListener('mouseup',  () => clearTimeout(_timer));
    _map.addListener('mousemove', () => { _moved = true; clearTimeout(_timer); });
  }

  /* ── Convert screen pixel to LatLng ─────────────────────────── */
  function _fromPixel(clientX, clientY) {
    const mapDiv = document.getElementById('map');
    const rect = mapDiv.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Use a temporary overlay to convert pixel → LatLng
    const overlay = new google.maps.OverlayView();
    overlay.draw = function () {};
    overlay.setMap(_map);

    // Need to wait one tick for the overlay to be attached
    setTimeout(() => {
      try {
        const proj = overlay.getProjection();
        if (proj) {
          const latLng = proj.fromContainerPixelToLatLng(new google.maps.Point(x, y));
          Pins.showNewPinMenu(latLng);
        }
      } catch { /* ignore */ } finally {
        overlay.setMap(null);
      }
    }, 50);
  }

  /* ── Animate map to a position ───────────────────────────────── */
  function panTo(lat, lng, zoom) {
    _map.panTo({ lat, lng });
    if (zoom !== undefined) _map.setZoom(zoom);
  }

  /* ── Show user location marker ───────────────────────────────── */
  function showUserLocation(lat, lng) {
    const pos = { lat, lng };

    if (_userMarker) {
      _userMarker.setPosition(pos);
    } else {
      _userMarker = new google.maps.Marker({
        position: pos,
        map: _map,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#0ea5e9',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
        title: 'Your location',
        zIndex: 1000,
      });
    }
  }

  /* ── Map style: subtle dark style ───────────────────────────── */
  function _mapStyles() {
    return [
      { elementType: 'geometry',        stylers: [{ color: '#1a2332' }] },
      { elementType: 'labels.text.fill',stylers: [{ color: '#8ec3b9' }] },
      { elementType: 'labels.text.stroke',stylers:[{ color: '#1a2332' }] },
      { featureType: 'road', elementType: 'geometry',
        stylers: [{ color: '#304550' }] },
      { featureType: 'road.highway', elementType: 'geometry',
        stylers: [{ color: '#3a5a6e' }] },
      { featureType: 'water', elementType: 'geometry',
        stylers: [{ color: '#0c2233' }] },
      { featureType: 'poi.park', elementType: 'geometry',
        stylers: [{ color: '#1a3a2a' }] },
      { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    ];
  }

  return {
    init,
    getMap,
    panTo,
    showUserLocation,
  };
})();

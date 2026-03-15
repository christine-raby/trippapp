/**
 * config.js — Read API keys from meta tags injected by Netlify at build time.
 *
 * Keys are stored in Netlify environment variables and substituted into
 * index.html via the build.sh script before deployment. They are NEVER
 * committed to the repository.
 */

(function () {
  function meta(name) {
    const el = document.querySelector(`meta[name="${name}"]`);
    return el ? el.content : '';
  }

  window.CONFIG = {
    GOOGLE_MAPS_KEY:    meta('gmaps-key'),
    SUPABASE_URL:       meta('supabase-url'),
    SUPABASE_ANON_KEY:  meta('supabase-anon'),
    ANTHROPIC_KEY:      meta('anthropic-key'),

    // New Zealand map defaults
    MAP_CENTER: { lat: -41.2865, lng: 174.7762 },
    MAP_ZOOM: 6,

    // Overpass API for auto-generated layers
    OVERPASS_URL: 'https://overpass-api.de/api/interpreter',

    // NZ bounding box for Overpass queries
    NZ_BBOX: '-47.5,166.2,-34.0,178.6',
  };

  // Inject Google Maps script tag dynamically using the key
  if (window.CONFIG.GOOGLE_MAPS_KEY && !window.CONFIG.GOOGLE_MAPS_KEY.startsWith('REPLACE')) {
    const script = document.getElementById('gmaps-script');
    if (script) {
      script.src = `https://maps.googleapis.com/maps/api/js?key=${window.CONFIG.GOOGLE_MAPS_KEY}&libraries=places,geometry&callback=initMap&loading=async`;
    }
  } else {
    console.warn('[Config] Google Maps API key not set — map will not load.');
  }
})();

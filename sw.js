/**
 * Service Worker — NZ Road Trip App
 * Caches app shell for offline use; syncs pin data to localStorage.
 */

const CACHE_VERSION = 'v1';
const SHELL_CACHE = `nztrip-shell-${CACHE_VERSION}`;
const TILES_CACHE = `nztrip-tiles-${CACHE_VERSION}`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/main.css',
  '/css/map.css',
  '/css/panels.css',
  '/css/mobile.css',
  '/js/config.js',
  '/js/ui.js',
  '/js/offline.js',
  '/js/database.js',
  '/js/layers.js',
  '/js/pins.js',
  '/js/distance.js',
  '/js/import.js',
  '/js/ai.js',
  '/js/app.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon.ico',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js',
];

// ── Install: pre-cache shell assets ──────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => {
      return Promise.allSettled(
        SHELL_ASSETS.map((url) =>
          cache.add(url).catch((err) => console.warn('[SW] Failed to cache:', url, err))
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// ── Activate: remove stale caches ────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('nztrip-') && k !== SHELL_CACHE && k !== TILES_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: route requests ─────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and chrome-extension requests
  if (request.method !== 'GET') return;
  if (url.protocol === 'chrome-extension:') return;

  // Google Maps tile requests — cache tiles for offline map viewing
  if (url.hostname.includes('maps.googleapis.com') && url.pathname.includes('/maps/vt')) {
    event.respondWith(cacheThenNetwork(request, TILES_CACHE, 200));
    return;
  }

  // Google Maps script/API — network first, no offline fallback
  if (url.hostname.includes('maps.googleapis.com') || url.hostname.includes('maps.gstatic.com')) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // Supabase API — network only (data fetched/cached by app via localStorage)
  if (url.hostname.includes('supabase.co')) {
    event.respondWith(fetch(request).catch(() => new Response('{"error":"offline"}', {
      headers: { 'Content-Type': 'application/json' }
    })));
    return;
  }

  // App shell — cache first
  event.respondWith(cacheFirst(request, SHELL_CACHE));
});

// ── Strategy: Cache first ─────────────────────────────────────────────────────
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline — resource not cached', { status: 503 });
  }
}

// ── Strategy: Network first ───────────────────────────────────────────────────
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response('Offline', { status: 503 });
  }
}

// ── Strategy: Cache tiles with max count eviction ────────────────────────────
async function cacheThenNetwork(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      // Evict oldest entries when cache gets too large
      const keys = await cache.keys();
      if (keys.length >= 500) {
        await cache.delete(keys[0]);
      }
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return cached || new Response('Tile not cached', { status: 503 });
  }
}

// ── Listen for skip-waiting message from app ─────────────────────────────────
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

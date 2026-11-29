/* BOUNTY — service worker (b184)
   Pages de l'app : réseau d'abord (toujours la dernière version), copie de secours si pas de connexion.
   Images des cartes : cache d'abord (ouverture plus rapide, consultation hors connexion).
   Les données Supabase (/rest/, /functions/) ne sont jamais mises en cache ici. */
const APP_CACHE = 'bounty-app-v1';
const IMG_CACHE = 'bounty-img-v1';
const IMG_MAX = 600;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icons/icon-192.png'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== APP_CACHE && k !== IMG_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trimImages() {
  const c = await caches.open(IMG_CACHE);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - IMG_MAX; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/\/rest\/v1\/|\/functions\/v1\/|\/auth\/v1\//.test(url.pathname)) return;

  // Navigation / app shell : réseau d'abord
  if (req.mode === 'navigate' || (url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname))) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(APP_CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Images (bucket Supabase card-images et autres images) : cache d'abord
  if (req.destination === 'image' || /\/storage\/v1\/object\/public\//.test(url.pathname)) {
    e.respondWith(
      caches.open(IMG_CACHE).then((c) => c.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()).then(trimImages).catch(() => {}); }
          return res;
        });
      }))
    );
  }
});

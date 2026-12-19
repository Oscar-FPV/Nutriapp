/* Nutri — service worker : l'app reste utilisable sans réseau (utile en magasin).
   Stratégie « stale-while-revalidate » : réponse immédiate depuis le cache,
   mise à jour en arrière-plan pour la prochaine ouverture.
   Après avoir modifié un fichier, incrémente CACHE pour forcer le rafraîchissement. */

const CACHE = 'nutri-v11';

const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './js/seed.js',
  './js/recipes.js',
  './js/store.js',
  './js/sync.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    // cache: 'reload' ignore le cache HTTP du navigateur : GitHub Pages y laisse les
    // fichiers 10 minutes, et une mise à jour s'installerait avec les anciens.
    caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  event.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});

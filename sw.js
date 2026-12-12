const CACHE_NAME = 'scriba-v11';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './js/main.js',
  './js/state.js',
  './js/storage.js',
  './js/text.js',
  './js/ui.js',
  './js/backup.js',
  './js/crypto.js',
  './js/privacy.js',
  './js/files.js',
  './js/backupfolder.js',
  './js/i18n.js',
  './js/lang/en.js',
  './js/panels.js',
  './js/find.js',
  './js/palette.js',
  './js/snippets.js',
  './js/extract.js',
  './js/extract-ui.js',
  './js/highlight.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  // Não ativa sozinho: o app avisa que há versão nova e o usuário escolhe quando atualizar
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// Remove caches de versões antigas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Stale-while-revalidate: responde do cache e atualiza em segundo plano
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);

      if (cached) return cached;
      const res = await network;
      if (res) return res;
      // Offline em navegação: devolve a página principal
      if (req.mode === 'navigate') return cache.match('./index.html');
      return new Response('', { status: 504, statusText: 'Offline' });
    })
  );
});

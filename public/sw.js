const VERSION = '__SW_VERSION__';
const SHELL = `sadyba-shell-${VERSION}`;
const ASSETS = `sadyba-assets-${VERSION}`;
const LIMIT = 120;

function strategyFor(urlString, method, mode, scopeUrl) {
  const url = new URL(urlString);
  const scope = new URL(scopeUrl);
  if (method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)
    || url.pathname === `${scope.pathname}sw.js`) return 'bypass';
  if (mode === 'navigate') return 'network-first';
  if (url.pathname.startsWith(`${scope.pathname}assets/`)) return 'cache-first';
  return /\.(svg|png|json|webmanifest|woff2)$/i.test(url.pathname) ? 'stale-while-revalidate' : 'bypass';
}

async function putAsset(request, response) {
  if (!response.ok) return;
  const cache = await caches.open(ASSETS);
  await cache.delete(request);
  await cache.put(request, response);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - LIMIT))) await cache.delete(key);
}
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await self.skipWaiting();
    try { await (await caches.open(SHELL)).add(new Request(self.registration.scope, { cache: 'no-store' })); }
    catch (error) { console.warn('Не вдалося кешувати оболонку:', error); }
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('sadyba-') && key !== SHELL && key !== ASSETS) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (event) => { if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting(); });
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const strategy = strategyFor(request.url, request.method, request.mode, self.registration.scope);
  if (strategy === 'bypass') return;
  if (strategy === 'network-first') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) await (await caches.open(SHELL)).put(self.registration.scope, response.clone());
        return response;
      } catch (error) {
        const cached = await (await caches.open(SHELL)).match(self.registration.scope);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }
  if (strategy === 'cache-first') {
    event.respondWith((async () => {
      const cached = await (await caches.open(ASSETS)).match(request);
      if (cached) return cached;
      const response = await fetch(request);
      await putAsset(request, response.clone());
      return response;
    })());
    return;
  }
  const update = fetch(request).then(async (response) => { await putAsset(request, response.clone()); return response; });
  event.respondWith((async () => (await (await caches.open(ASSETS)).match(request)) ?? update)());
  event.waitUntil(update.then(() => undefined).catch((error) => console.warn('Не вдалося оновити кеш:', error)));
});

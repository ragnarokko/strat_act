// Prima la rete (così gli aggiornamenti arrivano subito), poi la copia salvata se manca o è troppo lenta.
const CACHE = 'strat_act';
const FILE = ['./', 'index.html', 'style.css', 'app.js', 'dati.js', 'icona.svg', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE)));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const rete = fetch(e.request, { cache: 'no-cache' }).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  });
  e.waitUntil(rete.catch(() => {}));
  const attesa = new Promise((_, no) => setTimeout(no, 4000));
  e.respondWith(Promise.race([rete, attesa]).catch(async () => (await caches.match(e.request)) ?? rete));
});

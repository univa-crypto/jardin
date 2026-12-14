/* Sellbird Jardin : copie de l'application sur le PC pour travailler sans internet, et vérification des mises à jour.
   L'application est servie depuis la copie locale ; l'outil PDF téléchargé sur internet est gardé après le premier usage.
   Avec internet, la page demande s'il existe une nouvelle version : si oui, un bandeau propose de redémarrer. */
const APP_CACHE = 'sellbird-jardin-app';
const LIB_CACHE = 'sellbird-jardin-libs';
const APP_FILES = ['./', './index.html', './metier.js', './socle.js', './pdf.js', './ecrans.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const LIB_HOSTS = ['cdn.jsdelivr.net'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP_CACHE).then(c => c.addAll(APP_FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.endsWith('/donnees-disque.js')) return;   // les données : toujours en direct
  if (req.mode === 'navigate' && url.origin === location.origin) { e.respondWith(caches.match('./index.html').then(r => r || fetch(req))); return; }
  const lib = LIB_HOSTS.includes(url.hostname);
  if (url.origin === location.origin || lib) {
    e.respondWith(caches.match(req.url).then(r => r || (lib ? telechargerLib(req) : fetch(req))));
  }
});
async function verifierMaj() {
  const cache = await caches.open(APP_CACHE);
  let change = false;
  for (const f of APP_FILES.slice(1, 6)) {
    const res = await fetch(f, { cache: 'no-store' }); if (!res.ok) throw new Error('serveur');
    const neuf = await res.clone().text(), ancien = await cache.match(f).then(r => r && r.text());
    if (neuf !== ancien) { change = true; await cache.put(f, res); if (f === './index.html') await cache.put('./', await fetch(f, { cache: 'no-store' })); }
  }
  return change;
}
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'check') return;
  verifierMaj().then(n => e.source.postMessage({ type: n ? 'maj' : 'a-jour' })).catch(() => e.source.postMessage({ type: 'hors-ligne' }));
});

// bibliothèque sur internet : demandée en mode « cors » pour pouvoir vérifier qu'elle est bonne avant de la garder
// (un <script> la demanderait en mode « opaque », impossible à vérifier, donc jamais gardée hors ligne)
async function telechargerLib(req) {
  let res;
  try { res = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); } catch (e) { return fetch(req); }
  if (res.ok) { const copie = res.clone(); caches.open(LIB_CACHE).then(c => c.put(req.url, copie)); }
  return res;
}

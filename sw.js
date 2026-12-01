/* Kapásjelző – service worker
   Új verzió feltöltésekor írd át a VER értékét (pl. v2), így a telefonok frissítenek. */
const VER = 'kapasjelzo-app-v3';
const DATA = 'kapasjelzo-data';
const FONTS = 'kapasjelzo-fonts';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './icon-maskable-512.png', './apple-touch-icon.png', './favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('kapasjelzo-app-') && k !== VER).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.open-meteo.com') { e.respondWith(forecast(req)); return; }
  if (url.hostname === 'geocoding-api.open-meteo.com') return; // keresés: csak hálózatról
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req, FONTS)); return; }
  if (url.origin === self.location.origin) e.respondWith(shell(req, e));
});

/* Előrejelzés: mindig a friss adat az első; ha nincs internet, a legutóbb mentett jön
   (_savedAt mezővel, hogy az oldal ki tudja írni, mikori). */
async function forecast(req) {
  const c = await caches.open(DATA);
  try {
    const r = await fetch(req);
    if (r.ok) {
      try {
        const j = await r.clone().json();
        j._savedAt = Date.now();
        await c.put(req, new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/json' } }));
        const keys = await c.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - 8))) await c.delete(k);
      } catch (err) { /* mentés nem sikerült – nem gond */ }
    }
    return r;
  } catch (err) {
    const m = await c.match(req);
    if (m) return m;
    throw err;
  }
}

async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const m = await c.match(req);
  if (m) return m;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') c.put(req, r.clone());
  return r;
}

/* Alkalmazás fájljai: azonnal a tárolt változat, közben a háttérben frissít. */
async function shell(req, e) {
  const c = await caches.open(VER);
  const m = await c.match(req, { ignoreSearch: true });
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
  if (m) { e.waitUntil(net); return m; }
  const r = await net;
  if (r) return r;
  if (req.mode === 'navigate') { const idx = await c.match('./index.html'); if (idx) return idx; }
  return Response.error();
}

/* Service worker de la app de campo (v3.3): deja la app disponible SIN SEÑAL.
 * Estrategia: "red primero, con respaldo guardado".
 *  - Con señal buena: siempre se baja la versión más nueva y se guarda una copia.
 *  - Con señal mala o sin señal: si la red no responde en 3,5 segundos (o falla), se abre la copia guardada.
 * Así la app se actualiza sola y nunca deja de abrir en el campo.
 * Las llamadas al sistema (Google Apps Script) nunca pasan por acá.
 * Para forzar una actualización en todos los celulares, cambie el número de VERSION. */
const VERSION = 'campo-v3.3';
const BASICOS = ['./', './index.html', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const ESPERA_MS = 3500;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(BASICOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function guardado(r) {
  return caches.match(r, { ignoreSearch: true }).then(function (g) {
    return g || (r.mode === 'navigate' ? caches.match('./index.html') : undefined);
  });
}
function redPrimero(r) {
  return new Promise(function (resolve) {
    let listo = false;
    const dar = function (x) { if (!listo && x) { listo = true; resolve(x); } };
    const t = setTimeout(function () { guardado(r).then(dar); }, ESPERA_MS); // señal lenta: abrir lo guardado
    fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (resp) {
      clearTimeout(t);
      if (resp && resp.ok) {
        const copia = resp.clone();
        caches.open(VERSION).then(function (c) { c.put(r.url, copia); });
        dar(resp);
      } else guardado(r).then(function (g) { if (!listo) { listo = true; resolve(g || resp); } });
    }).catch(function () {
      clearTimeout(t);
      guardado(r).then(function (g) { if (!listo) { listo = true; resolve(g || Response.error()); } });
    });
  });
}
self.addEventListener('fetch', function (e) {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  e.respondWith(redPrimero(r));
});

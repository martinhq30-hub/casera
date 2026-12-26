// Guarda la app en el celular para que abra sin internet.
// Al cambiar cualquier archivo hay que subir VERSION.
const VERSION = 'casera-2';
const ARCHIVOS = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'fuentes/archivo.woff2',
  'js/app.js', 'js/calculos.js', 'js/db.js', 'js/ejemplo.js', 'iconos/icono-192.png', 'iconos/icono-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((claves) => Promise.all(
    claves.filter((k) => k.startsWith('casera-') && k !== VERSION).map((k) => caches.delete(k)))));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});

// Service worker de Saguaro Hexagonal: guarda el juego en el aparato para jugar contra bots sin internet.
// - La página (index.html) se pide primero a la red (así siempre llega la versión nueva) y, si no hay
//   red o tarda más de 4 s, se usa la copia guardada.
// - Módulos, estilos y arte: primero la copia guardada. Los módulos llevan ?v=<huella>, así que una versión
//   nueva tiene direcciones nuevas y nunca choca con lo viejo.
// - La lista y la versión las escribe herramientas/versionar.mjs (npm run versionar); cada versión usa su
//   propia caja y al activarse borra las anteriores.
// - Lo en línea (WebSocket del servidor de salas) no pasa por aquí.
/* versión:inicio (lo escribe herramientas/versionar.mjs) */
const VERSION = '90c0e1ea';
const ARCHIVOS = [
  "./",
  "web/estilos.css?v=a69c84d0",
  "motor/azar.js?v=a69c84d0",
  "motor/datos.js?v=a69c84d0",
  "motor/reglas.js?v=a69c84d0",
  "motor/sala.js?v=a69c84d0",
  "motor/tablero.js?v=a69c84d0",
  "motor/vista.js?v=a69c84d0",
  "web/app.js?v=a69c84d0",
  "web/chat.js?v=a69c84d0",
  "web/comentarios.js?v=a69c84d0",
  "web/dados.js?v=a69c84d0",
  "web/piezas.js?v=a69c84d0",
  "web/red.js?v=a69c84d0",
  "web/sonido.js?v=a69c84d0",
  "web/tablero-svg.js?v=a69c84d0",
  "web/textos.js?v=a69c84d0",
  "web/ui.js?v=a69c84d0",
  "ia/bots.js?v=a69c84d0",
  "ia/cartas.js?v=a69c84d0",
  "ia/diablo.js?v=a69c84d0",
  "ia/dificil.js?v=a69c84d0",
  "ia/evaluar.js?v=a69c84d0",
  "ia/medio.js?v=a69c84d0",
  "ia/mundo.js?v=a69c84d0",
  "ia/principiante.js?v=a69c84d0",
  "ia/valor.js?v=a69c84d0",
  "ia/worker.js?v=a69c84d0",
  "motor/azar.js",
  "motor/datos.js",
  "motor/reglas.js",
  "motor/sala.js",
  "motor/tablero.js",
  "motor/vista.js",
  "ia/bots.js",
  "ia/cartas.js",
  "ia/diablo.js",
  "ia/dificil.js",
  "ia/evaluar.js",
  "ia/medio.js",
  "ia/mundo.js",
  "ia/principiante.js",
  "ia/valor.js",
  "ia/worker.js",
  "manifest.webmanifest",
  "web/vendor/three.min.js",
  "arte/cartas/embargo.webp",
  "arte/cartas/gran-camino.webp",
  "arte/cartas/la-jauria.webp",
  "arte/cartas/monumento.webp",
  "arte/cartas/obra-publica.webp",
  "arte/cartas/perro-guardian.webp",
  "arte/cartas/reverso-desarrollo.svg",
  "arte/cartas/reverso-recurso.svg",
  "arte/cartas/tesoro.webp",
  "arte/icono/icono-180.png",
  "arte/icono/icono-192.png",
  "arte/icono/icono-512.png",
  "arte/icono/icono-mascara-192.png",
  "arte/icono/icono-mascara-512.png",
  "arte/icono/icono-mascara.svg",
  "arte/icono/icono.svg",
  "arte/terrenos/arcilla.webp",
  "arte/terrenos/desierto.webp",
  "arte/terrenos/heno.webp",
  "arte/terrenos/lana.webp",
  "arte/terrenos/madera.webp",
  "arte/terrenos/mineral.webp",
  "dise%C3%B1o/Carta%20de%20costos.png",
];
/* versión:fin */

const CAJA = `saguaro-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const caja = await caches.open(CAJA);
    // cache: 'reload' salta la caché del navegador (GitHub Pages guarda 10 min) para no guardar algo viejo
    await Promise.all(ARCHIVOS.map(async (url) => {
      const r = await fetch(new Request(url, { cache: 'reload' }));
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      await caja.put(url, r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nombre of await caches.keys()) if (nombre.startsWith('saguaro-') && nombre !== CAJA) await caches.delete(nombre);
    await self.clients.claim();
  })());
});

async function pagina(pedido) {
  const caja = await caches.open(CAJA);
  try {
    const r = await Promise.race([
      fetch(pedido, { cache: 'no-cache' }),
      new Promise((_, no) => setTimeout(() => no(new Error('lento')), 4000)),
    ]);
    if (r.ok) caja.put('./', r.clone());
    return r;
  } catch {
    return (await caja.match('./')) || Response.error();
  }
}

async function archivo(pedido) {
  const caja = await caches.open(CAJA);
  const guardado = await caja.match(pedido);
  if (guardado) return guardado;
  const r = await fetch(pedido);
  if (r.ok && r.type === 'basic') caja.put(pedido, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);
  if (url.origin !== location.origin) return;
  // version.json delata un index.html viejo: siempre a la red, nunca de la copia guardada
  if (url.pathname.endsWith('/version.json')) return;
  if (pedido.mode === 'navigate') {
    // solo la página del juego; prueba-motor.html y lo demás van directo a la red
    const ruta = url.pathname.slice(new URL(self.registration.scope).pathname.length);
    if (ruta === '' || ruta === 'index.html') e.respondWith(pagina(pedido));
    return;
  }
  e.respondWith(archivo(pedido));
});

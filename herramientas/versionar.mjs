// Pone en index.html un mapa de módulos con ?v=<huella> para que, al publicar una versión nueva,
// el navegador no use módulos viejos de su caché (GitHub Pages los guarda 10 minutos).
// También escribe en sw.js la versión y la lista de archivos que se guardan en el aparato para jugar sin internet.
// Uso: npm run versionar   (Claude lo corre antes de cada commit que toque la interfaz, el arte o el ícono)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const carpetas = ['motor', 'web', 'ia'];
const archivos = [];
for (const c of carpetas) {
  for (const f of readdirSync(join(raiz, c)).sort()) if (/\.(js|css)$/.test(f)) archivos.push(`${c}/${f}`);
}
const huella = createHash('sha1');
for (const f of archivos) huella.update(f).update(readFileSync(join(raiz, f)));
const v = huella.digest('hex').slice(0, 8);

const mapa = { imports: {} };
for (const f of archivos.filter((f) => f.endsWith('.js'))) mapa.imports[`./${f}`] = `./${f}?v=${v}`;
// Si el navegador guardó un index.html viejo, version.json (que se pide sin caché) lo delata y la página
// se recarga con ?v=<nueva> (otra dirección, así el navegador ya no usa la copia vieja).
const bloque = `<!-- versión:inicio (lo escribe herramientas/versionar.mjs) -->
<meta name="version" content="${v}">
<script>fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json()).then(({ v }) => { const u = new URL(location.href); if (v && v !== '${v}' && u.searchParams.get('v') !== v) { u.searchParams.set('v', v); location.replace(u); } }).catch(() => {});</script>
<link rel="stylesheet" href="web/estilos.css?v=${v}">
<script type="importmap">${JSON.stringify(mapa)}</script>
<!-- versión:fin -->`;

const ruta = join(raiz, 'index.html');
let html = readFileSync(ruta, 'utf8');
const re = /<!-- versión:inicio[\s\S]*?<!-- versión:fin -->/;
if (re.test(html)) html = html.replace(re, bloque);
else html = html.replace('<link rel="stylesheet" href="web/estilos.css">', bloque);
html = html.replace(/<script type="module" src="web\/app\.js(\?v=[0-9a-f]+)?"><\/script>/, `<script type="module" src="web/app.js?v=${v}"></script>`);
writeFileSync(ruta, html);
writeFileSync(join(raiz, 'version.json'), `${JSON.stringify({ v })}\n`);
console.log(`versión ${v} (${archivos.length} archivos)`);

// --- sw.js: lo que se guarda en el aparato (versión propia: cambia también si cambia el arte) ---
function todos(carpeta) {
  return readdirSync(join(raiz, carpeta)).sort().flatMap((f) => {
    const r = `${carpeta}/${f}`;
    return statSync(join(raiz, r)).isDirectory() ? todos(r) : [r];
  });
}
const extras = [
  'manifest.webmanifest',
  'web/vendor/three.min.js',
  ...todos('arte').filter((f) => /\.(webp|svg|png|mp3)$/.test(f)),
  'diseño/Carta de costos.png',
];
const huellaSW = createHash('sha1').update(v);
for (const f of extras) huellaSW.update(f).update(readFileSync(join(raiz, f)));
const vSW = huellaSW.digest('hex').slice(0, 8);
const lista = [
  './',
  `web/estilos.css?v=${v}`,
  ...archivos.filter((f) => f.endsWith('.js')).map((f) => `${f}?v=${v}`),
  // el Web Worker de los bots no usa el mapa de módulos: sus imports van sin ?v=
  ...archivos.filter((f) => /^(motor|ia)\/.*\.js$/.test(f)),
  ...extras.map((f) => encodeURI(f)),
];
const rutaSW = join(raiz, 'sw.js');
const bloqueSW = `/* versión:inicio (lo escribe herramientas/versionar.mjs) */
const VERSION = '${vSW}';
const ARCHIVOS = ${JSON.stringify(lista, null, 0).replace(/","/g, '",\n  "').replace('["', '[\n  "').replace('"]', '",\n]')};
/* versión:fin */`;
writeFileSync(rutaSW, readFileSync(rutaSW, 'utf8').replace(/\/\* versión:inicio[\s\S]*?\/\* versión:fin \*\//, bloqueSW));
console.log(`sw.js ${vSW} (${lista.length} archivos)`);

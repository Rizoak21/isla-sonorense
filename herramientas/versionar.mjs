// Pone en index.html un mapa de módulos con ?v=<huella> para que, al publicar una versión nueva,
// el navegador no use módulos viejos de su caché (GitHub Pages los guarda 10 minutos).
// Uso: npm run versionar   (Claude lo corre antes de cada commit que toque la interfaz)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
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

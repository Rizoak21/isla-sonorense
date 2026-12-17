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
const bloque = `<!-- versión:inicio (lo escribe herramientas/versionar.mjs) -->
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
console.log(`versión ${v} (${archivos.length} archivos)`);

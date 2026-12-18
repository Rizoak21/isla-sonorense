// Saca los PNG del ícono a partir de arte/icono/*.svg (los genera diseño/icono.py), con el Chrome de Playwright.
// Uso: node herramientas/iconos.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Playwright va instalado aparte (no es dependencia del juego)
const { chromium } = createRequire(import.meta.url)('playwright');

const carpeta = join(new URL('..', import.meta.url).pathname, 'arte', 'icono');
const salidas = [
  ['icono.svg', 'icono-512.png', 512],
  ['icono.svg', 'icono-192.png', 192],
  ['icono.svg', 'icono-180.png', 180],
  ['icono-mascara.svg', 'icono-mascara-512.png', 512],
  ['icono-mascara.svg', 'icono-mascara-192.png', 192],
];
const navegador = await chromium.launch();
const pagina = await navegador.newPage();
for (const [svg, png, lado] of salidas) {
  await pagina.setViewportSize({ width: lado, height: lado });
  const codigo = readFileSync(join(carpeta, svg), 'utf8').replace('width="512" height="512"', `width="${lado}" height="${lado}"`);
  await pagina.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${codigo}`);
  await pagina.screenshot({ path: join(carpeta, png), omitBackground: true });
  console.log(png);
}
await navegador.close();

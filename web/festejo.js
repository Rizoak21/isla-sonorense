// Festejo del final de la partida: letrero grande y fuegos artificiales dibujados en un canvas (todo propio).
// Si ganas tú: por montón, con saguaros y estrellas de luz, confeti y gran final; siguen detrás de los resultados.
// Si gana otro: unos cuantos cohetes con el color de quien ganó.
import { sonar } from './sonido.js';

const ORO = '#F7D35A', BLANCO = '#FFF6DC';
const FIESTA = ['#FF5A4D', '#FF9F2E', '#FFE24A', '#5BE36B', '#39D6E8', '#5B9BFF', '#C07BFF', '#FF6FB5'];
/** Segundos: `letrero` antes de pasar a los resultados; `lluvia` y `final` son [desde, hasta]; `cada`, entre cohetes. */
const PLAN = {
  mio: { letrero: 9, salva: 7, lluvia: [0.7, 6], cada: 0.17, final: [6.4, 8.4], cadaFinal: 0.065, colaHasta: 24, cadaCola: 0.42, confeti: 90 },
  otro: { letrero: 4.5, salva: 2, lluvia: [0.6, 3.4], cada: 0.4, final: null, colaHasta: 0, confeti: 0 },
};
const MAX_VIVOS = 34; // fuegos encendidos a la vez (la mitad si el aparato no alcanza)

let f = null; // festejo en curso

const azar = (a, b) => a + Math.random() * (b - a);
const uno = (l) => l[Math.floor(Math.random() * l.length)];

// ---------------------------------------------------------------- figuras: hacia dónde sale cada chispa (radio 1)

function esfera(n) {
  return Array.from({ length: n }, () => {
    const a = azar(0, Math.PI * 2), z = azar(-1, 1), r = Math.sqrt(1 - z * z) * azar(0.88, 1);
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}
const aro = (n, aplasta = 1, giro = 0) => Array.from({ length: n }, (_, i) => {
  const a = i / n * Math.PI * 2, x = Math.cos(a), y = Math.sin(a) * aplasta;
  return [x * Math.cos(giro) - y * Math.sin(giro), x * Math.sin(giro) + y * Math.cos(giro)];
});
/** Puntos parejos sobre una línea quebrada. */
function contorno(pts, n) {
  const tramos = pts.slice(1).map((p, i) => [pts[i], p, Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])]);
  const total = tramos.reduce((s, t) => s + t[2], 0);
  return Array.from({ length: n }, (_, i) => {
    let d = i / n * total;
    for (const [a, b, l] of tramos) { if (d <= l) return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]; d -= l; }
    return pts.at(-1);
  });
}
const estrella = (n) => contorno(Array.from({ length: 11 }, (_, i) => { const r = i % 2 ? 0.45 : 1, a = -Math.PI / 2 + i * Math.PI / 5; return [Math.cos(a) * r, Math.sin(a) * r]; }), n);
const hexagono = (n) => contorno(Array.from({ length: 7 }, (_, i) => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)]), n);
// silueta del saguaro: tronco y dos brazos
const SAGUARO = [[-0.17, 1], [-0.17, 0.36], [-0.5, 0.36], [-0.64, 0.22], [-0.64, -0.3], [-0.54, -0.41], [-0.42, -0.3], [-0.42, 0.1], [-0.17, 0.1],
  [-0.17, -0.82], [-0.1, -0.96], [0, -1], [0.1, -0.96], [0.17, -0.82], [0.17, -0.14], [0.42, -0.14], [0.42, -0.5], [0.54, -0.61], [0.64, -0.5], [0.64, -0.02], [0.5, 0.12], [0.17, 0.12], [0.17, 1]];

/** Un fuego: capas de chispas [figura, color], tamaño relativo, vida (s), caída, freno y largo de la estela (s). */
function receta(tipo, colores) {
  const c = uno(colores), c2 = uno(colores);
  switch (tipo) {
    case 'saguaro': return { capas: [[contorno(SAGUARO, 110), '#6BEB77'], [esfera(8).map(([x, y]) => [x * 0.16, y * 0.16 - 0.95]), '#FF8FC4']], radio: 1.15, vida: 2.6, cae: 0.05, freno: 3.4, estela: 0.035 };
    case 'estrella': return { capas: [[estrella(80), ORO], [estrella(40).map(([x, y]) => [x * 0.5, y * 0.5]), c]], radio: 1, vida: 2, cae: 0.08, freno: 3.2, estela: 0.05 };
    case 'hexagono': return { capas: [[hexagono(78), c], [hexagono(42).map(([x, y]) => [x * 0.55, y * 0.55]), ORO]], radio: 1, vida: 2, cae: 0.08, freno: 3.2, estela: 0.05 };
    case 'sauce': return { capas: [[esfera(70), ORO]], radio: 1.05, vida: 2.9, cae: 0.3, freno: 1.9, estela: 0.26 };
    case 'aro': return { capas: [[aro(44, azar(0.3, 0.6), azar(-0.6, 0.6)), c2], [esfera(46).map(([x, y]) => [x * 0.6, y * 0.6]), c]], radio: 1, vida: 1.8, cae: 0.14, freno: 2.8, estela: 0.09 };
    case 'chispas': return { capas: [[esfera(80), c], [esfera(40).map(([x, y]) => [x * 0.75, y * 0.75]), BLANCO]], radio: 0.95, vida: 2, cae: 0.16, freno: 2.8, estela: 0.05, parpadea: true };
    default: return { capas: [[esfera(80), c], [esfera(34).map(([x, y]) => [x * 0.5, y * 0.5]), c2]], radio: 1, vida: 1.9, cae: 0.18, freno: 2.6, estela: 0.1 };
  }
}
const TIPOS = { mio: ['peonia', 'peonia', 'sauce', 'sauce', 'aro', 'chispas', 'chispas', 'estrella', 'hexagono', 'saguaro'], otro: ['peonia', 'peonia', 'aro', 'chispas'] };

// ---------------------------------------------------------------- cohetes y dibujo

/** Sale un cohete. Con los resultados abiertos truenan más a los lados, donde se ven. */
function lanzar(tipo = null, x = null, y = null) {
  if (f.cohetes.length + f.fuegos.length >= (f.lento ? MAX_VIVOS / 2 : MAX_VIVOS)) return;
  const { w, h } = f;
  const lados = f.etapa === 'resultados' && Math.random() < 0.8;
  x ??= lados ? (Math.random() < 0.5 ? azar(0.03, 0.2) : azar(0.8, 0.97)) : azar(0.07, 0.93);
  y ??= f.etapa === 'resultados' ? azar(0.12, 0.7) : azar(0.12, 0.56);
  f.cohetes.push({ x0: (x + azar(-0.05, 0.05)) * w, x: x * w, y: y * h, t: 0, dura: azar(0.6, 0.85), tipo: tipo || uno(TIPOS[f.mio ? 'mio' : 'otro']) });
  if (Math.random() < 0.35) sonar('cohete', f.mio);
}

function tronar(c) {
  const r = receta(c.tipo, f.colores);
  const base = Math.min(f.h, f.w * 0.6) * azar(0.2, 0.32) * (f.mio ? 1 : 0.8);
  f.fuegos.push({ ...r, x: c.x, y: c.y, r: base * r.radio, t: 0 });
  // truenos seguidos se amontonan: a lo más uno cada 0.12 s
  if (f.t - f.ultimoTrueno > 0.12) { f.ultimoTrueno = f.t; sonar('trueno', f.mio, r.parpadea || c.tipo === 'sauce'); }
}

/** Resplandor suave de un color, dibujado una sola vez. */
const brillos = new Map();
function brillo(color) {
  if (!brillos.has(color)) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    d.addColorStop(0, color); d.addColorStop(1, `${color}00`);
    g.fillStyle = d; g.fillRect(0, 0, 128, 128);
    brillos.set(color, c);
  }
  return brillos.get(color);
}

/** Todas las chispas de una capa van en un solo trazo: aguanta cientos en el celular. */
function dibujarFuego(g, x) {
  const { t, vida } = x, resta = 1 - t / vida;
  if (t < 0.45) { // el resplandor del trueno, solo alrededor
    g.globalAlpha = 0.5 * (1 - t / 0.45);
    const R = x.r * 1.25;
    g.drawImage(brillo(x.capas[0][1]), x.x - R, x.y - R, R * 2, R * 2);
  }
  const t0 = Math.max(0, t - x.estela * (0.5 + resta));
  const d = 1 - Math.exp(-x.freno * t), d0 = 1 - Math.exp(-x.freno * t0);
  const y1 = x.y + x.cae * x.r * t * t, y0 = x.y + x.cae * x.r * t0 * t0;
  const alfa = Math.min(1, resta * 2.2), grueso = Math.max(1.3, f.h / 340);
  x.capas.forEach(([chispas, color]) => {
    g.beginPath();
    chispas.forEach(([cx, cy], i) => {
      if (x.parpadea && resta < 0.65 && (i + Math.floor(t * 14)) % 3) return;
      g.moveTo(x.x + cx * x.r * d0, y0 + cy * x.r * d0);
      g.lineTo(x.x + cx * x.r * d + 0.1, y1 + cy * x.r * d);
    });
    g.strokeStyle = color;
    g.globalAlpha = alfa * 0.32; g.lineWidth = grueso * 3.2; g.stroke();
    g.globalAlpha = alfa; g.lineWidth = grueso; g.stroke();
    if (resta > 0.6) { g.strokeStyle = BLANCO; g.globalAlpha = (resta - 0.6) * 1.8; g.lineWidth = grueso * 0.7; g.stroke(); }
  });
}

function dibujarCohete(g, c) {
  const sube = (t) => 1 - (1 - Math.max(0, t)) ** 2;
  const p = c.t / c.dura, a = sube(p), b = sube(p - 0.16);
  const en = (k) => [c.x0 + (c.x - c.x0) * k, f.h * 1.02 + (c.y - f.h * 1.02) * k];
  g.beginPath(); g.moveTo(...en(b)); g.lineTo(...en(a));
  g.strokeStyle = ORO;
  g.globalAlpha = 0.3; g.lineWidth = f.h / 110; g.stroke();
  g.globalAlpha = 0.95; g.lineWidth = Math.max(1.4, f.h / 330); g.stroke();
}

/** Confeti: papelitos de colores que caen girando. */
function dibujarConfeti(g, dt) {
  const sigue = f.t < f.plan.colaHasta - 5;
  g.globalAlpha = 1;
  for (const p of f.confeti) {
    p.y += p.v * dt * f.h; p.a += p.giro * dt;
    if (p.y > 1.05 * f.h) { if (!sigue) continue; p.y = -0.05 * f.h; p.x = Math.random() * f.w; }
    const l = p.l * f.h, x = p.x + Math.sin(p.a * 0.7) * l * 1.6;
    g.setTransform(f.escala * Math.cos(p.a), f.escala * Math.sin(p.a), -f.escala * Math.sin(p.a) * p.plano, f.escala * Math.cos(p.a) * p.plano, x * f.escala, p.y * f.escala);
    p.plano = Math.cos(p.a * 1.7 + p.fase);
    g.fillStyle = p.color;
    g.fillRect(-l / 2, -l / 3, l, l / 1.5);
  }
  g.setTransform(f.escala, 0, 0, f.escala, 0, 0);
}

/** Qué cohetes tocan en este momento, según el plan. */
function programar() {
  const { plan, t } = f;
  if (t < f.proximo) return;
  if (plan.final && t >= plan.final[0] && t < plan.final[1]) { f.proximo = t + plan.cadaFinal; return lanzar(); }
  if (t >= plan.lluvia[0] && t < plan.lluvia[1]) { f.proximo = t + plan.cada * azar(0.6, 1.4); return lanzar(); }
  if (t > plan.letrero - 0.5 && t < plan.colaHasta - 3) { f.proximo = t + plan.cadaCola * azar(0.5, 1.5); return lanzar(); }
}

function medir() {
  if (!f?.lienzo) return;
  const w = innerWidth, h = innerHeight;
  f.escala = f.lento ? 1 : Math.min(devicePixelRatio || 1, 1.5); // más nitidez no se nota y cuesta en el celular
  f.w = w; f.h = h;
  f.lienzo.width = Math.round(w * f.escala); f.lienzo.height = Math.round(h * f.escala);
}

function cuadro(ahora) {
  if (!f) return;
  // si el aparato va lento (menos de unos 30 cuadros por segundo), menos nitidez y menos fuegos a la vez
  if (f.antes && !f.lento) {
    f.ritmo = f.ritmo * 0.95 + Math.min(100, ahora - f.antes) * 0.05;
    if (f.ritmo > 34) { f.lento = true; medir(); }
  }
  const dt = Math.min(0.05, Math.max(0, (ahora - (f.antes ?? ahora)) / 1000));
  f.antes = ahora; f.t += dt;
  programar();
  for (const c of f.cohetes) { c.t += dt; if (c.t >= c.dura) tronar(c); }
  f.cohetes = f.cohetes.filter((c) => c.t < c.dura);
  for (const x of f.fuegos) x.t += dt;
  f.fuegos = f.fuegos.filter((x) => x.t < x.vida);
  const g = f.g;
  g.setTransform(f.escala, 0, 0, f.escala, 0, 0);
  g.clearRect(0, 0, f.w, f.h);
  if (f.confeti.length) dibujarConfeti(g, dt);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (const c of f.cohetes) dibujarCohete(g, c);
  for (const x of f.fuegos) dibujarFuego(g, x);
  g.globalCompositeOperation = 'source-over';
  const acabo = f.t > Math.max(f.plan.colaHasta, f.plan.lluvia[1] + 1) && !f.cohetes.length && !f.fuegos.length;
  if (acabo && f.etapa === 'resultados') return pararFestejo();
  f.cuadro = requestAnimationFrame(cuadro);
}

// ---------------------------------------------------------------- lo que usa el juego

/** ¿Está el letrero en pantalla (todavía no se ven los resultados)? */
export const letreroVisible = () => f?.etapa === 'letrero';

/** Se quita el letrero y se abren los resultados; si ganaste tú, los fuegos siguen detrás. */
function pasarAResultados() {
  if (!letreroVisible()) return;
  clearTimeout(f.reloj);
  f.etapa = 'resultados';
  f.caja.classList.add('detras');
  const { alSeguir, lienzo } = f;
  if (!lienzo) pararFestejo();
  alSeguir();
}

function tecla(ev) {
  if (!letreroVisible() || !['Enter', ' ', 'Escape'].includes(ev.key) || /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) return;
  ev.preventDefault(); ev.stopPropagation();
  saltar();
}
// el toque con el que se ganó no debe quitar el letrero sin querer
const saltar = () => { if (Date.now() - f.empezo > 900) pasarAResultados(); };

/**
 * Festeja: `mio` (ganaste tú), `html` del letrero y `color` de quien ganó. Al acabar el letrero (o con un toque)
 * llama a `alSeguir`. Con "reducir movimiento" en el aparato sale solo el letrero.
 */
export function festejar({ mio, html, color, alSeguir }) {
  pararFestejo();
  const caja = document.querySelector('#festejo');
  const plan = PLAN[mio ? 'mio' : 'otro'];
  caja.className = mio ? 'mio' : 'otro';
  caja.innerHTML = `<canvas aria-hidden="true"></canvas><div class="letrero" role="status">${html}</div>`;
  caja.hidden = false;
  document.body.classList.add('festejando');
  f = { mio, plan, caja, alSeguir, colores: mio ? [...FIESTA, color] : [color, color, ORO], etapa: 'letrero', empezo: Date.now(), t: 0, proximo: 0, ultimoTrueno: -1, ritmo: 16, lento: false, cohetes: [], fuegos: [], confeti: [] };
  f.reloj = setTimeout(pasarAResultados, plan.letrero * 1000);
  caja.onclick = saltar;
  addEventListener('keydown', tecla, true);
  // un nombre largo se achica hasta caber
  const titulo = caja.querySelector('.fe-titulo'), cabe = caja.clientWidth * 0.92;
  if (titulo.scrollWidth > cabe) titulo.style.fontSize = `${parseFloat(getComputedStyle(titulo).fontSize) * cabe / titulo.scrollWidth}px`;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  f.lienzo = caja.querySelector('canvas');
  f.g = f.lienzo.getContext('2d');
  medir();
  addEventListener('resize', medir);
  f.confeti = Array.from({ length: plan.confeti }, () => ({ x: Math.random() * f.w, y: azar(-1.1, -0.05) * f.h, v: azar(0.13, 0.27), l: azar(0.016, 0.028), a: azar(0, 6), giro: azar(-3, 3), fase: azar(0, 6), plano: 1, color: uno([...FIESTA, ORO, ORO, color]) }));
  // salva de salida: varios a la vez, repartidos a lo ancho
  for (let i = 0; i < plan.salva; i++) lanzar(mio && i % 5 === 1 ? 'saguaro' : null, (i + 0.5) / plan.salva * 0.86 + 0.07, mio && i % 5 === 1 ? 0.32 : azar(0.14, 0.4));
  f.proximo = plan.lluvia[0];
  f.cuadro = requestAnimationFrame(cuadro);
}

/** Apaga todo (revancha, salir, ver el tablero o cuando se acaban los cohetes). */
export function pararFestejo() {
  if (!f) return;
  clearTimeout(f.reloj);
  cancelAnimationFrame(f.cuadro);
  removeEventListener('keydown', tecla, true);
  removeEventListener('resize', medir);
  f.caja.hidden = true;
  f.caja.innerHTML = '';
  document.body.classList.remove('festejando');
  f = null;
}

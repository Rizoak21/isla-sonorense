// Sonidos del juego, hechos al momento con Web Audio (sin archivos de audio: todo es propio).
// Se prenden con el primer toque (los navegadores no dejan sonar antes) y se guardan
// encendido/volumen en el aparato.

const GUARDADO = 'isla-sonido';

let ctx = null, salida = null, ruidoBuf = null;
let ajustes = { activo: true, volumen: 0.7 };
try { Object.assign(ajustes, JSON.parse(localStorage.getItem(GUARDADO)) || {}); } catch { /* sin guardado */ }

/** Crea el contexto de audio (solo después de un toque del usuario). */
function preparar() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  // un compresor suave para que varios sonidos juntos no truenen
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  salida = ctx.createGain();
  salida.gain.value = ajustes.volumen;
  salida.connect(comp).connect(ctx.destination);
  ruidoBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = ruidoBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, preparar, { capture: true, passive: true });

const listo = () => ajustes.activo && ajustes.volumen > 0 && ctx && ctx.state === 'running';

/** Un tono con ataque rápido y caída: tipo, frecuencia (o [inicio, fin]), cuándo, duración y volumen. */
function tono(frec, t0, dura, { tipo = 'sine', vol = 0.3, ataque = 0.005 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo;
  const [f1, f2] = Array.isArray(frec) ? frec : [frec, frec];
  o.frequency.setValueAtTime(f1, t0);
  if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t0 + dura);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
  o.connect(g).connect(salida);
  o.start(t0); o.stop(t0 + dura + 0.02);
}

/** Un golpe de ruido filtrado (dados, madera, cartas). */
function ruido(t0, dura, { frec = 2000, q = 1, tipo = 'bandpass', vol = 0.3, barrido = null } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruidoBuf;
  f.type = tipo; f.frequency.setValueAtTime(frec, t0); f.Q.value = q;
  if (barrido) f.frequency.exponentialRampToValueAtTime(barrido, t0 + dura);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
  s.connect(f).connect(g).connect(salida);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + dura + 0.02);
}

/** Notas de marimba (madera): una o varias, cada una [semitonos sobre La 440, retraso]. */
function marimba(notas, vol = 0.28) {
  const t = ctx.currentTime;
  for (const [st, dt] of notas) {
    const f = 440 * 2 ** (st / 12);
    tono(f, t + dt, 0.35, { vol });
    tono(f * 4, t + dt, 0.08, { vol: vol * 0.25 });
  }
}

const SONIDOS = {
  /** Dados rodando en la charola: golpecitos que se van espaciando, durante `dura` ms. */
  dados(dura = 1100) {
    const t = ctx.currentTime, fin = Math.max(0.35, dura / 1000 * 0.85);
    let x = 0, paso = 0.035;
    while (x < fin) {
      const golpe = 1 - x / fin * 0.6;
      ruido(t + x, 0.04, { frec: 2600 + Math.random() * 1800, q: 6, vol: 0.35 * golpe });
      ruido(t + x, 0.06, { frec: 700 + Math.random() * 300, q: 3, vol: 0.18 * golpe });
      x += paso * (0.7 + Math.random() * 0.6);
      paso *= 1.18;
    }
    ruido(t + fin, 0.08, { frec: 900, q: 2, vol: 0.3 }); // el último golpe, cuando quedan quietos
  },
  /** Camino: dos piedras que se acomodan. */
  camino() {
    const t = ctx.currentTime;
    ruido(t, 0.07, { frec: 1300, q: 4, vol: 0.35 });
    ruido(t + 0.09, 0.07, { frec: 1000, q: 4, vol: 0.3 });
    tono([220, 140], t, 0.1, { vol: 0.25 });
  },
  /** Casa de adobe: dos martillazos y una nota. */
  poblado() {
    const t = ctx.currentTime;
    for (const dt of [0, 0.13]) { ruido(t + dt, 0.06, { frec: 1800, q: 5, vol: 0.35 }); tono([300, 160], t + dt, 0.09, { vol: 0.3 }); }
    marimba([[3, 0.28], [10, 0.38]], 0.22);
  },
  /** Pueblo tipo misión: campana. */
  ciudad() {
    const t = ctx.currentTime;
    for (const [f, v] of [[523, 0.22], [1047, 0.12], [1319, 0.07], [1568, 0.06], [2093, 0.04]]) tono(f, t, 1.6, { vol: v, ataque: 0.004 });
    tono(784, t + 0.25, 1.3, { vol: 0.12 });
  },
  /** Carta de desarrollo comprada o jugada: un barajeo corto. */
  carta() {
    const t = ctx.currentTime;
    ruido(t, 0.12, { frec: 3000, q: 0.8, vol: 0.22, barrido: 6000, tipo: 'highpass' });
    ruido(t + 0.05, 0.08, { frec: 5000, q: 1, vol: 0.12 });
  },
  /** Recursos que te llegan: tintín (más notas si son más cartas). */
  recibir(n = 1) {
    const notas = [[12, 0], [16, 0.07], [19, 0.14], [24, 0.21]].slice(0, Math.min(4, Math.max(1, n)));
    marimba(notas, 0.16);
  },
  /** Salió 7: el mapache se asoma. */
  mapache() {
    const t = ctx.currentTime;
    tono([392, 330], t, 0.18, { tipo: 'triangle', vol: 0.25 });
    tono([311, 247], t + 0.2, 0.32, { tipo: 'triangle', vol: 0.25 });
    ruido(t + 0.05, 0.15, { frec: 600, q: 2, vol: 0.1, barrido: 300 });
  },
  /** Te robaron o descartaste: notas que bajan. */
  pierdes() { marimba([[7, 0], [3, 0.1], [-2, 0.2]], 0.22); },
  /** Robaste: notas que suben. */
  ganas() { marimba([[3, 0], [7, 0.08], [12, 0.16]], 0.22); },
  /** Te toca: dos notas de aviso. */
  turno() { marimba([[7, 0], [14, 0.14]], 0.3); },
  /** Te llegó una oferta: toc-toc. */
  oferta() {
    const t = ctx.currentTime;
    for (const dt of [0, 0.16]) { ruido(t + dt, 0.06, { frec: 500, q: 3, vol: 0.4 }); tono([180, 120], t + dt, 0.08, { vol: 0.3 }); }
  },
  /** Trato cerrado: monedas. */
  trato() {
    const t = ctx.currentTime;
    for (const [dt, f] of [[0, 1976], [0.09, 2637]]) { tono(f, t + dt, 0.4, { vol: 0.12 }); tono(f * 1.5, t + dt, 0.2, { vol: 0.05 }); }
  },
  /** Mensaje de chat. */
  chat() { const t = ctx.currentTime; tono([600, 900], t, 0.08, { vol: 0.18 }); tono(1200, t + 0.06, 0.1, { vol: 0.1 }); },
  /** Premio (La jauría o Gran camino). */
  premio() { marimba([[0, 0], [4, 0.09], [7, 0.18], [12, 0.27]], 0.22); },
  /** Ganaste: fanfarria. */
  victoria() {
    marimba([[0, 0], [4, 0.12], [7, 0.24], [12, 0.36], [7, 0.52], [12, 0.64]], 0.26);
    const t = ctx.currentTime + 0.64;
    for (const f of [523, 659, 784, 1047]) tono(f, t, 1.4, { tipo: 'triangle', vol: 0.08 });
  },
  /** Ganó otro. */
  derrota() { marimba([[7, 0], [5, 0.18], [3, 0.36], [0, 0.54]], 0.2); },
  /** Faltan pocos segundos de tu reloj. */
  tic() { tono(1500, ctx.currentTime, 0.04, { tipo: 'square', vol: 0.05 }); },
  /** Botón de prueba del volumen. */
  prueba() { marimba([[0, 0], [7, 0.1]], 0.25); },
};

/** Suena `nombre` (si el sonido está prendido). Nunca truena el juego si el audio falla. */
export function sonar(nombre, ...args) {
  if (!listo() || !SONIDOS[nombre]) return;
  try { SONIDOS[nombre](...args); } catch (err) { console.warn('sonido', err); }
}

/** ¿Suena? (prendido y con volumen). */
export const sonidoActivo = () => ajustes.activo && ajustes.volumen > 0;
export const volumen = () => ajustes.volumen;

function guardar() {
  localStorage.setItem(GUARDADO, JSON.stringify(ajustes));
  if (salida) salida.gain.value = ajustes.volumen;
}
export function ponerSonido(si) { ajustes.activo = !!si; if (si && ajustes.volumen === 0) ajustes.volumen = 0.7; guardar(); if (si) { preparar(); sonar('prueba'); } }
export function ponerVolumen(v) { ajustes.volumen = Math.max(0, Math.min(1, v)); if (ajustes.volumen > 0) ajustes.activo = true; guardar(); }

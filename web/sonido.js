// Sonidos del juego, hechos al momento con Web Audio (sin archivos de audio: todo es propio).
// Se prenden con el primer toque (los navegadores no dejan sonar antes) y se guardan
// encendido/volumen en el aparato.

const GUARDADO = 'isla-sonido';

let ctx = null, salida = null, bocina = null, musicaSalida = null, ruidoBuf = null;
// activo/volumen: efectos · musica/volMusica: música de fondo · mudo: la bocina del juego silencia todo
let ajustes = { activo: true, volumen: 0.7, musica: true, volMusica: 0.4, mudo: false };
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
  bocina = ctx.createGain();
  bocina.gain.value = ajustes.mudo ? 0 : 1;
  bocina.connect(comp).connect(ctx.destination);
  salida = ctx.createGain();
  salida.gain.value = ajustes.volumen;
  salida.connect(bocina);
  musicaSalida = ctx.createGain();
  musicaSalida.gain.value = ajustes.volMusica;
  musicaSalida.connect(bocina);
  ruidoBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = ruidoBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  revisarMusica();
  return ctx;
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, preparar, { capture: true, passive: true });

const listo = () => !ajustes.mudo && ajustes.activo && ajustes.volumen > 0 && ctx && ctx.state === 'running';

/** Un tono con ataque rápido y caída: tipo, frecuencia (o [inicio, fin]), cuándo, duración y volumen. */
function tono(frec, t0, dura, { tipo = 'sine', vol = 0.3, ataque = 0.005, destino = salida } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo;
  const [f1, f2] = Array.isArray(frec) ? frec : [frec, frec];
  o.frequency.setValueAtTime(f1, t0);
  if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t0 + dura);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
  o.connect(g).connect(destino);
  o.start(t0); o.stop(t0 + dura + 0.02);
}

/** Un golpe de ruido filtrado (dados, madera, cartas). */
function ruido(t0, dura, { frec = 2000, q = 1, tipo = 'bandpass', vol = 0.3, barrido = null, destino = salida } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruidoBuf;
  f.type = tipo; f.frequency.setValueAtTime(frec, t0); f.Q.value = q;
  if (barrido) f.frequency.exponentialRampToValueAtTime(barrido, t0 + dura);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dura);
  s.connect(f).connect(g).connect(destino);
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
/** ¿Suenan los efectos? (prendidos y con volumen; la bocina aparte). */
export const sonidoActivo = () => ajustes.activo && ajustes.volumen > 0;
export const volumen = () => ajustes.volumen;
export const musicaActiva = () => ajustes.musica && ajustes.volMusica > 0;
export const volumenMusica = () => ajustes.volMusica;
export const silencio = () => ajustes.mudo;

function guardar() {
  localStorage.setItem(GUARDADO, JSON.stringify(ajustes));
  if (salida) salida.gain.value = ajustes.volumen;
  if (musicaSalida) musicaSalida.gain.setTargetAtTime(ajustes.volMusica, ctx.currentTime, 0.05);
  if (bocina) bocina.gain.setTargetAtTime(ajustes.mudo ? 0 : 1, ctx.currentTime, 0.03);
  revisarMusica();
}
export function ponerSonido(si) { ajustes.activo = !!si; if (si && ajustes.volumen === 0) ajustes.volumen = 0.7; if (si) ajustes.mudo = false; guardar(); if (si) { preparar(); sonar('prueba'); } }
export function ponerVolumen(v) { ajustes.volumen = Math.max(0, Math.min(1, v)); if (ajustes.volumen > 0) ajustes.activo = true; guardar(); }
export function ponerMusica(si) { ajustes.musica = !!si; if (si && ajustes.volMusica === 0) ajustes.volMusica = 0.4; if (si) ajustes.mudo = false; guardar(); if (si) preparar(); }
export function ponerVolumenMusica(v) { ajustes.volMusica = Math.max(0, Math.min(1, v)); if (ajustes.volMusica > 0) ajustes.musica = true; guardar(); }
/** La bocina del juego: silencia o regresa todo (efectos y música) sin tocar sus ajustes. */
export function ponerSilencio(si) { ajustes.mudo = !!si; guardar(); if (!si) preparar(); }

// ---------------------------------------------------------------- música de fondo
// "Vals del saguaro": vals norteño propio en Re mayor, compuesto para el juego. Bajo en el 1, guitarra
// rasgueada en el 2 y el 3, requinto con la melodía y un sonajero muy quedito. Se arma nota por nota con
// osciladores, así que no hay archivo de audio ni música de nadie más. Dura unos 58 s y vuelve a empezar.

const BPM = 104, PULSO = 60 / BPM, COMPAS = 3 * PULSO;
const RE4 = 293.66; // las notas van en semitonos desde Re 4
const nota = (st) => RE4 * 2 ** (st / 12);
// acordes: [bajo, quinta del bajo, notas de la guitarra] en semitonos desde Re 4
const ACORDES = {
  D: [-24, -17, [-12, -8, -5]], G: [-19, -12, [-7, -3, 0]], A: [-17, -10, [-10, -5, -1]], A7: [-17, -10, [-10, -7, -1]], Bm: [-15, -8, [-15, -12, -8]],
};
// melodía por compás: [pulso, semitono, duración en pulsos]
const A = [
  ['D', [[0, 4, 1], [1, 7, 1], [2, 12, 1]]], ['D', [[0, 16, 2], [2, 14, 1]]],
  ['A', [[0, 14, 1], [1, 11, 1], [2, 9, 1]]], ['A7', [[0, 7, 3]]],
  ['A', [[0, 2, 1], [1, 7, 1], [2, 11, 1]]], ['A7', [[0, 14, 2], [2, 12, 1]]],
  ['D', [[0, 9, 1], [1, 7, 1], [2, 4, 1]]], ['D', [[0, 2, 1], [1, 4, 1], [2, 7, 1]]],
];
const B = [
  ['G', [[0, 9, 1], [1, 12, 1], [2, 17, 1]]], ['G', [[0, 14, 2], [2, 12, 1]]],
  ['D', [[0, 16, 1], [1, 14, 1], [2, 12, 1]]], ['Bm', [[0, 9, 3]]],
  ['A', [[0, 7, 1], [1, 9, 1], [2, 11, 1]]], ['A7', [[0, 14, 2], [2, 11, 1]]],
  ['D', [[0, 12, 1], [1, 16, 1], [2, 14, 1]]], ['D', [[0, 12, 3]]],
];
// interludio: solo acompañamiento y unas notas sueltas, para que descanse el oído
const C = ['D', 'G', 'A7', 'D', 'Bm', 'G', 'A7', 'D'].map((c, i) => [c, i % 4 === 3 ? [[0, -5, 3]] : []]);
const PIEZA = [...A, ...B, ...A, ...C];

let musica = { sonando: false, compas: 0, t: 0, reloj: null };

function bajo(st, t) {
  const f = nota(st), d = musicaSalida;
  tono(f, t, 0.55, { tipo: 'triangle', vol: 0.32, ataque: 0.01, destino: d });
  tono(f * 2, t, 0.2, { vol: 0.06, destino: d });
}
function rasgueo(notas, t, vol) {
  notas.forEach((st, i) => {
    const tt = t + i * 0.014; // la púa pasa por las cuerdas
    pulsada(nota(st), tt, 0.32, vol, 1800);
  });
}
/** Cuerda pulsada: triángulo y su octava, con filtro que se va cerrando. */
function pulsada(f, t, dura, vol, brillo) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), fil = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f;
  o2.type = 'sawtooth'; o2.frequency.value = f * 1.002;
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  fil.type = 'lowpass'; fil.frequency.setValueAtTime(brillo, t); fil.frequency.exponentialRampToValueAtTime(Math.max(300, brillo / 4), t + dura);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  o.connect(fil); o2.connect(g2).connect(fil); fil.connect(g).connect(musicaSalida);
  for (const x of [o, o2]) { x.start(t); x.stop(t + dura + 0.03); }
}
function requinto(st, t, pulsos) {
  const dura = Math.max(0.3, pulsos * PULSO * 0.95);
  pulsada(nota(st), t, dura, 0.16, 3200);
  tono(nota(st) * 2, t, dura * 0.6, { vol: 0.025, destino: musicaSalida }); // brillo de la cuerda
}

function programarCompas(t) {
  const [acorde, mel] = PIEZA[musica.compas % PIEZA.length];
  const [b, quinta, guit] = ACORDES[acorde];
  const humano = () => (Math.random() - 0.5) * 0.012;
  bajo(musica.compas % 2 ? quinta : b, t);
  rasgueo(guit, t + PULSO + humano(), 0.07);
  rasgueo(guit, t + 2 * PULSO + humano(), 0.06);
  for (const p of [1, 2]) ruido(t + p * PULSO + 0.01, 0.06, { frec: 7000, tipo: 'highpass', vol: 0.025, destino: musicaSalida });
  for (const [p, st, d] of mel) requinto(st, t + p * PULSO + humano(), d);
  musica.compas++;
}

function tic() {
  if (!ctx || ctx.state !== 'running') return;
  if (musica.t < ctx.currentTime) musica.t = ctx.currentTime + 0.08; // si se atrasó (pestaña dormida), sigue sin amontonar
  while (musica.t < ctx.currentTime + 0.4) { programarCompas(musica.t); musica.t += COMPAS; }
}

function revisarMusica() {
  const debe = !!ctx && ajustes.musica && ajustes.volMusica > 0 && !ajustes.mudo && !document.hidden;
  if (debe && !musica.sonando) {
    musica.sonando = true;
    musica.t = ctx.currentTime + 0.15;
    // entra suave
    musicaSalida.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicaSalida.gain.exponentialRampToValueAtTime(Math.max(0.001, ajustes.volMusica), ctx.currentTime + 2);
    musica.reloj = setInterval(tic, 100);
    tic();
  } else if (!debe && musica.sonando) {
    musica.sonando = false;
    clearInterval(musica.reloj);
  }
}

// con la pestaña o la app en segundo plano no suena nada (y no gasta pila)
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) { revisarMusica(); ctx.suspend().catch(() => {}); }
  else ctx.resume().then(revisarMusica).catch(() => {});
});

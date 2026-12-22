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

/** Nota de piano: fundamental con armónicos que se apagan más rápido y un golpecito del martillo. Semitonos desde La 440. */
function piano(st, t0, vol = 0.18, dura = 1.2) {
  const f = 440 * 2 ** (st / 12);
  tono(f, t0, dura, { vol, ataque: 0.003 });
  tono(f * 2, t0, dura * 0.5, { vol: vol * 0.3, ataque: 0.003 });
  tono(f * 3, t0, dura * 0.25, { vol: vol * 0.12, ataque: 0.003 });
  tono(f * 1.003, t0, dura * 0.8, { tipo: 'triangle', vol: vol * 0.25, ataque: 0.003 });
  ruido(t0, 0.02, { frec: Math.min(8000, f * 6), q: 2, vol: vol * 0.25 });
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

const azarEntre = (a, b) => a + Math.random() * (b - a);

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
  /** Ganas recursos: arpegio de piano en Re menor (el de «Saguaro Hexagonal Fondo»: Fa, La, Re…), una nota por
   *  carta (hasta 8) y un destello al final. Así suena distinto un 1 que un montón. */
  recibir(n = 1) {
    const t = ctx.currentTime, cuantas = Math.min(8, Math.max(1, n));
    const ARPEGIO = [-4, 0, 5, 8, 12, 17, 20, 24]; // Fa4 La4 Re5 Fa5 La5 Re6 Fa6 La6
    for (let i = 0; i < cuantas; i++) piano(ARPEGIO[i], t + i * 0.085, 0.2 - i * 0.008);
    const fin = t + (cuantas - 1) * 0.085;
    piano(-19, t, 0.1, 1.4); // Re3 de fondo, como el chelo
    for (const [st, v] of [[29, 0.035], [36, 0.02]]) tono(440 * 2 ** (st / 12), fin + 0.05, 0.5, { vol: v }); // destello
  },
  /** Embargo: un sello que cae y el arpegio tenso de «Saguaro Hexagonal Robo» (Mi, Sol, Si bemol, Do sostenido).
   *  Si lo jugaste tú, resuelve hacia arriba con monedas; si te lo jugaron, cae (Re, La, Fa, Re). */
  embargo(mio = false) {
    const t = ctx.currentTime;
    // el sello: golpe grave y seco
    tono([95, 42], t, 0.35, { vol: 0.5, ataque: 0.002 });
    ruido(t, 0.14, { frec: 380, tipo: 'lowpass', q: 0.7, vol: 0.4 });
    ruido(t + 0.005, 0.05, { frec: 1500, q: 3, vol: 0.18 });
    [-5, -2, 1, 4].forEach((st, i) => piano(st, t + 0.22 + i * 0.075, 0.16));
    const t2 = t + 0.22 + 4 * 0.075 + 0.05;
    if (mio) {
      for (const st of [5, 8, 12]) piano(st, t2, 0.15, 1.6); // Re menor arriba
      for (const [dt, f] of [[0.25, 1976], [0.34, 2637]]) { tono(f, t2 + dt, 0.4, { vol: 0.1 }); tono(f * 1.5, t2 + dt, 0.2, { vol: 0.04 }); }
    } else {
      [5, 0, -4, -7].forEach((st, i) => piano(st, t2 + i * 0.16, 0.17, 1.1));
      piano(-31, t2 + 0.48, 0.16, 1.8); // Re2, grave
    }
  },
  /** Perro guardián: dos ladridos. */
  ladrido() {
    const t = ctx.currentTime;
    for (const [dt, f, v] of [[0, 560, 0.7], [0.22, 500, 0.6]]) {
      const o = ctx.createOscillator(), fil = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.75, t + dt); o.frequency.linearRampToValueAtTime(f, t + dt + 0.03); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + dt + 0.14);
      fil.type = 'bandpass'; fil.frequency.value = 1100; fil.Q.value = 1.6;
      g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(v, t + dt + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.16);
      o.connect(fil).connect(g).connect(salida); o.start(t + dt); o.stop(t + dt + 0.2);
      ruido(t + dt, 0.08, { frec: 1600, q: 1.5, vol: v * 0.5 });
    }
  },
  /** Obra pública: tres martillazos en piedra. */
  obra() {
    const t = ctx.currentTime;
    for (const dt of [0, 0.2, 0.4]) {
      ruido(t + dt, 0.07, { frec: 3200, q: 5, vol: 0.3 });
      tono([1250, 900], t + dt, 0.06, { tipo: 'square', vol: 0.04 });
      tono([140, 80], t + dt, 0.12, { vol: 0.3 });
    }
  },
  /** Tesoro: un cofre que rechina al abrirse y un brillo de monedas (arpegio en Re menor). */
  cofre() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), fil = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(150, t + 0.45);
    lfo.frequency.value = 23; lg.gain.value = 0.06; lfo.connect(lg).connect(g.gain);
    fil.type = 'bandpass'; fil.frequency.value = 800; fil.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.05); g.gain.linearRampToValueAtTime(0.0001, t + 0.48);
    o.connect(fil).connect(g).connect(salida); for (const x of [o, lfo]) { x.start(t); x.stop(t + 0.5); }
    ruido(t + 0.46, 0.08, { frec: 500, tipo: 'lowpass', vol: 0.25 }); // la tapa pega
    [17, 20, 24, 29].forEach((st, i) => piano(st, t + 0.5 + i * 0.06, 0.1, 0.8));
    for (const dt of [0.62, 0.74, 0.83]) tono(2400 + Math.random() * 900, t + dt, 0.25, { vol: 0.04 });
  },
  /** Descarte con el 7: cartas que caen, una por carta (hasta 6). Más bajito si es de otro. */
  descarte(n = 3, mio = true) {
    const t = ctx.currentTime, k = mio ? 1 : 0.4, cuantas = Math.min(6, Math.max(1, n));
    for (let i = 0; i < cuantas; i++) ruido(t + i * 0.09, 0.16, { frec: 3800, barrido: 900, q: 1.2, vol: 0.18 * k });
    ruido(t + cuantas * 0.09 + 0.04, 0.1, { frec: 350, tipo: 'lowpass', vol: 0.22 * k });
  },
  /** Alguien quedó a 1 punto de ganar: redoble que crece y golpe de timbal. */
  redoble(mio = false) {
    const t = ctx.currentTime, dura = 1.3;
    for (let x = 0; x < dura; x += 0.042) ruido(t + x, 0.05, { frec: 2600, q: 1.4, vol: 0.04 + 0.16 * (x / dura) });
    tono([73.4, 73.4], t, dura, { tipo: 'triangle', vol: 0.12, ataque: dura * 0.9 });
    tono([110, 70], t + dura, 0.9, { vol: 0.45, ataque: 0.004 }); // timbal (La grave)
    ruido(t + dura, 0.2, { frec: 300, tipo: 'lowpass', vol: 0.3 });
    if (mio) [5, 8, 12, 17].forEach((st, i) => piano(st, t + dura + 0.1 + i * 0.07, 0.14)); // a ti: que suene a casi ganar
  },
  /** Te quitaron La jauría o el Gran camino: un aullido triste. */
  aullido() {
    const t = ctx.currentTime;
    for (const [mult, v] of [[1, 0.16], [0.75, 0.05]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), fil = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(330 * mult, t);
      o.frequency.linearRampToValueAtTime(560 * mult, t + 0.45);
      o.frequency.linearRampToValueAtTime(600 * mult, t + 1.1);
      o.frequency.linearRampToValueAtTime(380 * mult, t + 1.9);
      lfo.frequency.value = 5.5; lg.gain.value = 9 * mult; lfo.connect(lg).connect(o.frequency);
      fil.type = 'lowpass'; fil.frequency.value = 1500;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.3); g.gain.setValueAtTime(v, t + 1.3); g.gain.linearRampToValueAtTime(0.0001, t + 2);
      o.connect(fil).connect(g).connect(salida);
      for (const x of [o, lfo]) { x.start(t); x.stop(t + 2.05); }
    }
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
  /** Cohete que sube: silbido que se va adelgazando. */
  cohete(mio = true) { const t = ctx.currentTime, k = mio ? 1 : 0.5; tono([azarEntre(500, 800), azarEntre(1500, 2300)], t, 0.6, { vol: 0.035 * k, ataque: 0.1 }); ruido(t, 0.5, { frec: 1800, barrido: 5000, q: 2, vol: 0.05 * k }); },
  /** Fuego artificial que truena: golpe grave, eco y, si es de los que chisporrotean, chispas. */
  trueno(mio = true, chispas = false) {
    const t = ctx.currentTime, k = (mio ? 1 : 0.5) * azarEntre(0.7, 1);
    tono([azarEntre(90, 130), 38], t, 0.45, { vol: 0.32 * k, ataque: 0.003 });
    ruido(t, 0.5, { frec: 900, barrido: 120, tipo: 'lowpass', q: 0.6, vol: 0.34 * k });
    if (chispas) for (let i = 0; i < 9; i++) ruido(t + 0.35 + i * 0.07 + Math.random() * 0.06, 0.03, { frec: azarEntre(3500, 7000), q: 3, vol: 0.09 * k });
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

// ---------------------------------------------------------------- música (pistas de RIZOAK21)
// «Saguaro Hexagonal Fondo» se repite siempre, con un cruce de 3 s entre una vuelta y la siguiente para que no
// se note el corte. «Saguaro Hexagonal Robo» (tema del mapache) suena solo para quien está siendo robado: el fondo
// baja y el tema entra suave; al terminar el robo (o la pista) sale suave y el fondo regresa.
// Autoría y créditos: arte/musica/Ficha de registro y autoría musical.md

const PISTAS = { fondo: 'arte/musica/fondo.mp3', robo: 'arte/musica/robo.mp3' };
const CRUCE = 3;           // s de cruce entre vueltas del fondo
const FONDO_EN_ROBO = 0.15; // cuánto queda el fondo mientras suena el robo
const buffers = {}, cargas = {};
let fondoBus = null, roboBus = null;
const musica = { sonando: false, vueltas: [], reloj: null, robo: null, roboQuiere: false, roboTocado: false };
const NIVEL_PISTAS = 0.3; // las pistas vienen fuertes; así quedan debajo de los efectos

function cargar(n) {
  if (!cargas[n]) {
    cargas[n] = fetch(PISTAS[n]).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((b) => new Promise((ok, mal) => ctx.decodeAudioData(b, ok, mal)))
      .then((buf) => (buffers[n] = buf))
      .catch((err) => { cargas[n] = null; console.warn('música', n, err); return null; });
  }
  return cargas[n];
}

function buses() {
  if (fondoBus) return;
  const nivel = ctx.createGain(); nivel.gain.value = NIVEL_PISTAS; nivel.connect(musicaSalida);
  fondoBus = ctx.createGain(); fondoBus.connect(nivel);
  roboBus = ctx.createGain(); roboBus.gain.value = 0; roboBus.connect(nivel);
}

/** Una vuelta del fondo que empieza en `t` (entra con fundido) y deja programada la siguiente. */
function vueltaFondo(t, entrada) {
  const buf = buffers.fondo;
  if (!musica.sonando || !buf) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  src.connect(g).connect(fondoBus);
  const fin = t + buf.duration;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + entrada);
  g.gain.setValueAtTime(1, fin - CRUCE);
  g.gain.linearRampToValueAtTime(0, fin);
  src.start(t); src.stop(fin + 0.05);
  const v = { src, g };
  musica.vueltas.push(v);
  src.onended = () => { musica.vueltas = musica.vueltas.filter((x) => x !== v); };
  const siguiente = fin - CRUCE;
  clearTimeout(musica.reloj);
  musica.reloj = setTimeout(() => vueltaFondo(Math.max(siguiente, ctx.currentTime + 0.05), CRUCE), Math.max(0, (siguiente - ctx.currentTime - 1) * 1000));
}

async function revisarMusica() {
  if (!ctx) return;
  const debe = ajustes.musica && ajustes.volMusica > 0 && !ajustes.mudo && !document.hidden;
  if (debe && !musica.sonando) {
    musica.sonando = true;
    buses();
    cargar('robo'); // que esté lista para cuando llegue el mapache
    if (!(await cargar('fondo')) || !musica.sonando || musica.vueltas.length) return;
    vueltaFondo(ctx.currentTime + 0.1, 2.5);
    if (musica.roboQuiere) musicaRobo(true);
  } else if (!debe && musica.sonando) {
    musica.sonando = false;
    clearTimeout(musica.reloj);
    const t = ctx.currentTime;
    for (const { src, g } of musica.vueltas) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.6); src.stop(t + 0.7); }
    musica.vueltas = [];
    pararRobo(0.6);
  }
}

function pararRobo(fundido) {
  const r = musica.robo;
  if (!r) return;
  musica.robo = null;
  const t = ctx.currentTime;
  roboBus.gain.cancelScheduledValues(t); roboBus.gain.setValueAtTime(roboBus.gain.value, t); roboBus.gain.linearRampToValueAtTime(0, t + fundido);
  r.src.onended = null;
  r.src.stop(t + fundido + 0.05);
  // el fondo regresa mientras el robo se apaga
  fondoBus.gain.cancelScheduledValues(t); fondoBus.gain.setValueAtTime(fondoBus.gain.value, t); fondoBus.gain.linearRampToValueAtTime(1, t + fundido);
}

/** Te están robando (sí) o ya no (no). Se puede llamar seguido: solo actúa cuando cambia, y suena una vez por robo. */
export function musicaRobo(si) {
  si = !!si;
  if (si !== musica.roboQuiere) {
    musica.roboQuiere = si;
    if (!si) {
      musica.roboTocado = false;
      // se deja oír un poco más y sale suave
      const r = musica.robo;
      if (r) setTimeout(() => { if (musica.robo === r && !musica.roboQuiere) pararRobo(2.5); }, 1200);
    }
  }
  if (!si || musica.roboTocado || musica.robo || !ctx || !musica.sonando) return;
  const buf = buffers.robo;
  if (!buf) { cargar('robo'); return; }
  musica.roboTocado = true;
  const t = ctx.currentTime, src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(roboBus);
  // cruce: el fondo baja en 1.5 s mientras el tema del mapache sube en 1.2 s
  fondoBus.gain.cancelScheduledValues(t); fondoBus.gain.setValueAtTime(fondoBus.gain.value, t); fondoBus.gain.linearRampToValueAtTime(FONDO_EN_ROBO, t + 1.5);
  roboBus.gain.cancelScheduledValues(t); roboBus.gain.setValueAtTime(0, t); roboBus.gain.linearRampToValueAtTime(1, t + 1.2);
  // si la pista se acaba antes que el robo, sale suave en sus últimos 2.5 s
  roboBus.gain.setValueAtTime(1, t + buf.duration - 2.5); roboBus.gain.linearRampToValueAtTime(0, t + buf.duration);
  src.start(t);
  const r = { src };
  musica.robo = r;
  src.onended = () => {
    if (musica.robo !== r) return;
    musica.robo = null;
    const tt = ctx.currentTime;
    fondoBus.gain.cancelScheduledValues(tt); fondoBus.gain.setValueAtTime(fondoBus.gain.value, tt); fondoBus.gain.linearRampToValueAtTime(1, tt + 2);
  };
}

// con la pestaña o la app en segundo plano no suena nada (y no gasta pila)
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) { revisarMusica(); ctx.suspend().catch(() => {}); }
  else ctx.resume().then(revisarMusica).catch(() => {});
});

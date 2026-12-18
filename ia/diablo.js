// Bot Diablo: búsqueda con información oculta.
// En cada decisión importante arma varios "mundos posibles" a partir de lo que ve (manos ajenas
// según la cuenta de cartas, cartas de desarrollo y mazo según lo no visto, dados nuevos), y en
// cada mundo juega hacia adelante cada jugada candidata: termina su turno con la política de
// Difícil y deja pasar una ronda completa de los demás con la de Medio. Se queda con la jugada
// que en promedio deja la mejor posición relativa (Monte Carlo con determinizaciones, como el
// MCTS con información oculta, con los mismos mundos para todas las candidatas para comparar
// parejo). Tiene un límite de tiempo por decisión.

import { accionesLegales, aplicar, jugadorEnTurno, quienesActuan } from '../motor/reglas.js';
import { determinizar } from './mundo.js';
import { valorRelativo, PESOS_DIFICIL } from './evaluar.js';
import * as dificil from './dificil.js';
import * as medio from './medio.js';

export const AJUSTES_DIABLO = {
  tiempoMs: 700,       // por decisión buscada (en el navegador piensa en un Web Worker); con 100 ya le gana a Difícil
  minMundos: 4,        // aunque se acabe el tiempo
  maxMundos: 40,
  candidatas: 5,       // las mejores según Difícil, más terminar el turno
  confianza: 1,        // cuántos errores estándar debe ganarle una jugada a la de Difícil para preferirla
  turnosRivales: 3,    // turnos ajenos que simula después del suyo (con 6 jugadores, media ronda)
  pasosRonda: 400,     // seguro: máximo de jugadas simuladas por ronda
  buscarColocacion: true,
  muestrasColocacion: 6,
};

/** Cuántos mundos alcanzó a simular (para medir; no cambia cómo juega). */
export const ESTADISTICA = { busquedas: 0, mundos: 0, cambios: 0 };

const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const clave = (a) => JSON.stringify(a);

export function elegirAccion(e, yo, ajustes = AJUSTES_DIABLO) {
  const legales = accionesLegales(e, yo);
  if (!legales.length) return null;
  const enTurno = jugadorEnTurno(e) === yo;
  if (e.fase === 'colocacion' && ajustes.buscarColocacion) return colocacion(e, yo, legales, ajustes);
  if (e.fase === 'principal' && enTurno && !e.comercio) {
    const a = buscar(e, yo, legales, ajustes);
    // si no va a construir ni jugar carta, antes de ir al banco o terminar prueba un trato (como Difícil)
    return (!['construir', 'comprarDesarrollo', 'jugarDesarrollo'].includes(a.tipo) && dificil.ofrecerTrato(e, yo)) || a;
  }
  return dificil.elegirAccion(e, yo);
}

// ---------------------------------------------------------------- búsqueda en el turno

function buscar(e, yo, legales, A) {
  const { lista, accion: eleccion } = dificil.mejorJugada(e, yo, legales, { tipo: 'terminarTurno' });
  if (!lista.length) return { tipo: 'terminarTurno' };
  // si una jugada gana ya, no hay nada que pensar
  const gana = lista.find((x) => x.valor >= PESOS_DIFICIL.gana);
  if (gana) return gana.accion;
  // candidatas: las mejores según Difícil (sin repetir), más terminar el turno
  const vistas = new Set();
  const cand = [];
  for (const x of lista.sort((a, b) => b.valor - a.valor)) {
    const k = clave(x.accion);
    if (vistas.has(k)) continue;
    vistas.add(k);
    cand.push(x.accion);
    if (cand.length >= A.candidatas) break;
  }
  cand.push({ tipo: 'terminarTurno' });
  // la jugada que haría Difícil va siempre entre las candidatas: es la referencia
  const ref = clave(eleccion);
  let iRef = cand.findIndex((a) => clave(a) === ref);
  if (iRef < 0) { cand.push(eleccion); iRef = cand.length - 1; }
  const valores = cand.map(() => []);
  const fin = ahora() + A.tiempoMs;
  let mundos = 0;
  while (mundos < A.maxMundos && (mundos < A.minMundos || ahora() < fin)) {
    const base = determinizar(e, yo);
    for (let i = 0; i < cand.length; i++) valores[i].push(simular(base, yo, cand[i], A));
    mundos++;
  }
  // Con pocos mundos la simulación es ruidosa (los dados pesan mucho): solo se aparta de la jugada de
  // Difícil cuando, comparando mundo por mundo, la otra sale mejor con claridad.
  const prom = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  let mejor = iRef, margenMejor = 0;
  for (let i = 0; i < cand.length; i++) {
    if (i === iRef) continue;
    const dif = valores[i].map((x, k) => x - valores[iRef][k]);
    const m = prom(dif);
    const de = Math.sqrt(dif.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, dif.length - 1));
    const margen = m - A.confianza * de / Math.sqrt(dif.length);
    if (m > 0 && margen > margenMejor) { margenMejor = margen; mejor = i; }
  }
  ESTADISTICA.busquedas++; ESTADISTICA.mundos += mundos; if (mejor !== iRef) ESTADISTICA.cambios++;
  return cand[mejor];
}

/** Juega la candidata en un mundo y sigue hasta que me vuelve a tocar; devuelve el valor relativo. */
function simular(base, yo, accion, A) {
  let w;
  try { w = aplicar(base, yo, accion).estado; } catch { return -PESOS_DIFICIL.gana; }
  const hasta = base.turno + A.turnosRivales;
  for (let paso = 0; paso < A.pasosRonda && w.fase !== 'fin'; paso++) {
    // se detiene antes de tirar, cuando ya pasaron los turnos ajenos pedidos o cuando le vuelve a tocar
    if (w.fase === 'tirar' && w.turno > base.turno && (w.turno > hasta || jugadorEnTurno(w) === yo)) break;
    const q = quienesActuan(w);
    const id = q.length > 1 ? q[1] : q[0];
    let a;
    try {
      a = id === yo ? dificil.elegirAccion(w, id) : medio.elegirAccion(w, id);
    } catch { a = null; }
    if (!a) break;
    try { w = aplicar(w, id, a).estado; } catch {
      // una política se equivocó en un mundo raro: se corta la simulación aquí
      break;
    }
  }
  return valorRelativo(w, yo);
}

// ---------------------------------------------------------------- colocación inicial

/** Prueba los mejores lugares y simula lo que tomarán los demás después (en serpiente). */
function colocacion(e, yo, legales, A) {
  const vertices = [...new Set(legales.map((a) => a.vertice))];
  const ordenados = vertices.map((v) => ({ v, val: dificil.valorLugarInicial(e, yo, v) })).sort((a, b) => b.val - a.val);
  const cand = ordenados.slice(0, A.candidatas).map((x) => x.v);
  if (cand.length === 1) return dificil.caminoInicial(e, yo, cand[0], legales);
  const suma = new Array(cand.length).fill(0);
  for (let s = 0; s < A.muestrasColocacion; s++) {
    const base = determinizar(e, yo);
    for (let i = 0; i < cand.length; i++) {
      let w;
      try { w = aplicar(base, yo, dificil.caminoInicial(base, yo, cand[i], legales)).estado; } catch { suma[i] -= 1e6; continue; }
      // terminar la colocación: los demás y yo con la política de Difícil
      for (let k = 0; k < 20 && w.fase === 'colocacion'; k++) {
        const id = quienesActuan(w)[0];
        w = aplicar(w, id, dificil.elegirAccion(w, id)).estado;
      }
      suma[i] += valorRelativo(w, yo);
    }
  }
  let mejor = 0;
  for (let i = 1; i < cand.length; i++) if (suma[i] > suma[mejor]) mejor = i;
  return dificil.caminoInicial(e, yo, cand[mejor], legales);
}

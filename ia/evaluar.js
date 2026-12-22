// Función de valor completa (Difícil y Diablo): cuánto vale una posición para un jugador.
// Suma ponderada de puntos, producción por recurso (con rendimiento decreciente), variedad,
// puertos útiles, lugares para crecer, camino largo, perros, cartas en mano y riesgo del 7.
// Los pesos son una tabla de configuración, no código.

import { RECURSOS, COSTOS } from '../motor/datos.js';
import { puntos, jugadorPorId, largoCamino, puedePoblado, puedeCamino, totalCartas, tipoPuerto } from '../motor/reglas.js';
import { produccion, valorVertice, pipsHex, faltantes, lugarLibre } from './valor.js';

export const PESOS_DIFICIL = {
  punto: 10,
  gana: 1000,
  pip: { madera: 0.5, arcilla: 0.5, lana: 0.38, heno: 0.5, mineral: 0.5 },
  exponente: 0.8,          // rendimiento decreciente: 10 puntitos de un recurso no valen el doble que 5
  variedad: 1.1,           // por cada recurso que produce
  mapacheEncima: 0.5,      // fracción de producción que se cuenta en la ficha del mapache
  puerto31: 1.0,
  puerto21: 0.14,          // por cada puntito propio del recurso del puerto
  lugarListo: 0.3,         // × valor del mejor lugar ya conectado
  otroLugar: 0.06,         // × valor de cada lugar conectado extra
  lugarUnCamino: 0.14,     // × valor del mejor lugar a un camino
  sinLugar: 2.5,           // castigo si quedan poblados pero no hay dónde ponerlos
  porCamino: 0.12,         // por cada camino del más largo
  granCaminoCerca: 1.6,    // cuando el más largo propio pelea el Gran camino
  perro: 0.8,              // por perro jugado
  jauriaCerca: 1.6,        // cuando sus perros pelean La jauría
  cartaPerro: 2.2,
  cartaObra: 2.0,
  cartaTesoro: 2.4,
  cartaEmbargo: 2.4,
  cartaOculta: 2.2,        // carta ajena sin ver
  objetivo: { ciudad: 6, poblado: 5.5, camino: 1.8, desarrollo: 1.8 },
  porFaltante: 1.3,
  porCarta: 0.35,
  excesoDeCartas: 0.55,    // por carta arriba de 7
  rivalMax: 0,             // en la valoración relativa: cuánto pesa el rival más fuerte (medido: 0 juega mejor)
  rivalProm: 0,
};

const VALOR_CARTA = (P) => ({
  perroGuardian: P.cartaPerro, obraPublica: P.cartaObra, tesoro: P.cartaTesoro, embargo: P.cartaEmbargo, monumento: 0,
});

function valorProduccion(e, prod, P) {
  let v = 0, distintos = 0;
  for (const r of RECURSOS) {
    if (prod[r] > 0) { v += P.pip[r] * prod[r] ** P.exponente * 1.6; distintos++; }
  }
  return v + distintos * P.variedad;
}

/** Producción efectiva: la ficha del mapache cuenta solo en parte. */
function produccionEfectiva(e, id, P) {
  const con = produccion(e, id);
  if (!e.mapache) return con;
  const sin = produccion(e, id, { contarMapache: false });
  return Object.fromEntries(RECURSOS.map((r) => [r, sin[r] + P.mapacheEncima * (con[r] - sin[r])]));
}

/** Lugares para crecer: ya conectados (puedePoblado) y a un camino de distancia. */
export function lugares(e, id, prod) {
  const T = e.tablero;
  const listos = [];
  const cerca = new Set();
  const red = new Set();
  for (const [a, quien] of Object.entries(e.caminos)) if (quien === id) T.aristas[a].vertices.forEach((v) => red.add(v));
  for (const [v, ed] of Object.entries(e.edificios)) if (ed.jugador === id) red.add(v);
  for (const v of red) {
    const ed = e.edificios[v];
    if (ed && ed.jugador !== id) continue; // un edificio ajeno corta
    if (!ed && puedePoblado(e, id, v)) listos.push(valorVertice(e, id, v, prod));
    for (const a of T.vertices[v].aristas) {
      if (e.caminos[a]) continue;
      const x = T.aristas[a].vertices.find((y) => y !== v);
      if (!red.has(x) && lugarLibre(e, x)) cerca.add(x);
    }
  }
  const valCerca = [...cerca].map((x) => valorVertice(e, id, x, prod));
  listos.sort((a, b) => b - a);
  return { listos, mejorCerca: valCerca.length ? Math.max(...valCerca) : 0 };
}

/** Valor de una mano de recursos: qué tan cerca deja de construir, más un poco por carta. */
export function valorManoCompleta(e, id, rec, P = PESOS_DIFICIL, hayLugar = true) {
  const j = jugadorPorId(e, id);
  const total = totalCartas(rec);
  const misPoblados = Object.values(e.edificios).some((ed) => ed.jugador === id && ed.tipo === 'poblado');
  let mejor = 0;
  const probar = (que, valor) => { mejor = Math.max(mejor, valor - P.porFaltante * faltantes(COSTOS[que], rec)); };
  if (j.piezas.ciudad > 0 && misPoblados) probar('ciudad', P.objetivo.ciudad);
  if (j.piezas.poblado > 0 && hayLugar) probar('poblado', P.objetivo.poblado);
  if (j.piezas.camino > 0) probar('camino', P.objetivo.camino);
  probar('desarrollo', P.objetivo.desarrollo);
  return mejor + P.porCarta * Math.min(total, 7) - (total > 7 ? P.excesoDeCartas * (total - 7) : 0);
}

/** Valor absoluto de la posición de un jugador. Funciona con la vista (cartas ajenas como { total }). */
export function valorJugador(e, id, P = PESOS_DIFICIL) {
  if (e.ganador) return e.ganador === id ? P.gana : -P.gana / 2;
  const j = jugadorPorId(e, id);
  const propias = Array.isArray(j.desarrollo);
  let v = P.punto * puntos(e, id, { incluirOcultos: propias });

  const prod = produccionEfectiva(e, id, P);
  v += valorProduccion(e, prod, P);

  // puertos
  for (const p of Object.values(e.tablero.puertos)) {
    if (!p.vertices.some((x) => e.edificios[x]?.jugador === id)) continue;
    const tipo = tipoPuerto(e, p.id);
    v += tipo === '3:1' ? P.puerto31 : P.puerto21 * (prod[tipo] || 0);
  }

  // lugares para crecer
  if (j.piezas.poblado > 0) {
    const { listos, mejorCerca } = lugares(e, id, prod);
    if (listos.length) v += P.lugarListo * listos[0] + P.otroLugar * listos.slice(1, 3).reduce((s, x) => s + x, 0);
    else v -= P.sinLugar;
    v += P.lugarUnCamino * mejorCerca;
  }

  // camino largo y perros (lo que ya da puntos va en "puntos")
  const largo = largoCamino(e, id);
  v += P.porCamino * Math.min(largo, 10);
  const gc = e.granCamino;
  if (gc?.jugador !== id && largo >= 3 && largo >= (gc?.largo ?? 4) - 1) v += P.granCaminoCerca;
  v += P.perro * j.perrosJugados;
  const ja = e.jauria;
  if (ja?.jugador !== id && j.perrosJugados >= 1 && j.perrosJugados >= (ja?.perros ?? 2) - 1) v += P.jauriaCerca;

  // cartas
  if (propias) {
    const VC = VALOR_CARTA(P);
    for (const c of j.desarrollo) v += VC[c.tipo] ?? 0;
    v += valorManoCompleta(e, id, j.recursos, P);
  } else {
    v += P.cartaOculta * (j.desarrollo.total || 0);
    const n = totalCartas(j.recursos);
    v += P.porCarta * Math.min(n, 7) - (n > 7 ? P.excesoDeCartas * (n - 7) : 0) + 1.2;
  }
  return v;
}

/** Valor relativo: lo propio menos lo del rival más fuerte (y un poco del promedio). Para la búsqueda. */
export function valorRelativo(e, yo, P = PESOS_DIFICIL) {
  if (e.ganador) return e.ganador === yo ? P.gana : -P.gana;
  const mio = valorJugador(e, yo, P);
  if (!P.rivalMax && !P.rivalProm) return mio;
  let max = -Infinity, s = 0, n = 0;
  for (const j of e.jugadores) {
    if (j.id === yo) continue;
    const x = valorJugador(e, j.id, P);
    max = Math.max(max, x); s += x; n++;
  }
  return mio - P.rivalMax * max - P.rivalProm * (s / n);
}

/** Valor esperado de una carta de desarrollo sin ver, para decidir si comprar. */
export function valorCartaEsperada(prob, P = PESOS_DIFICIL) {
  const VC = VALOR_CARTA(P);
  return Object.entries(prob).reduce((s, [t, p]) => s + p * (t === 'monumento' ? P.punto : VC[t] ?? 0), 0);
}

export { pipsHex, puedeCamino };

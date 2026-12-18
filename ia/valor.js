// Función de valor y cálculos compartidos por los bots (Medio, y luego Difícil y Diablo).
// Trabaja sobre la VISTA del bot (vistaPara): nunca usa cartas ajenas ni el mazo.

import { RECURSOS, COSTOS, PUNTITOS } from '../motor/datos.js';
import { puedePoblado, puedeCamino, puntos, jugadorPorId, totalCartas, quedanMazo, tasaBanco } from '../motor/reglas.js';

// Pesos ajustables (tabla de configuración, no código).
export const PESOS_MEDIO = {
  recurso: { madera: 1, arcilla: 1, lana: 0.85, heno: 1.05, mineral: 1.05 },
  recursoNuevo: 2.2,      // bono por un recurso que todavía no produce
  puerto31: 1.2,
  puerto21: 0.35,         // por cada puntito propio de ese recurso
  objetivo: { ciudad: 3.4, poblado: 3.1, camino: 1.5, desarrollo: 1.3 },
  porFaltante: 0.9,
  porCarta: 0.08,
  excesoDeCartas: 0.3,    // castigo por carta arriba de 7 (riesgo del 7)
  umbralTrato: 0.25,      // cuánto debe mejorar su mano para aceptar un trato
  umbralOferta: 0.5,      // cuánto debe mejorar su mano para proponer un trato
};

// Ofertas que proponen los bots: pocas por turno para no cansar a las personas con ventanas.
export const OFERTAS_BOT = { porTurno: 1 };

export const pipsHex = (e, h) => (e.terrenos[h] === 'desierto' || !e.numeros[h] ? 0 : PUNTITOS[e.numeros[h]]);

/** Puntitos por recurso que produce un jugador. */
export function produccion(e, jugId, { contarMapache = true } = {}) {
  const p = Object.fromEntries(RECURSOS.map((r) => [r, 0]));
  for (const [v, ed] of Object.entries(e.edificios)) {
    if (ed.jugador !== jugId) continue;
    for (const h of e.tablero.vertices[v].hexes) {
      if (!contarMapache && h === e.mapache) continue;
      const t = e.terrenos[h];
      if (t !== 'desierto') p[t] += pipsHex(e, h) * (ed.tipo === 'ciudad' ? 2 : 1);
    }
  }
  return p;
}

/** Qué tan bueno es un vértice para poblar, según lo que ya produce el jugador. */
export function valorVertice(e, jugId, v, prod = produccion(e, jugId), P = PESOS_MEDIO) {
  const V = e.tablero.vertices[v];
  let val = 0;
  const nuevos = new Set();
  for (const h of V.hexes) {
    const t = e.terrenos[h];
    if (t === 'desierto') continue;
    const pp = pipsHex(e, h) * (h === e.mapache ? 0.4 : 1);
    val += pp * P.recurso[t];
    if (!prod[t] && pp) nuevos.add(t);
  }
  val += nuevos.size * P.recursoNuevo;
  if (V.puerto) {
    const tipo = e.tablero.puertos[V.puerto].tipo;
    if (tipo === '3:1') val += P.puerto31;
    else val += P.puerto21 * (prod[tipo] + V.hexes.filter((h) => e.terrenos[h] === tipo).reduce((s, h) => s + pipsHex(e, h), 0));
  }
  return val;
}

/** Lugares libres donde el jugador podría poblar si llega con caminos (regla de distancia). */
export const lugarLibre = (e, v) => puedePoblado(e, null, v, true);

/** Valor de construir un camino en la arista a: a qué buen lugar acerca. */
export function valorCamino(e, jugId, a, prod = produccion(e, jugId)) {
  const T = e.tablero;
  let mejor = 0;
  for (const w of T.aristas[a].vertices) {
    const ed = e.edificios[w];
    if (ed && ed.jugador !== jugId) continue;
    const propio = T.vertices[w].aristas.some((x) => x !== a && e.caminos[x] === jugId) || ed?.jugador === jugId;
    if (propio) continue; // es el extremo que ya está conectado
    if (lugarLibre(e, w)) mejor = Math.max(mejor, valorVertice(e, jugId, w, prod));
    for (const a2 of T.vertices[w].aristas) {
      if (a2 === a || e.caminos[a2]) continue;
      const x = T.aristas[a2].vertices.find((y) => y !== w);
      if (lugarLibre(e, x)) mejor = Math.max(mejor, 0.55 * valorVertice(e, jugId, x, prod));
    }
  }
  return mejor;
}

export const faltantes = (costo, rec) => Object.entries(costo).reduce((s, [r, n]) => s + Math.max(0, n - (rec[r] || 0)), 0);

/** Lo que el jugador puede querer construir ahora, con su valor. */
export function objetivos(e, jugId, P = PESOS_MEDIO) {
  const j = jugadorPorId(e, jugId);
  const out = [];
  const T = e.tablero;
  const misPoblados = Object.values(e.edificios).filter((ed) => ed.jugador === jugId && ed.tipo === 'poblado').length;
  if (j.piezas.ciudad > 0 && misPoblados) out.push({ que: 'ciudad', valor: P.objetivo.ciudad });
  const hayLugar = j.piezas.poblado > 0 && Object.keys(T.vertices).some((v) => puedePoblado(e, jugId, v));
  if (hayLugar) out.push({ que: 'poblado', valor: P.objetivo.poblado });
  if (j.piezas.camino > 0 && j.piezas.poblado > 0 && !hayLugar) {
    const prod = produccion(e, jugId);
    const util = Object.keys(T.aristas).some((a) => puedeCamino(e, jugId, a) && valorCamino(e, jugId, a, prod) > 2);
    if (util) out.push({ que: 'camino', valor: P.objetivo.camino + (j.piezas.poblado > 0 ? 0.6 : 0) });
  }
  if (quedanMazo(e) > 0) out.push({ que: 'desarrollo', valor: P.objetivo.desarrollo });
  return out.map((o) => ({ ...o, costo: COSTOS[o.que] }));
}

/** Valor de una mano de recursos para el jugador: qué tan cerca deja su mejor objetivo. */
export function valorMano(e, jugId, rec, objs = objetivos(e, jugId), P = PESOS_MEDIO) {
  const total = RECURSOS.reduce((s, r) => s + rec[r], 0);
  let mejor = 0;
  for (const o of objs) mejor = Math.max(mejor, o.valor - P.porFaltante * faltantes(o.costo, rec));
  return mejor + P.porCarta * Math.min(total, 7) - (total > 7 ? P.excesoDeCartas * (total - 7) : 0);
}

export function mejorObjetivo(e, jugId, rec = jugadorPorId(e, jugId).recursos, P = PESOS_MEDIO) {
  let mejor = null;
  for (const o of objetivos(e, jugId, P)) {
    const s = o.valor - P.porFaltante * faltantes(o.costo, rec);
    if (!mejor || s > mejor.puntaje) mejor = { ...o, puntaje: s };
  }
  return mejor;
}

/** ¿Está alguien a 1–2 puntos de ganar? Los bots no comercian con él (puntos visibles). */
export function cercaDeGanar(e, jugId) {
  return puntos(e, jugId, { incluirOcultos: false }) >= e.config.puntosParaGanar - 2;
}

/** Cambio en el valor de la mano si acepta la oferta abierta. */
export function gananciaOferta(e, jugId, P = PESOS_MEDIO) {
  return gananciaTrato(e, jugId, e.comercio.da, e.comercio.pide, P);
}

/** Cambio en el valor de la mano si recibe `recibe` y da `da`. */
export function gananciaTrato(e, jugId, recibe, da, P = PESOS_MEDIO) {
  const j = jugadorPorId(e, jugId);
  const antes = { ...j.recursos };
  const despues = Object.fromEntries(RECURSOS.map((r) => [r, antes[r] + (recibe[r] || 0) - (da[r] || 0)]));
  if (RECURSOS.some((r) => despues[r] < 0)) return -Infinity;
  const objs = objetivos(e, jugId, P);
  return valorMano(e, jugId, despues, objs, P) - valorMano(e, jugId, antes, objs, P);
}

/** Tratos que un bot puede proponer: 1 carta por 1, o 2 por 1 de lo que le sobra (si el banco no se lo da 2:1). */
export function candidatasOferta(e, jugId) {
  const mano = jugadorPorId(e, jugId).recursos;
  const nada = () => Object.fromEntries(RECURSOS.map((r) => [r, 0]));
  const out = [];
  for (const s of RECURSOS) {
    for (const r of RECURSOS) {
      if (r === s || mano[r] < 1) continue;
      out.push({ da: { ...nada(), [r]: 1 }, pide: { ...nada(), [s]: 1 } });
      if (mano[r] >= 3 && tasaBanco(e, jugId, r) > 2) out.push({ da: { ...nada(), [r]: 2 }, pide: { ...nada(), [s]: 1 } });
    }
  }
  return out;
}

const mismaOferta = (a, b) => RECURSOS.every((r) => (a.da[r] || 0) === (b.da[r] || 0) && (a.pide[r] || 0) === (b.pide[r] || 0));

/** Ofertas que el jugador ya hizo en este turno (son públicas: están en la bitácora). */
export function ofertasDelTurno(e, jugId) {
  const out = [];
  for (let i = e.bitacora.length - 1; i >= 0 && e.bitacora[i].turno === e.turno; i--) {
    const ev = e.bitacora[i];
    if (ev.tipo === 'oferta' && ev.jugador === jugId) out.push(ev.datos);
  }
  return out;
}

/**
 * Oferta que un bot propone en su turno, o null. Solo propone cambios que le completan algo que construir. `ganancia(recibe, da)` mide cuánto mejora su mano;
 * `destinos(oferta, g)` dice a quién se la hace (vacío = a nadie). Nunca repite una oferta del mismo
 * turno ni pasa de OFERTAS_BOT.porTurno (ni del máximo de la sala).
 */
export function proponerTrato(e, jugId, { ganancia, umbral, destinos }) {
  if (e.fase !== 'principal' || e.comercio) return null;
  if (e.ofertasTurno >= Math.min(OFERTAS_BOT.porTurno, e.config.maxOfertasPorTurno)) return null;
  const hechas = ofertasDelTurno(e, jugId);
  // solo si el cambio le deja construir algo ahora mismo (así no llena de ventanas a las personas)
  const mano = jugadorPorId(e, jugId).recursos;
  const objs = objetivos(e, jugId).filter((o) => faltantes(o.costo, mano) > 0);
  if (!objs.length) return null;
  let mejor = null, mv = umbral;
  for (const o of candidatasOferta(e, jugId)) {
    if (hechas.some((h) => mismaOferta(h, o))) continue;
    const tras = Object.fromEntries(RECURSOS.map((r) => [r, mano[r] + o.pide[r] - o.da[r]]));
    if (!objs.some((x) => faltantes(x.costo, tras) === 0)) continue;
    // a igual ganancia, mejor dar 1 que 2
    const g = ganancia(o.pide, o.da) - 0.01 * totalCartas(o.da);
    if (g < mv) continue;
    const para = destinos(o, g);
    if (!para.length) continue;
    mv = g; mejor = { tipo: 'proponerOferta', para, da: o.da, pide: o.pide };
  }
  return mejor;
}

/** A quién le ofrece Medio: a quien tiene cartas, produce lo que pide y no está a 1–2 puntos de ganar. */
export function destinosSimples(e, jugId, oferta) {
  const pide = RECURSOS.find((r) => oferta.pide[r]);
  return e.jugadores.filter((j) => j.id !== jugId && totalCartas(j.recursos) > 0 && !cercaDeGanar(e, j.id) && produccion(e, j.id)[pide] > 0).map((j) => j.id);
}

export { totalCartas, tasaBanco };

// Cuenta de cartas: lo que un bot puede deducir de la bitácora pública sobre las manos ajenas.
// Trabaja sobre la VISTA del bot: usa solo eventos que ese jugador vio (producción, compras,
// tratos, comercio con el banco, robos en los que participó, embargos...). Lo que no se ve
// (un descarte, un robo entre otros dos) se reparte en proporción a lo que se cree que tenían.

import { RECURSOS, COSTOS, TABLEROS } from '../motor/datos.js';
import { jugadorPorId, totalCartas, puntos } from '../motor/reglas.js';

const vacio = () => Object.fromEntries(RECURSOS.map((r) => [r, 0]));
const suma = (h) => RECURSOS.reduce((s, r) => s + h[r], 0);

function quitarProporcional(h, k) {
  const s = suma(h);
  if (s <= 0) return vacio();
  const f = Math.max(0, 1 - k / s);
  const quitado = vacio();
  for (const r of RECURSOS) { quitado[r] = h[r] * (1 - f); h[r] *= f; }
  return quitado;
}

const cuenta = new WeakMap(); // memo por vista: varias decisiones del mismo turno la reusan

/** Mano estimada (con decimales) de cada jugador. La propia es exacta. */
export function estimarManos(e, yo) {
  const memo = cuenta.get(e);
  if (memo && memo.yo === yo) return memo.manos;
  const m = Object.fromEntries(e.jugadores.map((j) => [j.id, vacio()]));
  const sumar = (id, cartas, signo = 1) => {
    if (!id || !m[id] || !cartas) return;
    for (const r of RECURSOS) m[id][r] += signo * (cartas[r] || 0);
  };
  const pagar = (id, cartas) => {
    if (!m[id]) return;
    for (const r of RECURSOS) m[id][r] = Math.max(0, m[id][r] - (cartas[r] || 0));
  };
  for (const ev of e.bitacora) {
    const d = ev.datos || {};
    switch (ev.tipo) {
      case 'colocacionInicial': sumar(ev.jugador, d.recibe); break;
      case 'produccion': for (const [id, rec] of Object.entries(d.recibido || {})) sumar(id, rec); break;
      case 'construir': if (!d.gratis) pagar(ev.jugador, COSTOS[d.tipo]); break;
      case 'compraDesarrollo': pagar(ev.jugador, COSTOS.desarrollo); break;
      case 'comercioBanco':
        pagar(ev.jugador, { [d.da]: d.tasa * d.veces });
        sumar(ev.jugador, { [d.recibe]: d.veces });
        break;
      case 'trato':
        pagar(ev.jugador, d.da); sumar(ev.jugador, d.recibe);
        pagar(d.con, d.recibe); sumar(d.con, d.da);
        break;
      case 'descarte': if (m[ev.jugador]) quitarProporcional(m[ev.jugador], d.cantidad); break;
      case 'robo': {
        const v = m[d.victima];
        if (!v || !m[ev.jugador]) break;
        if (d.recurso) { v[d.recurso] = Math.max(0, v[d.recurso] - 1); m[ev.jugador][d.recurso] += 1; }
        else sumar(ev.jugador, quitarProporcional(v, 1));
        break;
      }
      case 'embargo':
        for (const id of Object.keys(m)) if (id !== ev.jugador) m[id][d.recurso] = 0;
        if (m[ev.jugador]) m[ev.jugador][d.recurso] += d.total;
        break;
      case 'jugarDesarrollo':
        if (d.carta === 'tesoro' && d.recursos) for (const r of d.recursos) sumar(ev.jugador, { [r]: 1 });
        break;
      default: break;
    }
  }
  // ajustar al total que sí se ve; la mano propia es exacta
  for (const j of e.jugadores) {
    const h = m[j.id];
    if (j.id === yo || typeof j.recursos.total !== 'number') { for (const r of RECURSOS) h[r] = j.recursos[r]; continue; }
    const T = j.recursos.total;
    const s = suma(h);
    if (s > T) { for (const r of RECURSOS) h[r] *= T / s; }
    else if (s < T) {
      // lo que falta se reparte según lo que produce, o parejo
      const base = s > 0 ? h : Object.fromEntries(RECURSOS.map((r) => [r, 1]));
      const sb = suma(base);
      const falta = T - s;
      for (const r of RECURSOS) h[r] += (falta * base[r]) / sb;
    }
  }
  cuenta.set(e, { yo, manos: m });
  return m;
}

/** Cartas de desarrollo que el jugador no ha visto (en manos ajenas o en el mazo), por tipo. */
export function desarrolloDesconocido(e, yo) {
  const comp = { ...TABLEROS[e.tipoTablero].desarrollo };
  const yoJ = jugadorPorId(e, yo);
  const quitar = (t) => { if (comp[t] > 0) comp[t]--; };
  if (Array.isArray(yoJ.desarrollo)) yoJ.desarrollo.forEach((c) => quitar(c.tipo));
  for (const ev of e.bitacora) if (ev.tipo === 'jugarDesarrollo') quitar(ev.datos.carta); // las propias ya jugadas también
  // con el mazo sin fin las cuentas pueden no cuadrar: entonces vale la proporción del mazo completo
  const total = Object.values(comp).reduce((s, n) => s + n, 0);
  return total > 0 ? comp : { ...TABLEROS[e.tipoTablero].desarrollo };
}

/** Probabilidad de cada tipo en una carta de desarrollo que no se ha visto. */
export function probDesarrollo(e, yo) {
  const comp = desarrolloDesconocido(e, yo);
  const total = Object.values(comp).reduce((s, n) => s + n, 0);
  return Object.fromEntries(Object.entries(comp).map(([t, n]) => [t, n / total]));
}

/** Puntos que se cree que tiene un jugador: los visibles más los monumentos que probablemente esconde. */
export function puntosEstimados(e, yo, id) {
  const j = jugadorPorId(e, id);
  if (id === yo || Array.isArray(j.desarrollo)) return puntos(e, id);
  const p = probDesarrollo(e, yo).monumento || 0;
  return puntos(e, id, { incluirOcultos: false }) + (j.desarrollo.total || 0) * p;
}

/** Quién va arriba según lo que se ve (sin contarse a sí mismo). */
export function lider(e, yo) {
  let mejor = null, mp = -1;
  for (const j of e.jugadores) {
    if (j.id === yo) continue;
    const p = puntosEstimados(e, yo, j.id);
    if (p > mp) { mp = p; mejor = j.id; }
  }
  return { id: mejor, puntos: mp };
}

export { totalCartas };

// Vista por jugador: lo que ese jugador puede ver del estado.
// El servidor nunca manda el estado completo; manda esto.

import { RECURSOS } from './datos.js';

export function vistaPara(estado, jugadorId) {
  const v = structuredClone(estado);
  delete v.semilla;
  v.mazo = { quedan: estado.mazo.length };
  for (const j of v.jugadores) {
    if (j.id === jugadorId) continue;
    j.recursos = { total: RECURSOS.reduce((s, r) => s + j.recursos[r], 0) };
    j.desarrollo = { total: j.desarrollo.length };
  }
  if (v.armado && !v.armado.visibles) v.armado.bolsa = { quedan: v.armado.bolsa.length };
  v.bitacora = v.bitacora.map((ev) => ocultarEvento(ev, jugadorId));
  return v;
}

function ocultarEvento(ev, yo) {
  if (ev.tipo === 'compraDesarrollo' && ev.jugador !== yo) return { ...ev, datos: {} };
  if (ev.tipo === 'robo' && ev.jugador !== yo && ev.datos.victima !== yo) return { ...ev, datos: { victima: ev.datos.victima } };
  return ev;
}

// Vista por jugador: lo que ese jugador puede ver del estado.
// El servidor nunca manda el estado completo; manda esto.

import { RECURSOS } from './datos.js';

export function vistaPara(estado, jugadorId) {
  const v = structuredClone(estado);
  delete v.semilla;
  // también sirve sobre una vista ya hecha (en línea, la pantalla solo tiene la vista)
  v.mazo = Array.isArray(estado.mazo) ? { quedan: estado.mazo.length } : { quedan: estado.mazo.quedan };
  for (const j of v.jugadores) {
    if (j.id === jugadorId || typeof j.recursos.total === 'number') continue;
    j.recursos = { total: RECURSOS.reduce((s, r) => s + j.recursos[r], 0) };
    j.desarrollo = { total: j.desarrollo.length };
  }
  if (v.armado && !v.armado.visibles && Array.isArray(v.armado.bolsa)) v.armado.bolsa = { quedan: v.armado.bolsa.length };
  // robo boca abajo: el orden de las cartas solo lo ve la víctima
  if (v.robo && v.robo.victima !== jugadorId && Array.isArray(v.robo.orden)) v.robo.orden = { quedan: v.robo.orden.length };
  v.bitacora = v.bitacora.map((ev) => ocultarEvento(ev, jugadorId));
  return v;
}

function ocultarEvento(ev, yo) {
  if (ev.tipo === 'compraDesarrollo' && ev.jugador !== yo) return { ...ev, datos: {} };
  if (ev.tipo === 'robo' && ev.jugador !== yo && ev.datos.victima !== yo) return { ...ev, datos: { victima: ev.datos.victima } };
  return ev;
}

// Determinización: a partir de la VISTA del bot arma un estado completo "posible" para simular.
// Las manos ajenas salen de la cuenta de cartas (ia/cartas.js), las cartas de desarrollo ajenas y
// el mazo salen de las cartas que el bot no ha visto, y los dados futuros de una semilla nueva.
// El bot nunca ve el estado real: cada mundo es una suposición distinta y la búsqueda promedia.

import { RECURSOS } from '../motor/datos.js';
import { copiar } from '../motor/reglas.js';
import { estimarManos, desarrolloDesconocido } from './cartas.js';

function sacar(pesos, azar) {
  const claves = Object.keys(pesos);
  const total = claves.reduce((s, k) => s + pesos[k], 0);
  let x = azar() * total;
  for (const k of claves) { x -= pesos[k]; if (x <= 0) return k; }
  return claves[claves.length - 1];
}

export function determinizar(vista, yo, azar = Math.random) {
  const w = {};
  for (const k of Object.keys(vista)) {
    if (k === 'tablero') w.tablero = vista.tablero;
    else if (k === 'bitacora') w.bitacora = [];
    else w[k] = copiar(vista[k]);
  }
  w.semilla = Math.floor(azar() * 2 ** 32);

  const manos = estimarManos(vista, yo);
  for (const j of w.jugadores) {
    if (j.id === yo || typeof j.recursos.total !== 'number') continue;
    const T = j.recursos.total;
    const pesos = Object.fromEntries(RECURSOS.map((r) => [r, manos[j.id][r] + 0.03]));
    const mano = Object.fromEntries(RECURSOS.map((r) => [r, 0]));
    for (let k = 0; k < T; k++) {
      const r = sacar(pesos, azar);
      mano[r]++;
      pesos[r] = Math.max(0.03, pesos[r] - 1);
    }
    j.recursos = mano;
  }

  // cartas de desarrollo: las ajenas en mano y el mazo salen de lo que no se ha visto
  const bolsa = desarrolloDesconocido(vista, yo);
  const tomar = () => {
    const disponibles = Object.fromEntries(Object.entries(bolsa).filter(([, n]) => n > 0));
    const t = Object.keys(disponibles).length ? sacar(disponibles, azar) : 'perroGuardian';
    if (bolsa[t] > 0) bolsa[t]--;
    return t;
  };
  for (const j of w.jugadores) {
    if (Array.isArray(j.desarrollo)) continue;
    // turnos de compra de cada jugador (los eventos se ven aunque oculten la carta)
    const compras = vista.bitacora.filter((ev) => ev.tipo === 'compraDesarrollo' && ev.jugador === j.id).map((ev) => ev.turno);
    const n = j.desarrollo.total || 0;
    const turnos = compras.slice(-n);
    j.desarrollo = Array.from({ length: n }, (_, i) => ({ tipo: tomar(), compradaEnTurno: turnos[i] ?? 0 }));
  }
  const quedan = typeof vista.mazo?.quedan === 'number' ? vista.mazo.quedan : (vista.mazo?.length || 0);
  w.mazo = Array.from({ length: quedan }, tomar);
  if (w.armado?.bolsa && !Array.isArray(w.armado.bolsa)) w.armado = null; // los bots no simulan el armado
  return w;
}

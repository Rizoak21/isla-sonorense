// Bot Principiante: elige al azar entre las jugadas legales, con preferencia por construir.
import { accionesLegales } from '../motor/reglas.js';

const PESOS = {
  colocarInicial: 1, iniciarEspiral: 1, colocarFicha: 1, tirarDados: 1, descartar: 1, moverMapache: 1, robar: 1,
  caminoGratis: 1, responderOferta: 1, cerrarOferta: 5, cancelarOferta: 1,
  construir: 6, comprarDesarrollo: 3, jugarDesarrollo: 2, comerciarBanco: 1.5, terminarTurno: 1, pasar: 1,
};
const PESO_CONSTRUIR = { ciudad: 4, poblado: 3, camino: 1 };

export function elegirAccion(estado, jugadorId, azar = Math.random) {
  const opciones = accionesLegales(estado, jugadorId);
  if (!opciones.length) return null;
  // agrupar por tipo para que 100 caminos posibles no pesen más que terminar el turno
  const grupos = {};
  for (const o of opciones) {
    const k = o.tipo === 'construir' ? `construir:${o.que}` : o.tipo;
    (grupos[k] ||= []).push(o);
  }
  const claves = Object.keys(grupos);
  const peso = (k) => (k.startsWith('construir:') ? PESOS.construir * PESO_CONSTRUIR[k.split(':')[1]] : PESOS[k] ?? 1);
  const total = claves.reduce((s, k) => s + peso(k), 0);
  let x = azar() * total;
  for (const k of claves) {
    x -= peso(k);
    if (x <= 0) return grupos[k][Math.floor(azar() * grupos[k].length)];
  }
  const g = grupos[claves[claves.length - 1]];
  return g[Math.floor(azar() * g.length)];
}

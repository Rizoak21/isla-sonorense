// Bot Principiante: elige al azar entre las jugadas legales, con preferencia por construir.
// Recibe la vista del bot (vistaPara): no ve cartas ajenas.
import { accionesLegales, jugadorEnTurno } from '../motor/reglas.js';
import { cercaDeGanar, gananciaOferta } from './valor.js';
import { ofrecerTrato } from './medio.js';

const PESOS = {
  colocarInicial: 1, iniciarEspiral: 1, colocarFicha: 1, tirarDados: 1, descartar: 1, moverMapache: 1, robar: 1,
  caminoGratis: 1, responderOferta: 1, cerrarOferta: 5, cancelarOferta: 1,
  construir: 6, comprarDesarrollo: 3, jugarDesarrollo: 2, comerciarBanco: 1.5, terminarTurno: 1, pasar: 1,
};
const PESO_CONSTRUIR = { ciudad: 4, poblado: 3, camino: 1 };

export function elegirAccion(estado, jugadorId, azar = Math.random) {
  const opciones = accionesLegales(estado, jugadorId);
  if (!opciones.length) return null;
  // ofertas: nunca con quien está a 1–2 puntos de ganar; si no, acepta a veces aunque le convenga poco
  if (opciones.some((o) => o.tipo === 'responderOferta')) {
    const puede = opciones.some((o) => o.tipo === 'responderOferta' && o.acepta);
    if (!puede || cercaDeGanar(estado, estado.comercio.de)) return { tipo: 'responderOferta', acepta: false };
    const g = gananciaOferta(estado, jugadorId);
    return { tipo: 'responderOferta', acepta: azar() < (g > 0 ? 0.75 : g > -0.6 ? 0.35 : 0.08) };
  }
  // a veces propone un trato (como Medio, pero solo uno por turno y no siempre)
  if (estado.fase === 'principal' && !estado.comercio && !estado.ofertasTurno && jugadorEnTurno(estado) === jugadorId && azar() < 0.25) {
    const oferta = ofrecerTrato(estado, jugadorId);
    if (oferta) return oferta;
  }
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

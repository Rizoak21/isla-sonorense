// Punto único para pedirle una jugada a un bot según su dificultad.
// Siempre recibe la vista del bot, nunca el estado completo.
import { elegirAccion as principiante } from './principiante.js';
import { elegirAccion as medio } from './medio.js';

export const DIFICULTADES = { principiante: 'Principiante', medio: 'Medio' };
const BOTS = { principiante, medio };

export function elegirJugada(vista, jugadorId, dificultad = 'medio') {
  return (BOTS[dificultad] || medio)(vista, jugadorId);
}

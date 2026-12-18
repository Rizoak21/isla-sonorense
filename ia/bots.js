// Punto único para pedirle una jugada a un bot según su dificultad.
// Siempre recibe la vista del bot, nunca el estado completo.
import { elegirAccion as principiante } from './principiante.js';
import { elegirAccion as medio } from './medio.js';
import { elegirAccion as dificil } from './dificil.js';
import { elegirAccion as diablo, AJUSTES_DIABLO } from './diablo.js';

export const DIFICULTADES = { principiante: 'Principiante', medio: 'Medio', dificil: 'Difícil', diablo: 'Diablo' };
const BOTS = { principiante, medio, dificil, diablo };

/** ajustes: solo para Diablo (p. ej. { tiempoMs } para pensar menos en las pruebas). */
export function elegirJugada(vista, jugadorId, dificultad = 'medio', ajustes) {
  if (dificultad === 'diablo') return diablo(vista, jugadorId, { ...AJUSTES_DIABLO, ...ajustes });
  return (BOTS[dificultad] || medio)(vista, jugadorId);
}

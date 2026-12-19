// Punto único para pedirle una jugada a un bot según su dificultad.
// Siempre recibe la vista del bot, nunca el estado completo.
import { accionesLegales, cartasEnRobo } from '../motor/reglas.js';
import { elegirAccion as principiante } from './principiante.js';
import { elegirAccion as medio } from './medio.js';
import { elegirAccion as dificil } from './dificil.js';
import { elegirAccion as diablo, AJUSTES_DIABLO } from './diablo.js';

export const DIFICULTADES = { principiante: 'Principiante', medio: 'Medio', dificil: 'Difícil', diablo: 'Diablo' };
const BOTS = { principiante, medio, dificil, diablo };

/** ajustes: solo para Diablo (p. ej. { tiempoMs } para pensar menos en las pruebas). */
export function elegirJugada(vista, jugadorId, dificultad = 'medio', ajustes) {
  // armado del tablero a mano: un bot coloca al azar (dónde empieza la espiral, sentido y fichas)
  if (vista.fase === 'armado') {
    const l = accionesLegales(vista, jugadorId);
    return l[Math.floor(Math.random() * l.length)] || null;
  }
  // robo boca abajo: como una persona, primero levanta una carta al azar (la víctima la ve) y luego se la lleva
  if (vista.fase === 'robarCarta' && vista.robo.ladron === jugadorId && vista.robo.etapa === 'elegir') {
    if (vista.robo.apunta != null) return { tipo: 'elegirCarta', posicion: vista.robo.apunta };
    return { tipo: 'apuntarCarta', posicion: Math.floor(Math.random() * cartasEnRobo(vista)) };
  }
  if (dificultad === 'diablo') return diablo(vista, jugadorId, { ...AJUSTES_DIABLO, ...ajustes });
  return (BOTS[dificultad] || medio)(vista, jugadorId);
}

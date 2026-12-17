// Web Worker de los bots: piensa fuera del hilo de la pantalla para no congelarla.
import { elegirJugada } from './bots.js';

self.onmessage = ({ data }) => {
  const { pedido, vista, jugador, dificultad } = data;
  try {
    self.postMessage({ pedido, accion: elegirJugada(vista, jugador, dificultad) });
  } catch (err) {
    self.postMessage({ pedido, error: String(err?.message || err) });
  }
};

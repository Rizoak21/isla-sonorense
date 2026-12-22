// Reglas de la sala (las elige el anfitrión): valores por defecto, limpieza y paso a la config del motor.
// Lo usan la pantalla (anfitrión e invitados) y el servidor; sin DOM ni red.

import { COLORES } from './datos.js';

/** Código de sala: 5 caracteres sin letras que se confundan (ni 0/O ni 1/I/L). */
export const LETRAS_SALA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const codigoValido = (c) => typeof c === 'string' && c.length === 5 && [...c].every((x) => LETRAS_SALA.includes(x));

export const NIVELES = ['principiante', 'medio', 'dificil', 'diablo'];

export const REGLAS_DEFECTO = {
  jugadores: 4,
  puntos: 10,
  velocidad: 'normal',
  mapacheAmistoso: false,
  bancoLimitado: false,
  seisYOcho: false,
  nombrar: true,          // nombres personalizados para los poblados
  especial: false,        // construcción especial (solo 5–6)
  repartoDoble: true,
  ordenPuntos: true,
  desarrolloLibre: false, // Sin límites
  desarrolloPorTurno: 1,  // cartas de desarrollo que se pueden jugar por turno (0 = sin tope)
  relojTurno: 120,        // segundos por decisión en línea (0 = sin límite)
  // armado del tablero: 'sistema' o el número de asiento (0 = anfitrión) de quien pone las fichas
  colocaRecursos: 'sistema',
  recursosVisibles: false, // false = a ciegas: sale una ficha al azar de la bolsa
  colocaNumeros: 'sistema',
  numerosVisibles: false,
  colocaPuertos: 'sistema', // 'sistema' = al azar en cada partida
  puertosVisibles: false,
};

/** Tiempos de la sala en línea, en milisegundos. */
export const TIEMPOS_SALA = {
  aceptar: 90_000,        // para aceptar las reglas al entrar o cuando el anfitrión cambia algo
  oferta: 45_000,         // por oferta entre jugadores
  contraoferta: 15_000,   // cada contraoferta le suma tiempo a la oferta
  ofertaTope: 60_000,     // sin pasar de esto lo que le queda
  roboAcomodar: 10_000,   // robo boca abajo: la víctima acomoda sus cartas
  roboElegir: 15_000,     // y quien roba elige una
  armadoInicio: 20_000,   // armado a mano: para elegir dónde empieza la espiral y hacia dónde
  armadoFicha: 10_000,    // y para cada ficha; si no, el sistema pone una al azar
  gracia: 60_000,         // antes de empezar: cuánto se guarda el asiento de quien se desconecta
  inactiva: 6 * 3600_000, // la sala se borra tras estas horas sin actividad
  trasFin: 30 * 60_000,   // y media hora después de terminar la partida
};

/** Nuevo vencimiento de una oferta cuando llega una contraoferta: +15 s, sin quedar más de 60 s. */
export const venceTrasContra = (vence, ahora) => Math.max(vence, Math.min(vence + TIEMPOS_SALA.contraoferta, ahora + TIEMPOS_SALA.ofertaTope));

/** Opciones de "Desarrollo por turno" (0 = sin tope). */
export const CARTAS_POR_TURNO = [1, 2, 3, 4, 5, 0];

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const entre = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Math.round(Number(v)))) : d);

/** Deja solo valores válidos (lo que manda la pantalla nunca se usa tal cual). */
export function limpiarReglas(r = {}) {
  const d = REGLAS_DEFECTO;
  const jugadores = entre(r.jugadores, 3, 6, d.jugadores);
  return {
    jugadores,
    puntos: entre(r.puntos, 8, 20, d.puntos),
    velocidad: ['lenta', 'normal', 'rapida'].includes(r.velocidad) ? r.velocidad : d.velocidad,
    mapacheAmistoso: bool(r.mapacheAmistoso, d.mapacheAmistoso),
    bancoLimitado: bool(r.bancoLimitado, d.bancoLimitado),
    seisYOcho: bool(r.seisYOcho, d.seisYOcho),
    nombrar: bool(r.nombrar, d.nombrar),
    especial: bool(r.especial, d.especial),
    repartoDoble: bool(r.repartoDoble, d.repartoDoble),
    ordenPuntos: bool(r.ordenPuntos, d.ordenPuntos),
    desarrolloLibre: bool(r.desarrolloLibre, d.desarrolloLibre),
    desarrolloPorTurno: CARTAS_POR_TURNO.includes(Number(r.desarrolloPorTurno)) ? Number(r.desarrolloPorTurno) : d.desarrolloPorTurno,
    relojTurno: [0, 60, 90, 120, 180, 300].includes(Number(r.relojTurno)) ? Number(r.relojTurno) : d.relojTurno,
    colocaRecursos: asientoColoca(r.colocaRecursos, jugadores),
    recursosVisibles: bool(r.recursosVisibles, d.recursosVisibles),
    colocaNumeros: asientoColoca(r.colocaNumeros, jugadores),
    numerosVisibles: bool(r.numerosVisibles, d.numerosVisibles),
    colocaPuertos: asientoColoca(r.colocaPuertos, jugadores),
    puertosVisibles: bool(r.puertosVisibles, d.puertosVisibles),
  };
}

/** Quién pone las fichas: 'sistema' o un asiento que exista (0 = anfitrión). */
function asientoColoca(v, jugadores) {
  const n = Number(v);
  return v !== 'sistema' && v !== null && v !== '' && Number.isInteger(n) && n >= 0 && n < jugadores ? n : 'sistema';
}

/** Id de jugador del motor para quien coloca (el asiento i es el jugador j{i+1}). */
export const jugadorQueColoca = (v) => (v === 'sistema' || v == null ? 'sistema' : `j${Number(v) + 1}`);

/** Config del motor a partir de las reglas de la sala. */
export function configDeReglas(r) {
  return {
    puntosParaGanar: r.puntos,
    mapacheAmistoso: r.mapacheAmistoso,
    bancoLimitado: r.bancoLimitado,
    seisYOchoJuntos: r.seisYOcho,
    construccionEspecial: r.especial,
    repartoDoble: r.repartoDoble !== false,
    nombresPersonalizados: r.nombrar !== false,
    colocaRecursos: jugadorQueColoca(r.colocaRecursos),
    recursosVisibles: !!r.recursosVisibles,
    colocaNumeros: jugadorQueColoca(r.colocaNumeros),
    numerosVisibles: !!r.numerosVisibles,
    colocaPuertos: jugadorQueColoca(r.colocaPuertos),
    puertosVisibles: !!r.puertosVisibles,
    desarrolloPorTurno: CARTAS_POR_TURNO.includes(r.desarrolloPorTurno) ? r.desarrolloPorTurno : 1,
    ...(r.desarrolloLibre ? { mazoIlimitado: true, piezasIlimitadas: true } : {}),
  };
}

/** Nombre de jugador: sin etiquetas ni espacios de más, de 1 a 14 letras. */
export function limpiarNombre(n, defecto = 'Invitado') {
  const t = String(n ?? '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return t || defecto;
}

export const colorValido = (c) => COLORES.includes(c);

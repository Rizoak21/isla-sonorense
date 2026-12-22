// Bot Difícil: función de valor completa + reglas tácticas.
// En su turno prueba cada jugada legal en un mundo posible (su mano exacta; las ajenas según la
// cuenta de cartas) y se queda con la que deja la mejor posición. Tácticas: mapache al líder,
// robar a quien más probablemente tenga lo que le falta, embargo del recurso que más juntan los
// demás, rechazar tratos que ayudan al líder, planear puertos, Gran camino y La jauría.

import { RECURSOS, COSTOS } from '../motor/datos.js';
import { crearAzar } from '../motor/azar.js';
import {
  accionesLegales, quienesActuan, terminosTrato, aplicar, jugadorPorId, jugadorEnTurno, puntos, totalCartas, tasaBanco, tipoPuerto,
} from '../motor/reglas.js';
import { produccion, valorVertice, valorCamino, pipsHex, cercaDeGanar, proponerTrato, contrasPosibles, jugadaRobo } from './valor.js';
import { PESOS_DIFICIL, valorJugador, valorManoCompleta, valorCartaEsperada } from './evaluar.js';
import { estimarManos, probDesarrollo, puntosEstimados, lider } from './cartas.js';
import { determinizar } from './mundo.js';

const P = PESOS_DIFICIL;

const mejorPor = (lista, f) => {
  let m = null, mv = -Infinity;
  for (const x of lista) { const v = f(x); if (v > mv) { mv = v; m = x; } }
  return m;
};

/** Un mundo posible y fijo para esta vista (misma vista → mismo mundo). */
const mundos = new WeakMap();
export function mundoDe(vista, yo) {
  let w = mundos.get(vista);
  if (!w) {
    const azar = crearAzar((vista.version * 2654435761 + vista.turno) >>> 0);
    w = determinizar(vista, yo, () => azar.siguiente());
    mundos.set(vista, w);
  }
  return w;
}

export function elegirAccion(e, yo) {
  const legales = accionesLegales(e, yo);
  if (!legales.length) return null;
  const de = (tipo) => legales.filter((a) => a.tipo === tipo);
  const enTurno = jugadorEnTurno(e) === yo;

  switch (e.fase) {
    case 'armado': return legales[0];
    case 'colocacion': return colocacion(e, yo, legales);
    case 'tirar': return antesDeTirar(e, yo, legales) || de('tirarDados')[0];
    case 'descartar': return { tipo: 'descartar', cartas: descarte(e, yo, e.descartes[yo]) };
    case 'mapache': return mejorPor(de('moverMapache'), (a) => valorMapache(e, yo, a.hex));
    case 'robar': return mejorPor(de('robar'), (a) => valorRobo(e, yo, a.victima));
    case 'caminosGratis': return mejorPor(de('caminoGratis'), (a) => valorTras(e, yo, a));
    case 'construccionEspecial': return mejorJugada(e, yo, legales, { tipo: 'pasar' }).accion;
    case 'robarCarta': return jugadaRobo(legales);
    case 'principal': {
      if (!enTurno) {
        if (de('responderOferta').length) return contestarOferta(e, yo, de('responderOferta'));
        return legales[0];
      }
      if (e.comercio) return cerrarOCancelar(e, yo, de('cerrarOferta')) || de('cancelarOferta')[0] || legales[0];
      const m = mejorJugada(e, yo, legales, { tipo: 'terminarTurno' });
      return (!CONSTRUYE.has(m.accion.tipo) && ofrecerTrato(e, yo)) || m.accion;
    }
    default: return legales[0];
  }
}

// ---------------------------------------------------------------- valor de una jugada

/** Valor de la posición después de una jugada (con sus pasos obligados: mapache, robo, caminos gratis). */
export function valorTras(vista, yo, accion) {
  const w = mundoDe(vista, yo);
  let r;
  try { r = aplicar(w, yo, accion).estado; } catch { return -Infinity; }
  if (r.ganador === yo) return P.gana;
  // compra: la carta que salió en este mundo se cambia por su valor esperado
  let extra = 0;
  if (accion.tipo === 'comprarDesarrollo') {
    const j = jugadorPorId(r, yo);
    j.desarrollo.pop();
    extra = valorCartaEsperada(probDesarrollo(vista, yo));
  }
  // pasos que siguen en el mismo turno
  for (let k = 0; k < 6 && r.fase !== 'fin'; k++) {
    if (r.fase === 'mapache') {
      const h = mejorPor(accionesLegales(r, yo), (a) => valorMapache(r, yo, a.hex));
      r = aplicar(r, yo, h).estado;
    } else if (r.fase === 'robar') {
      const v = mejorPor(accionesLegales(r, yo), (a) => valorRobo(r, yo, a.victima));
      r = aplicar(r, yo, v).estado;
    } else if (r.fase === 'robarCarta') {
      // si le roba a una persona: ella acomoda y el bot toma una al azar
      const quien = quienesActuan(r)[0];
      r = aplicar(r, quien, jugadaRobo(accionesLegales(r, quien))).estado;
    } else if (r.fase === 'caminosGratis') {
      const c = mejorPor(accionesLegales(r, yo), (a) => valorCamino(r, yo, a.id, produccion(r, yo)) + 0.01 * Math.random());
      r = aplicar(r, yo, c).estado;
    } else break;
  }
  if (r.ganador === yo) return P.gana;
  return valorJugador(r, yo) + extra;
}

/** Elige la mejor jugada legal comparada contra no hacer nada (terminar turno o pasar). */
export function mejorJugada(e, yo, legales, nada) {
  const w = mundoDe(e, yo);
  const base = valorJugador(w, yo);
  let mejor = nada, mv = base + 0.15, lista = [];
  for (const a of legales) {
    if (a.tipo === 'terminarTurno' || a.tipo === 'pasar') continue;
    if (a.tipo === 'jugarDesarrollo' && !valeJugar(e, yo, a)) continue;
    const v = valorTras(e, yo, a) + bonoTactico(e, yo, a);
    lista.push({ accion: a, valor: v });
    if (v > mv) { mv = v; mejor = a; }
  }
  // planes de dos o más pasos: cambiar con el banco y luego construir
  for (const plan of planesConBanco(e, yo, legales)) {
    lista.push({ accion: plan.accion, valor: plan.valor, plan: true });
    if (plan.valor > mv) { mv = plan.valor; mejor = plan.accion; }
  }
  return { accion: mejor, valor: mv, base, lista };
}

/**
 * Planes "cambio con el banco + construcción": para cada cosa que podría construir, ve si con
 * cambios al banco (de lo que le sobra, a la mejor tasa) le alcanza. Si sí, simula los cambios y
 * la construcción y devuelve el valor final con el primer cambio como jugada.
 */
function planesConBanco(e, yo, legales) {
  if (!legales.some((a) => a.tipo === 'comerciarBanco')) return [];
  const j = jugadorPorId(e, yo);
  const out = [];
  for (const que of ['ciudad', 'poblado', 'desarrollo', 'camino']) {
    const costo = COSTOS[que];
    const rec = { ...j.recursos };
    const faltan = RECURSOS.filter((r) => (costo[r] || 0) > rec[r]);
    if (!faltan.length) continue; // ya alcanza: lo ve la búsqueda directa
    const cambios = [];
    let ok = true;
    for (const r of faltan) {
      for (let n = rec[r]; n < costo[r]; n++) {
        // de qué recurso sobrante sale (el que más sobra tras la tasa)
        const da = mejorPor(RECURSOS.filter((x) => x !== r && rec[x] - (costo[x] || 0) >= tasaBanco(e, yo, x)),
          (x) => rec[x] - (costo[x] || 0) - tasaBanco(e, yo, x));
        if (!da) { ok = false; break; }
        rec[da] -= tasaBanco(e, yo, da);
        rec[r] += 1;
        cambios.push({ tipo: 'comerciarBanco', da, recibe: r });
      }
      if (!ok) break;
    }
    if (!ok || !cambios.length || cambios.length > 3) continue;
    // simular en el mundo supuesto
    let w = mundoDe(e, yo);
    try { for (const c of cambios) w = aplicar(w, yo, c).estado; } catch { continue; }
    const opciones = accionesLegales(w, yo).filter((a) => (que === 'desarrollo' ? a.tipo === 'comprarDesarrollo' : a.tipo === 'construir' && a.que === que));
    if (!opciones.length) continue;
    let mejorV = -Infinity;
    for (const a of opciones) {
      let r;
      try { r = aplicar(w, yo, a).estado; } catch { continue; }
      let v = r.ganador === yo ? P.gana : valorJugador(r, yo);
      if (a.tipo === 'comprarDesarrollo') { jugadorPorId(r, yo).desarrollo.pop(); v = valorJugador(r, yo) + valorCartaEsperada(probDesarrollo(e, yo)); }
      mejorV = Math.max(mejorV, v);
    }
    if (mejorV > -Infinity) out.push({ accion: cambios[0], valor: mejorV - 0.05 * cambios.length });
  }
  return out;
}

function valeJugar(e, yo, a) {
  // el perro se juega cuando conviene (mapache encima, La jauría); no "por valor"
  if (a.carta === 'perroGuardian') return perroConviene(e, yo);
  return true;
}

function bonoTactico(e, yo, a) {
  if (a.tipo === 'jugarDesarrollo') {
    if (a.carta === 'embargo') return valorEmbargo(e, yo, a.recurso);
    // mover el mapache y La jauría ya cuentan en valorTras; un poco extra por estorbarle a alguien
    if (a.carta === 'perroGuardian') return 0.5;
  }
  return 0;
}

// ---------------------------------------------------------------- colocación inicial

/** Puntitos totales de cada recurso en el tablero: lo escaso vale más. */
function escasez(e) {
  const tot = Object.fromEntries(RECURSOS.map((r) => [r, 0]));
  for (const h of e.tablero.ordenHexes) if (e.terrenos[h] !== 'desierto') tot[e.terrenos[h]] += pipsHex(e, h);
  const prom = RECURSOS.reduce((s, r) => s + tot[r], 0) / RECURSOS.length;
  return Object.fromEntries(RECURSOS.map((r) => [r, Math.min(1.5, Math.max(0.7, (prom / Math.max(1, tot[r])) ** 0.5))]));
}

// Colocación inicial. Medido en ligas de 200 partidas: el valor simple del lugar (puntitos, recursos nuevos,
// puerto) juega mejor que sumarle parejas heno+mineral o puertos cercanos; 'extras' queda para probar.
export const COLOCA = { modo: 'simple', parejas: 1, puertoCerca: 0.35, repetido: 1 };

export function valorLugarInicial(e, yo, v, prod = produccion(e, yo)) {
  const T = e.tablero;
  const V = T.vertices[v];
  let val = valorVertice(e, yo, v, prod);
  if (COLOCA.modo === 'extras') {
    const despues = { ...prod };
    for (const h of V.hexes) if (e.terrenos[h] !== 'desierto') despues[e.terrenos[h]] += pipsHex(e, h);
    const tiene = (r) => despues[r] > 0;
    if (tiene('heno') && tiene('mineral')) val += 0.8 * COLOCA.parejas;
    if (tiene('madera') && tiene('arcilla')) val += 0.6 * COLOCA.parejas;
    for (const a of V.aristas) {
      const x = T.aristas[a].vertices.find((y) => y !== v);
      const px = T.vertices[x].puerto;
      if (!px || e.edificios[x] || V.puerto) continue;
      const tipo = tipoPuerto(e, px);
      val += COLOCA.puertoCerca * (tipo === '3:1' ? 1 : 0.3 * despues[tipo]);
    }
    const nums = V.hexes.map((h) => e.numeros[h]).filter(Boolean);
    if (new Set(nums).size < nums.length) val -= COLOCA.repetido;
  }
  return val;
}

function colocacion(e, yo, legales) {
  const prod = produccion(e, yo);
  const vertices = [...new Set(legales.map((a) => a.vertice))];
  const v = mejorPor(vertices, (x) => valorLugarInicial(e, yo, x, prod) + Math.random() * 0.2);
  return caminoInicial(e, yo, v, legales, prod);
}

export function caminoInicial(e, yo, v, legales, prod = produccion(e, yo)) {
  const opciones = legales.filter((a) => a.vertice === v);
  const sim = { ...e, edificios: { ...e.edificios, [v]: { jugador: yo, tipo: 'poblado' } } };
  return mejorPor(opciones, (a) => valorCamino(sim, yo, a.arista, prod) + Math.random() * 0.05);
}

// ---------------------------------------------------------------- perro, mapache, robo

function mapacheMeEstorba(e, yo) {
  const h = e.mapache;
  if (!h || !pipsHex(e, h)) return false;
  return e.tablero.hexes[h].vertices.some((v) => e.edificios[v]?.jugador === yo);
}

function perroConviene(e, yo) {
  const j = jugadorPorId(e, yo);
  const perros = j.perrosJugados + 1;
  const ja = e.jauria;
  const ganaJauria = perros >= 3 && ja?.jugador !== yo && (!ja || perros > ja.perros);
  if (ganaJauria) return true;
  if (mapacheMeEstorba(e, yo)) return true;
  // pelear La jauría con tiempo: si alguien ya tiene 2+ perros y yo voy cerca
  const maxAjeno = Math.max(0, ...e.jugadores.filter((x) => x.id !== yo).map((x) => x.perrosJugados));
  if (perros >= 2 && maxAjeno >= perros - 1 && ja?.jugador !== yo) return true;
  // castigar al líder si está cerca de ganar
  const l = lider(e, yo);
  return l.puntos >= e.config.puntosParaGanar - 3;
}

function antesDeTirar(e, yo, legales) {
  const perro = legales.find((a) => a.tipo === 'jugarDesarrollo' && a.carta === 'perroGuardian');
  if (perro && (mapacheMeEstorba(e, yo) || ganaConPerro(e, yo))) return perro;
  return null;
}

function ganaConPerro(e, yo) {
  const j = jugadorPorId(e, yo);
  const perros = j.perrosJugados + 1;
  const ja = e.jauria;
  if (!(perros >= 3 && ja?.jugador !== yo && (!ja || perros > ja.perros))) return false;
  return puntos(e, yo) + 2 >= e.config.puntosParaGanar;
}

export function valorMapache(e, yo, hex) {
  const pp = pipsHex(e, hex);
  const meta = e.config.puntosParaGanar;
  const manos = estimarManos(e, yo);
  let val = 0;
  const victimas = new Set();
  for (const v of e.tablero.hexes[hex].vertices) {
    const ed = e.edificios[v];
    if (!ed) continue;
    const peso = ed.tipo === 'ciudad' ? 2 : 1;
    if (ed.jugador === yo) { val -= pp * peso * 2 + 3; continue; }
    const pts = puntosEstimados(e, yo, ed.jugador);
    // más castigo mientras más cerca de ganar
    val += pp * peso * (1 + (pts / meta) * 2.5 + (pts >= meta - 2 ? 2 : 0));
    victimas.add(ed.jugador);
  }
  // lo que se puede robar
  let mejorRobo = 0;
  for (const id of victimas) mejorRobo = Math.max(mejorRobo, valorRoboMano(e, yo, id, manos));
  return val + mejorRobo + Math.random() * 0.01;
}

function necesidad(e, yo) {
  // cuánto le sirve una carta de cada recurso: mejora de la mano al recibirla
  const j = jugadorPorId(e, yo);
  const base = valorManoCompleta(e, yo, j.recursos);
  return Object.fromEntries(RECURSOS.map((r) => [r, valorManoCompleta(e, yo, { ...j.recursos, [r]: j.recursos[r] + 1 }) - base]));
}

function valorRoboMano(e, yo, id, manos = estimarManos(e, yo)) {
  const j = jugadorPorId(e, id);
  const n = totalCartas(j.recursos);
  if (!n) return 0;
  const h = manos[id];
  const s = RECURSOS.reduce((x, r) => x + h[r], 0) || 1;
  const nec = necesidad(e, yo);
  let v = 0.6;
  for (const r of RECURSOS) v += (h[r] / s) * Math.max(0, nec[r]) * 2;
  return v;
}

function valorRobo(e, yo, id) {
  return valorRoboMano(e, yo, id) + 0.3 * puntosEstimados(e, yo, id) + 0.05 * totalCartas(jugadorPorId(e, id).recursos);
}

function valorEmbargo(e, yo, r) {
  const manos = estimarManos(e, yo);
  let total = 0;
  for (const j of e.jugadores) if (j.id !== yo) total += manos[j.id][r];
  // valorTras ya suma lo que se recibe en el mundo supuesto; aquí se premia quitárselo a los demás
  return 0.25 * total;
}

// ---------------------------------------------------------------- descarte y ofertas

export function descarte(e, yo, cuantas) {
  const j = jugadorPorId(e, yo);
  const tmp = { ...j.recursos };
  const out = Object.fromEntries(RECURSOS.map((r) => [r, 0]));
  for (let k = 0; k < cuantas; k++) {
    const r = mejorPor(RECURSOS.filter((x) => tmp[x] > 0), (x) => valorManoCompleta(e, yo, { ...tmp, [x]: tmp[x] - 1 }) + tmp[x] * 0.01);
    tmp[r]--; out[r]++;
  }
  return out;
}

/** Cuánto debe mejorar su mano para tratar con `otro`: al líder se le pide más; con quien va abajo, menos. */
function umbralTrato(e, yo, otro) {
  const l = lider(e, yo);
  const yoPts = puntos(e, yo);
  const suyos = puntosEstimados(e, yo, otro);
  let umbral = 0.3;
  if (otro === l.id && suyos >= yoPts) umbral += 0.6 + 0.3 * (suyos - yoPts);
  if (suyos >= e.config.puntosParaGanar - 3) umbral += 1;
  return umbral;
}

/** Cambio en su mano si recibe `recibe` y da `da` (-Infinity si no le alcanza). */
function gananciaTrato(e, yo, recibe, da) {
  const j = jugadorPorId(e, yo);
  const despues = Object.fromEntries(RECURSOS.map((r) => [r, j.recursos[r] + (recibe[r] || 0) - (da[r] || 0)]));
  if (RECURSOS.some((r) => despues[r] < 0)) return -Infinity;
  return valorManoCompleta(e, yo, despues) - valorManoCompleta(e, yo, j.recursos);
}

export function aceptaOferta(e, yo) {
  const c = e.comercio;
  if (cercaDeGanar(e, c.de)) return false;
  return gananciaTrato(e, yo, c.da, c.pide) >= umbralTrato(e, yo, c.de);
}

/** Trato hecho, la contraoferta cercana que más le conviene (pide más al líder) o Ni loco. */
function contestarOferta(e, yo, opciones) {
  if (aceptaOferta(e, yo)) return { tipo: 'responderOferta', acepta: true };
  const c = e.comercio;
  if (!cercaDeGanar(e, c.de)) {
    const g = (a) => gananciaTrato(e, yo, a.contra.pide, a.contra.da);
    const contra = mejorPor(contrasPosibles(e, yo, opciones), g);
    if (contra && g(contra) >= umbralTrato(e, yo, c.de)) return contra;
  }
  return { tipo: 'responderOferta', acepta: false };
}

const CONSTRUYE = new Set(['construir', 'comprarDesarrollo', 'jugarDesarrollo']);

/**
 * Propone un trato cuando no tiene nada mejor que construir: a cada rival que probablemente tenga lo
 * que pide (cuenta de cartas) y con quien el trato le conviene lo suficiente (al líder le pide más).
 */
export function ofrecerTrato(e, yo) {
  let manos = null; // la cuenta de cartas cuesta: solo si algún trato le conviene
  return proponerTrato(e, yo, {
    ganancia: (recibe, da) => gananciaTrato(e, yo, recibe, da),
    umbral: 0.45,
    destinos: (o, g) => {
      const pide = RECURSOS.find((r) => o.pide[r]);
      manos ||= estimarManos(e, yo);
      return e.jugadores.filter((j) => j.id !== yo && !cercaDeGanar(e, j.id) && manos[j.id][pide] >= 0.5 && g >= umbralTrato(e, yo, j.id)).map((j) => j.id);
    },
  });
}

/** Cuando juega por quien ofreció: cierra con quien aceptó o con la contraoferta que le convenga. */
function cerrarOCancelar(e, yo, cierres) {
  const valor = (a) => {
    if (cercaDeGanar(e, a.con)) return -Infinity;
    const t = terminosTrato(e.comercio, a.con);
    return gananciaTrato(e, yo, t.pide, t.da) - (e.comercio.respuestas[a.con] === 'contra' ? umbralTrato(e, yo, a.con) : 0);
  };
  const m = mejorPor(cierres, valor);
  return m && valor(m) >= 0 ? m : null;
}

export { tasaBanco, COSTOS };

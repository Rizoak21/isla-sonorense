// Bot Medio: función de valor simple. Recibe la vista del bot y elige entre las jugadas legales.
import { RECURSOS, COSTOS } from '../motor/datos.js';
import { accionesLegales, terminosTrato, jugadorPorId, jugadorEnTurno, puntos, totalCartas, tasaBanco, largoCamino } from '../motor/reglas.js';
import {
  PESOS_MEDIO as P, produccion, valorVertice, valorCamino, pipsHex, faltantes, mejorObjetivo, objetivos, valorMano,
  cercaDeGanar, gananciaOferta, gananciaTrato, proponerTrato, destinosSimples, contrasPosibles, jugadaRobo,
} from './valor.js';

const mejorPor = (lista, f) => {
  let m = null, mv = -Infinity;
  for (const x of lista) { const v = f(x); if (v > mv) { mv = v; m = x; } }
  return m;
};

export function elegirAccion(e, yo) {
  const legales = accionesLegales(e, yo);
  if (!legales.length) return null;
  const de = (tipo) => legales.filter((a) => a.tipo === tipo);
  const j = jugadorPorId(e, yo);
  const enTurno = jugadorEnTurno(e) === yo;

  switch (e.fase) {
    case 'armado': return legales[0];
    case 'colocacion': return colocacion(e, yo, legales);
    case 'tirar': return antesDeTirar(e, yo, legales) || de('tirarDados')[0];
    case 'descartar': return { tipo: 'descartar', cartas: descarte(e, yo, e.descartes[yo]) };
    case 'mapache': return mejorPor(de('moverMapache'), (a) => valorMapache(e, yo, a.hex));
    case 'robar': return mejorPor(de('robar'), (a) => {
      const v = jugadorPorId(e, a.victima);
      return totalCartas(v.recursos) + 0.5 * puntos(e, a.victima, { incluirOcultos: false });
    });
    case 'caminosGratis': {
      const prod = produccion(e, yo);
      return mejorPor(de('caminoGratis'), (a) => valorCamino(e, yo, a.id, prod) + Math.random() * 0.01);
    }
    case 'construccionEspecial': return construirAlgo(e, yo, legales, { especial: true }) || { tipo: 'pasar' };
    case 'robarCarta': return jugadaRobo(legales);
    case 'principal': {
      if (!enTurno) {
        if (de('responderOferta').length) return contestarOferta(e, yo, de('responderOferta'));
        return legales[0];
      }
      if (e.comercio) return cerrarOCancelar(e, yo, de('cerrarOferta')) || de('cancelarOferta')[0] || legales[0];
      return jugarCarta(e, yo, legales) || construirAlgo(e, yo, legales) || ofrecerTrato(e, yo) || comerciar(e, yo, legales) || { tipo: 'terminarTurno' };
    }
    default: return legales[0];
  }
}

// ---------------------------------------------------------------- colocación inicial

function colocacion(e, yo, legales) {
  const prod = produccion(e, yo);
  const vertices = [...new Set(legales.map((a) => a.vertice))];
  // ruido chico para que dos bots iguales no jueguen idéntico
  const v = mejorPor(vertices, (x) => valorVertice(e, yo, x, prod) + Math.random() * 0.3);
  const opciones = legales.filter((a) => a.vertice === v);
  // camino hacia el mejor lugar libre cercano (simulando que el poblado ya está)
  const sim = { ...e, edificios: { ...e.edificios, [v]: { jugador: yo, tipo: 'poblado' } } };
  return mejorPor(opciones, (a) => valorCamino(sim, yo, a.arista, prod) + Math.random() * 0.05);
}

// ---------------------------------------------------------------- dados y cartas

function antesDeTirar(e, yo, legales) {
  const perro = legales.find((a) => a.tipo === 'jugarDesarrollo' && a.carta === 'perroGuardian');
  if (perro && mapacheMeEstorba(e, yo)) return perro;
  return null;
}

function mapacheMeEstorba(e, yo) {
  const h = e.mapache;
  if (!h || !pipsHex(e, h)) return false;
  return e.tablero.hexes[h].vertices.some((v) => e.edificios[v]?.jugador === yo);
}

function jugarCarta(e, yo, legales) {
  const cartas = legales.filter((a) => a.tipo === 'jugarDesarrollo');
  if (!cartas.length) return null;
  const j = jugadorPorId(e, yo);
  const perro = cartas.find((a) => a.carta === 'perroGuardian');
  if (perro) {
    const misPerros = j.perrosJugados + 1;
    const pelearJauria = misPerros >= 3 && e.jauria?.jugador !== yo && (!e.jauria || misPerros > e.jauria.perros);
    if (mapacheMeEstorba(e, yo) || pelearJauria) return perro;
  }
  const obj = mejorObjetivo(e, yo);
  const tesoros = cartas.filter((a) => a.carta === 'tesoro');
  if (tesoros.length && obj) {
    const mejor = mejorPor(tesoros, (a) => {
      const rec = { ...j.recursos };
      a.recursos.forEach((r) => rec[r]++);
      return -faltantes(obj.costo, rec);
    });
    const rec = { ...j.recursos };
    mejor.recursos.forEach((r) => rec[r]++);
    if (faltantes(obj.costo, j.recursos) - faltantes(obj.costo, rec) >= 2 || faltantes(obj.costo, rec) === 0) return mejor;
  }
  const embargos = cartas.filter((a) => a.carta === 'embargo');
  if (embargos.length && obj) {
    const falta = RECURSOS.filter((r) => (obj.costo[r] || 0) > j.recursos[r]);
    if (falta.length) return embargos.find((a) => a.recurso === mejorPor(falta, (r) => (obj.costo[r] || 0) - j.recursos[r]));
  }
  const obra = cartas.find((a) => a.carta === 'obraPublica');
  if (obra && j.piezas.poblado > 0) {
    const prod = produccion(e, yo);
    const mejor = Math.max(0, ...Object.keys(e.tablero.aristas).map((a) => (e.caminos[a] ? 0 : valorCamino(e, yo, a, prod))));
    if (mejor > 4) return obra;
  }
  return null;
}

// ---------------------------------------------------------------- construir

function construirAlgo(e, yo, legales, { especial = false } = {}) {
  const j = jugadorPorId(e, yo);
  const cons = (que) => legales.filter((a) => a.tipo === 'construir' && a.que === que);
  const ciudades = cons('ciudad');
  if (ciudades.length) {
    return mejorPor(ciudades, (a) => e.tablero.vertices[a.id].hexes.reduce((s, h) => s + pipsHex(e, h) * (h === e.mapache ? 0.5 : 1), 0));
  }
  const prod = produccion(e, yo);
  const poblados = cons('poblado');
  if (poblados.length) return mejorPor(poblados, (a) => valorVertice(e, yo, a.id, prod));

  const obj = mejorObjetivo(e, yo);
  const caminos = cons('camino');
  if (caminos.length) {
    const mejor = mejorPor(caminos, (a) => valorCamino(e, yo, a.id, prod));
    const v = valorCamino(e, yo, mejor.id, prod);
    const sinLugar = !objetivos(e, yo).some((o) => o.que === 'poblado');
    // por el Gran camino: si ya va en 4 o más y no lo tiene
    const porGranCamino = largoCamino(e, yo) >= 4 && e.granCamino?.jugador !== yo && j.piezas.camino > 2;
    if ((sinLugar && v > 2 && j.piezas.poblado > 0) || porGranCamino) return mejor;
  }
  const compra = legales.find((a) => a.tipo === 'comprarDesarrollo');
  if (compra) {
    const total = totalCartas(j.recursos);
    if (obj?.que === 'desarrollo' || total > 7 || (!especial && obj && faltantes(obj.costo, j.recursos) >= 3)) return compra;
  }
  return null;
}

// ---------------------------------------------------------------- comercio con el banco

function comerciar(e, yo, legales) {
  const j = jugadorPorId(e, yo);
  const banco = legales.filter((a) => a.tipo === 'comerciarBanco');
  if (!banco.length) return null;
  const objs = objetivos(e, yo);
  const antes = valorMano(e, yo, j.recursos, objs);
  let mejor = null, mejorDelta = 0.2;
  for (const a of banco) {
    const t = tasaBanco(e, yo, a.da);
    const rec = { ...j.recursos };
    rec[a.da] -= t;
    rec[a.recibe] += 1;
    const d = valorMano(e, yo, rec, objs) - antes;
    if (d > mejorDelta) { mejorDelta = d; mejor = a; }
  }
  return mejor;
}

// ---------------------------------------------------------------- mapache, descarte, ofertas

export function valorMapache(e, yo, hex) {
  const pp = pipsHex(e, hex);
  let val = 0;
  const victimas = new Set();
  for (const v of e.tablero.hexes[hex].vertices) {
    const ed = e.edificios[v];
    if (!ed) continue;
    if (ed.jugador === yo) { val -= pp * (ed.tipo === 'ciudad' ? 2 : 1) * 1.5 + 2; continue; }
    const pts = puntos(e, ed.jugador, { incluirOcultos: false });
    val += pp * (ed.tipo === 'ciudad' ? 2 : 1) * (1 + pts / 5);
    victimas.add(ed.jugador);
  }
  for (const id of victimas) if (totalCartas(jugadorPorId(e, id).recursos) > 0) val += 1.5;
  return val + Math.random() * 0.01;
}

export function descarte(e, yo, cuantas) {
  const j = jugadorPorId(e, yo);
  const obj = mejorObjetivo(e, yo);
  const tmp = { ...j.recursos };
  const out = Object.fromEntries(RECURSOS.map((r) => [r, 0]));
  for (let k = 0; k < cuantas; k++) {
    // suelta primero lo que el objetivo no usa, y de eso lo que más tiene
    const r = mejorPor(RECURSOS.filter((x) => tmp[x] > 0), (x) => (tmp[x] - (obj?.costo[x] || 0)) * 10 + tmp[x]);
    tmp[r]--; out[r]++;
  }
  return out;
}

export function aceptaOferta(e, yo) {
  if (cercaDeGanar(e, e.comercio.de)) return false;
  return gananciaOferta(e, yo) >= P.umbralTrato;
}

/** Trato hecho si le conviene; si no, la mejor contraoferta cercana que sí le convenga; si no, Ni loco. */
function contestarOferta(e, yo, opciones) {
  if (aceptaOferta(e, yo)) return { tipo: 'responderOferta', acepta: true };
  if (!cercaDeGanar(e, e.comercio.de)) {
    const contra = mejorPor(contrasPosibles(e, yo, opciones), (a) => gananciaTrato(e, yo, a.contra.pide, a.contra.da));
    if (contra && gananciaTrato(e, yo, contra.contra.pide, contra.contra.da) >= P.umbralTrato) return contra;
  }
  return { tipo: 'responderOferta', acepta: false };
}

/** Propone a los demás un cambio que le acerque a lo que quiere construir (antes de ir al banco). */
export function ofrecerTrato(e, yo) {
  const j = jugadorPorId(e, yo);
  const objs = objetivos(e, yo);
  const antes = valorMano(e, yo, j.recursos, objs);
  return proponerTrato(e, yo, {
    ganancia: (recibe, da) => valorMano(e, yo, Object.fromEntries(RECURSOS.map((r) => [r, j.recursos[r] + (recibe[r] || 0) - (da[r] || 0)])), objs) - antes,
    umbral: P.umbralOferta,
    destinos: (o) => destinosSimples(e, yo, o),
  });
}

/** Cuando juega por quien ofreció: cierra su propia oferta si alguien aceptó, o una contraoferta que le convenga. */
function cerrarOCancelar(e, yo, cierres) {
  const valor = (a) => {
    const t = terminosTrato(e.comercio, a.con);
    if (cercaDeGanar(e, a.con)) return -Infinity;
    return gananciaTrato(e, yo, t.pide, t.da) - (e.comercio.respuestas[a.con] === 'contra' ? P.umbralTrato : 0);
  };
  const m = mejorPor(cierres, valor);
  return m && valor(m) >= 0 ? m : null;
}

export { COSTOS };

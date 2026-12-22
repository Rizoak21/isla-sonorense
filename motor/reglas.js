// Motor de reglas: aplicar(estado, jugadorId, accion) -> { estado, eventos }.
// No dibuja ni usa la red: lo comparten el navegador, el servidor y los bots.
// Si la acción no es válida lanza ErrorDeJugada con un mensaje para mostrar.

import { RECURSOS, TABLEROS, COSTOS, PIEZAS, COLORES, NOMBRES_POBLADOS, GRUPO_CAJEME, CONFIG_DEFECTO } from './datos.js';
import { crearAzar } from './azar.js';
import {
  crearTopologia, colocarPuertos, repartirPuertos, ordenPuertos, armarAutomatico, fichasDelBorde, ordenEspiral, bolsas,
  terrenoPermitido, numeroPermitido,
} from './tablero.js';

export class ErrorDeJugada extends Error {}
const falla = (msg) => { throw new ErrorDeJugada(msg); };

const vacio = () => Object.fromEntries(RECURSOS.map((r) => [r, 0]));
// En una vista (vistaPara) las cartas ajenas llegan como { total } y el mazo como { quedan }.
export const totalCartas = (rec) => (typeof rec.total === 'number' ? rec.total : RECURSOS.reduce((s, r) => s + rec[r], 0));
export const quedanMazo = (e) => (Array.isArray(e.mazo) ? e.mazo.length : e.mazo.quedan);
const alcanza = (rec, costo) => Object.entries(costo).every(([r, n]) => rec[r] >= n);

// ---------------------------------------------------------------- crear partida

/**
 * jugadores: [{ id, nombre, tipo: 'humano'|'bot', dificultad }] en orden de asientos (sentido horario).
 * config: opciones de la sala (se completan con CONFIG_DEFECTO).
 */
export function crearPartida({ jugadores, config = {}, semilla = Date.now() }) {
  if (jugadores.length < 3 || jugadores.length > 6) falla('La partida es de 3 a 6 jugadores');
  const cfg = { ...CONFIG_DEFECTO, ...config };
  const tipo = jugadores.length >= 5 ? 'grande' : 'base';
  const datos = TABLEROS[tipo];
  const azar = crearAzar(semilla);

  const topo = crearTopologia(tipo);
  colocarPuertos(topo); // solo los lugares; qué puerto va en cada uno se decide en el armado

  // Sorteo: todos tiran 2 dados; si empatan en la suma más alta, solo ellos vuelven a tirar.
  const tiradas = [];
  let candidatos = jugadores.map((j) => j.id);
  while (candidatos.length > 1) {
    const ronda = candidatos.map((id) => {
      const d = [azar.entero(1, 6), azar.entero(1, 6)];
      return { jugador: id, dados: d, suma: d[0] + d[1] };
    });
    tiradas.push(ronda);
    const max = Math.max(...ronda.map((t) => t.suma));
    candidatos = ronda.filter((t) => t.suma === max).map((t) => t.jugador);
  }
  const asientos = jugadores.map((j) => j.id);
  const i0 = asientos.indexOf(candidatos[0]);
  const orden = asientos.slice(i0).concat(asientos.slice(0, i0)); // sentido horario desde el ganador

  const e = {
    version: 0,
    semilla: azar.semilla,
    config: cfg,
    tipoTablero: tipo,
    tablero: topo,
    terrenos: {},
    numeros: {},
    puertos: {},          // lugar de puerto -> '3:1' o recurso
    jugadores: jugadores.map((j, i) => ({
      id: j.id,
      nombre: j.nombre,
      color: j.color || COLORES[i],
      tipo: j.tipo || 'humano',
      dificultad: j.dificultad || null,
      recursos: vacio(),
      desarrollo: [],
      perrosJugados: 0,
      jugoDesarrolloEsteTurno: false,
      desarrollosEsteTurno: 0,
      piezas: { ...PIEZAS },
    })),
    orden,
    tiradasSorteo: tiradas,
    fase: 'armado',
    turno: 0,
    actual: 0,
    armado: null,
    colocacion: null,
    dados: null,
    mapache: null,
    volverA: null,
    robo: null,
    edificios: {},
    caminos: {},
    banco: cfg.bancoLimitado ? Object.fromEntries(RECURSOS.map((r) => [r, datos.cartasPorRecurso])) : null,
    mazo: azar.barajar(Object.entries(datos.desarrollo).flatMap(([t, n]) => Array(n).fill(t))),
    granCamino: null,
    jauria: null,
    descartes: {},
    caminosGratis: 0,
    especial: null,
    comercio: null,
    ofertasTurno: 0,
    nombresUsados: [],
    bitacora: [],
    ganador: null,
  };
  e.semilla = azar.semilla;
  registrar(e, null, 'sorteo', { tiradas, primero: orden[0] });
  iniciarArmado(e, 'terrenos');
  return e;
}

// ---------------------------------------------------------------- armado del tablero

/** Tipo del puerto de un lugar ('3:1' o un recurso); null mientras no se pone. */
export const tipoPuerto = (e, id) => e.puertos?.[id] ?? e.tablero.puertos[id]?.tipo ?? null;

// Etapas del armado, en orden: recursos, números y puertos.
const ETAPA = {
  terrenos: { quien: 'colocaRecursos', visibles: 'recursosVisibles', sigue: 'numeros' },
  numeros: { quien: 'colocaNumeros', visibles: 'numerosVisibles', sigue: 'puertos' },
  puertos: { quien: 'colocaPuertos', visibles: 'puertosVisibles', sigue: null },
};
const siguienteEtapa = (e, etapa) => (ETAPA[etapa].sigue ? iniciarArmado(e, ETAPA[etapa].sigue) : iniciarColocacion(e));

function iniciarArmado(e, etapa) {
  const quien = e.config[ETAPA[etapa].quien] ?? 'sistema';
  const visibles = !!e.config[ETAPA[etapa].visibles];
  if (quien === 'sistema' || !e.jugadores.some((j) => j.id === quien)) {
    const azar = crearAzar(e.semilla);
    if (etapa === 'puertos') {
      e.puertos = repartirPuertos(e.tablero, azar, e.config.puertos);
      e.semilla = azar.semilla;
      registrar(e, null, 'armado', { etapa: 'puertos', por: 'sistema' });
      return iniciarColocacion(e);
    }
    if (etapa === 'terrenos') {
      // armado automático completo de terrenos; los números se arman en su etapa
      const r = armarAutomatico(e.tablero, azar, e.config);
      e.terrenos = r.terrenos;
      if (e.config.colocaNumeros === 'sistema') e.numeros = r.numeros;
      e.semilla = azar.semilla;
      registrar(e, null, 'armado', { etapa: 'terrenos', por: 'sistema' });
      if (e.config.colocaNumeros === 'sistema') {
        registrar(e, null, 'armado', { etapa: 'numeros', por: 'sistema' });
        return iniciarArmado(e, 'puertos');
      }
      return iniciarArmado(e, 'numeros');
    }
    // números automáticos sobre terrenos ya colocados a mano
    const conNum = e.tablero.ordenHexes.filter((id) => e.terrenos[id] !== 'desierto');
    for (let intento = 0; intento < 500; intento++) {
      const bolsa = azar.barajar(bolsas(e.tipoTablero).numeros);
      const asig = {};
      let ok = true;
      for (const id of azar.barajar(conNum)) {
        const i = bolsa.findIndex((n) => numeroPermitido(e.tablero, asig, id, n, e.config.seisYOchoJuntos));
        if (i < 0) { ok = false; break; }
        asig[id] = bolsa.splice(i, 1)[0];
      }
      if (ok) {
        e.numeros = asig;
        for (const id of e.tablero.ordenHexes) if (e.terrenos[id] === 'desierto') e.numeros[id] = null;
        break;
      }
    }
    e.semilla = azar.semilla;
    registrar(e, null, 'armado', { etapa: 'numeros', por: 'sistema' });
    return iniciarArmado(e, 'puertos');
  }
  const b = bolsas(e.tipoTablero);
  e.fase = 'armado';
  const bolsa = etapa === 'terrenos' ? b.terrenos : etapa === 'numeros' ? b.numeros : TABLEROS[e.tipoTablero].puertos.slice();
  e.armado = { etapa, coloca: quien, visibles, orden: null, paso: 0, bolsa };
}

function armadoIniciarEspiral(e, jug, { hex, puerto, sentido }) {
  const a = e.armado;
  if (a.orden) falla(a.etapa === 'puertos' ? 'Los puertos ya empezaron' : 'La espiral ya empezó');
  if (sentido !== 'horario' && sentido !== 'antihorario') falla('Sentido no válido');
  if (a.etapa === 'puertos') {
    // puertos: desde cualquier muelle, alrededor de la costa
    if (!e.tablero.puertos[puerto]) falla('Toca uno de los muelles');
    a.orden = ordenPuertos(e.tablero, puerto, sentido);
    a.paso = 0;
    registrar(e, jug.id, 'espiral', { etapa: a.etapa, puerto, sentido });
    return;
  }
  if (!fichasDelBorde(e.tablero).includes(hex)) falla('La primera ficha va en el borde');
  let orden = ordenEspiral(e.tablero, hex, sentido);
  if (a.etapa === 'numeros') orden = orden.filter((id) => e.terrenos[id] !== 'desierto');
  a.orden = orden;
  a.paso = 0;
  registrar(e, jug.id, 'espiral', { etapa: a.etapa, hex, sentido });
}

function fichaPermitida(e, hexId, ficha, asig = null) {
  if (e.armado.etapa === 'puertos') return true; // cualquier puerto va en cualquier muelle
  return e.armado.etapa === 'terrenos'
    ? terrenoPermitido(e.tablero, asig || e.terrenos, hexId, ficha, e.config.maxIgualesJuntos)
    : numeroPermitido(e.tablero, asig || e.numeros, hexId, ficha, e.config.seisYOchoJuntos);
}

// ¿Se puede terminar el armado si en el paso actual se pone `ficha`? (búsqueda con límite)
function sePuedeTerminar(e, ficha) {
  const a = e.armado;
  if (a.etapa === 'puertos') return true;
  const asig = { ...(a.etapa === 'terrenos' ? e.terrenos : e.numeros) };
  const bolsa = a.bolsa.slice();
  bolsa.splice(bolsa.indexOf(ficha), 1);
  asig[a.orden[a.paso]] = ficha;
  if (a.etapa === 'numeros') return rojosCaben(e, asig, bolsa, a.orden.slice(a.paso + 1));
  let presupuesto = 20000;
  const buscar = (i) => {
    if (i >= a.orden.length) return true;
    if (--presupuesto <= 0) return true; // demasiado grande para revisar: se acepta
    const hex = a.orden[i];
    for (const f of [...new Set(bolsa)]) {
      if (!fichaPermitida(e, hex, f, asig)) continue;
      bolsa.splice(bolsa.indexOf(f), 1);
      asig[hex] = f;
      const ok = buscar(i + 1);
      delete asig[hex];
      bolsa.push(f);
      if (ok) return true;
    }
    return false;
  };
  return buscar(a.paso + 1);
}

// Números: solo importan los 6 y 8. ¿Caben los que quedan sin quedar pegados? (búsqueda exacta)
function rojosCaben(e, asig, bolsa, libres) {
  if (e.config.seisYOchoJuntos) return true;
  const H = e.tablero.hexes;
  const esRojo = (n) => n === 6 || n === 8;
  const faltan = bolsa.filter(esRojo).length;
  const candidatos = libres.filter((h) => !H[h].vecinos.some((v) => esRojo(asig[v])));
  const elegir = (i, quedan, usados) => {
    if (quedan === 0) return true;
    if (candidatos.length - i < quedan) return false;
    const h = candidatos[i];
    if (!H[h].vecinos.some((v) => usados.has(v))) {
      usados.add(h);
      if (elegir(i + 1, quedan - 1, usados)) return true;
      usados.delete(h);
    }
    return elegir(i + 1, quedan, usados);
  };
  return elegir(0, faltan, new Set());
}

/** Fichas que se pueden poner en el lugar actual sin romper reglas ni dejar el armado sin salida. */
export function fichasPermitidas(e) {
  const a = e.armado;
  const hexId = a.orden[a.paso];
  const unicas = [...new Set(a.bolsa)];
  const locales = unicas.filter((f) => fichaPermitida(e, hexId, f));
  const buenas = locales.filter((f) => sePuedeTerminar(e, f));
  return buenas.length ? buenas : locales.length ? locales : unicas;
}

function armadoColocar(e, jug, { ficha }, auto = false) {
  const a = e.armado;
  if (!a.orden) {
    // sin espiral: el sistema la empieza (pasa con colocarAuto al vencer el reloj)
    if (!auto) falla('Primero elige dónde empieza la espiral');
    const azar = crearAzar(e.semilla);
    const inicio = a.etapa === 'puertos' ? { puerto: azar.elegir(Object.keys(e.tablero.puertos)) } : { hex: azar.elegir(fichasDelBorde(e.tablero)) };
    armadoIniciarEspiral(e, jug, { ...inicio, sentido: azar.elegir(['horario', 'antihorario']) });
    e.semilla = azar.semilla;
  }
  const hexId = a.orden[a.paso];
  const permitidas = fichasPermitidas(e);
  let elegida;
  if (a.visibles && !auto) {
    if (!a.bolsa.includes(ficha)) falla('Esa ficha ya no está en la bolsa');
    if (!permitidas.includes(ficha)) falla('Esa ficha rompe una regla del armado en este lugar');
    elegida = ficha;
  } else {
    const azar = crearAzar(e.semilla);
    const opciones = a.bolsa.filter((f) => permitidas.includes(f));
    elegida = azar.elegir(opciones);
    e.semilla = azar.semilla;
  }
  a.bolsa.splice(a.bolsa.indexOf(elegida), 1);
  if (a.etapa === 'terrenos') e.terrenos[hexId] = elegida;
  else if (a.etapa === 'numeros') e.numeros[hexId] = elegida;
  else e.puertos[hexId] = elegida;
  registrar(e, jug.id, 'fichaColocada', { etapa: a.etapa, [a.etapa === 'puertos' ? 'puerto' : 'hex']: hexId, ficha: elegida, auto });
  a.paso++;
  if (a.paso >= a.orden.length) {
    if (a.etapa === 'numeros') for (const id of e.tablero.ordenHexes) if (e.terrenos[id] === 'desierto') e.numeros[id] = null;
    siguienteEtapa(e, a.etapa);
  }
}

// ---------------------------------------------------------------- colocación inicial

function iniciarColocacion(e) {
  e.armado = null;
  const desiertos = e.tablero.ordenHexes.filter((id) => e.terrenos[id] === 'desierto');
  const azar = crearAzar(e.semilla);
  e.mapache = azar.elegir(desiertos);
  e.semilla = azar.semilla;
  e.fase = 'colocacion';
  e.colocacion = { secuencia: e.orden.concat(e.orden.slice().reverse()), paso: 0 };
  e.actual = 0;
}

function colocarInicial(e, jug, { vertice, arista, nombre }) {
  const c = e.colocacion;
  if (!puedePoblado(e, jug.id, vertice, true)) falla('No puedes poner un poblado ahí (regla de distancia)');
  const ar = e.tablero.aristas[arista];
  if (!ar || !ar.vertices.includes(vertice) || e.caminos[arista]) falla('El camino debe salir de tu nuevo poblado');
  e.edificios[vertice] = { jugador: jug.id, tipo: 'poblado', nombre: nombrePoblado(e, nombre) };
  e.caminos[arista] = jug.id;
  gastarPieza(e, jug, 'poblado', -1);
  gastarPieza(e, jug, 'camino', -1);
  const segunda = c.paso >= e.orden.length;
  const reparte = segunda || e.config.repartoDoble;
  const ganados = vacio();
  if (reparte) {
    for (const h of e.tablero.vertices[vertice].hexes) {
      const t = e.terrenos[h];
      if (t !== 'desierto') ganados[t]++;
    }
    darDelBanco(e, jug, ganados);
  }
  registrar(e, jug.id, 'colocacionInicial', { vertice, arista, nombre: e.edificios[vertice].nombre, recibe: reparte ? ganados : null });
  c.paso++;
  if (c.paso >= c.secuencia.length) {
    e.colocacion = null;
    e.actual = 0;
    e.turno = 1;
    e.fase = 'tirar';
    recalcularGranCamino(e);
  }
}

// ---------------------------------------------------------------- utilidades de tablero

export function puedePoblado(e, jugId, v, inicial = false) {
  const V = e.tablero.vertices[v];
  if (!V || e.edificios[v]) return false;
  if (V.vecinos.some((x) => e.edificios[x])) return false;
  if (inicial) return true;
  return V.aristas.some((a) => e.caminos[a] === jugId);
}

export function puedeCamino(e, jugId, a) {
  const A = e.tablero.aristas[a];
  if (!A || e.caminos[a]) return false;
  return A.vertices.some((x) => {
    const ed = e.edificios[x];
    if (ed) return ed.jugador === jugId;
    return e.tablero.vertices[x].aristas.some((o) => o !== a && e.caminos[o] === jugId);
  });
}

/** En línea el nombre lo escribe otra persona: sin signos que la pantalla pueda tomar como código. */
const limpiarNombrePoblado = (n) => (typeof n === 'string' ? n.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20) : '');

function nombrePoblado(e, propuesto) {
  let n = limpiarNombrePoblado(propuesto);
  if (!e.config.nombresPersonalizados) n = '';
  if (!n) {
    const azar = crearAzar(e.semilla);
    const libres = (lista) => lista.filter((x) => !e.nombresUsados.includes(x));
    const cajeme = libres(NOMBRES_POBLADOS.slice(0, GRUPO_CAJEME));
    const resto = libres(NOMBRES_POBLADOS.slice(GRUPO_CAJEME));
    n = cajeme.length ? azar.elegir(cajeme) : resto.length ? azar.elegir(resto) : `Poblado ${e.nombresUsados.length + 1}`;
    e.semilla = azar.semilla;
  }
  e.nombresUsados.push(n);
  return n;
}

export function tasaBanco(e, jugId, recurso) {
  let tasa = 4;
  for (const p of Object.values(e.tablero.puertos)) {
    if (!p.vertices.some((v) => e.edificios[v]?.jugador === jugId)) continue;
    const tipo = tipoPuerto(e, p.id);
    if (tipo === '3:1') tasa = Math.min(tasa, 3);
    else if (tipo === recurso) tasa = 2;
  }
  return tasa;
}

function darDelBanco(e, jug, cartas) {
  for (const r of RECURSOS) {
    const n = cartas[r] || 0;
    if (!n) continue;
    if (e.banco) {
      if (e.banco[r] < n) falla(`El banco no tiene suficiente ${r}`);
      e.banco[r] -= n;
    }
    jug.recursos[r] += n;
  }
}

function pagarAlBanco(e, jug, cartas) {
  if (!alcanza(jug.recursos, cartas)) falla('No te alcanzan los recursos');
  for (const [r, n] of Object.entries(cartas)) {
    jug.recursos[r] -= n;
    if (e.banco) e.banco[r] += n;
  }
}

// ---------------------------------------------------------------- puntos y premios

export function puntos(e, jugId, { incluirOcultos = true } = {}) {
  let p = 0;
  for (const ed of Object.values(e.edificios)) if (ed.jugador === jugId) p += ed.tipo === 'ciudad' ? 2 : 1;
  if (e.granCamino?.jugador === jugId) p += 2;
  if (e.jauria?.jugador === jugId) p += 2;
  const des = jugadorPorId(e, jugId).desarrollo;
  if (incluirOcultos && Array.isArray(des)) p += des.filter((c) => c.tipo === 'monumento').length; // en una vista, los ajenos no se ven
  return p;
}

export function largoCamino(e, jugId) {
  const mias = Object.keys(e.caminos).filter((a) => e.caminos[a] === jugId);
  if (!mias.length) return 0;
  const T = e.tablero;
  let mejor = 0;
  const recorrer = (v, usadas, largo) => {
    mejor = Math.max(mejor, largo);
    const ed = e.edificios[v];
    if (largo > 0 && ed && ed.jugador !== jugId) return; // un edificio rival corta el camino
    for (const a of T.vertices[v].aristas) {
      if (e.caminos[a] !== jugId || usadas.has(a)) continue;
      const otro = T.aristas[a].vertices.find((x) => x !== v);
      usadas.add(a);
      recorrer(otro, usadas, largo + 1);
      usadas.delete(a);
    }
  };
  const inicios = new Set(mias.flatMap((a) => T.aristas[a].vertices));
  for (const v of inicios) recorrer(v, new Set(), 0);
  return mejor;
}

function recalcularGranCamino(e) {
  const largos = Object.fromEntries(e.jugadores.map((j) => [j.id, largoCamino(e, j.id)]));
  const max = Math.max(...Object.values(largos));
  const antes = e.granCamino?.jugador || null;
  let nuevo = null;
  if (max >= 5) {
    const conMax = Object.keys(largos).filter((id) => largos[id] === max);
    if (antes && largos[antes] === max) nuevo = antes;
    else if (conMax.length === 1) nuevo = conMax[0];
  }
  e.granCamino = nuevo ? { jugador: nuevo, largo: max } : null;
  if (nuevo !== antes) registrar(e, nuevo, 'granCamino', { de: antes, a: nuevo, largo: max });
}

function revisarJauria(e, jug) {
  if (jug.perrosJugados < 3) return;
  if (!e.jauria || (e.jauria.jugador !== jug.id && jug.perrosJugados > e.jauria.perros)) {
    const antes = e.jauria?.jugador || null;
    e.jauria = { jugador: jug.id, perros: jug.perrosJugados };
    registrar(e, jug.id, 'jauria', { de: antes, a: jug.id, perros: jug.perrosJugados });
  } else if (e.jauria.jugador === jug.id) {
    e.jauria.perros = jug.perrosJugados;
  }
}

/**
 * Cuánto le falta a un jugador para quedarse con un premio ('granCamino' o 'jauria'): lo que lleva, la meta y lo que falta.
 * La meta es el mínimo (5 caminos seguidos, 3 perros) o uno más que el rival que más lleva: empatar no basta.
 */
export function faltaPremio(e, jugId, premio) {
  const cuenta = (id) => (premio === 'jauria' ? jugadorPorId(e, id).perrosJugados : largoCamino(e, id));
  const llevas = cuenta(jugId);
  const dueno = e[premio]?.jugador || null;
  if (dueno === jugId) return { llevas, meta: llevas, falta: 0, dueno };
  const rival = Math.max(...e.jugadores.filter((j) => j.id !== jugId).map((j) => cuenta(j.id)));
  const minimo = premio === 'jauria' ? 3 : 5;
  const meta = rival >= minimo ? rival + 1 : minimo;
  return { llevas, meta, falta: meta - llevas, dueno };
}

function revisarVictoria(e) {
  if (e.fase === 'fin' || e.fase === 'armado' || e.fase === 'colocacion') return;
  const id = e.orden[e.actual];
  if (puntos(e, id) >= e.config.puntosParaGanar) {
    e.fase = 'fin';
    e.ganador = id;
    registrar(e, id, 'victoria', { puntos: puntos(e, id) });
  }
}

// ---------------------------------------------------------------- turno

export const jugadorPorId = (e, id) => e.jugadores.find((j) => j.id === id);
export const jugadorEnTurno = (e) => e.orden[e.actual];

/** Quién debe actuar ahora (para la interfaz y los bots). */
export function quienesActuan(e) {
  switch (e.fase) {
    case 'armado': return [e.armado.coloca];
    case 'colocacion': return [e.colocacion.secuencia[e.colocacion.paso]];
    case 'descartar': return Object.keys(e.descartes);
    case 'construccionEspecial': return [e.especial.pendientes[0]];
    case 'robarCarta': return [e.robo.etapa === 'acomodar' ? e.robo.victima : e.robo.ladron];
    case 'fin': return [];
    default: {
      const ids = [jugadorEnTurno(e)];
      if (e.fase === 'principal' && e.comercio) {
        for (const [id, r] of Object.entries(e.comercio.respuestas)) if (r === 'pendiente') ids.push(id);
      }
      return ids;
    }
  }
}

function tirarDados(e, jug) {
  const azar = crearAzar(e.semilla);
  const d = [azar.entero(1, 6), azar.entero(1, 6)];
  e.semilla = azar.semilla;
  e.dados = d;
  const suma = d[0] + d[1];
  registrar(e, jug.id, 'dados', { dados: d, suma });
  if (suma === 7) {
    e.descartes = {};
    for (const j of e.jugadores) {
      const n = totalCartas(j.recursos);
      if (n > 7) e.descartes[j.id] = Math.floor(n / 2);
    }
    e.volverA = 'principal';
    e.fase = Object.keys(e.descartes).length ? 'descartar' : 'mapache';
    return;
  }
  producir(e, suma);
  e.fase = 'principal';
}

function producir(e, suma) {
  const pedido = Object.fromEntries(e.jugadores.map((j) => [j.id, vacio()]));
  for (const h of e.tablero.ordenHexes) {
    if (e.numeros[h] !== suma || h === e.mapache) continue;
    const t = e.terrenos[h];
    for (const v of e.tablero.hexes[h].vertices) {
      const ed = e.edificios[v];
      if (ed) pedido[ed.jugador][t] += ed.tipo === 'ciudad' ? 2 : 1;
    }
  }
  const recibido = {};
  for (const r of RECURSOS) {
    const quienes = Object.keys(pedido).filter((id) => pedido[id][r] > 0);
    const total = quienes.reduce((s, id) => s + pedido[id][r], 0);
    if (!total) continue;
    if (e.banco && total > e.banco[r]) {
      // banco limitado: si no alcanza para todos, nadie recibe; si es uno solo, recibe lo que queda
      if (quienes.length === 1) pedido[quienes[0]][r] = e.banco[r];
      else { for (const id of quienes) pedido[id][r] = 0; registrar(e, null, 'bancoSinCartas', { recurso: r }); }
    }
    for (const id of quienes) {
      const n = pedido[id][r];
      if (!n) continue;
      jugadorPorId(e, id).recursos[r] += n;
      if (e.banco) e.banco[r] -= n;
      (recibido[id] ||= vacio())[r] += n;
    }
  }
  registrar(e, null, 'produccion', { suma, recibido });
}

function descartar(e, jug, { cartas }) {
  const debe = e.descartes[jug.id];
  if (debe == null) falla('No tienes que descartar');
  const total = RECURSOS.reduce((s, r) => s + (cartas?.[r] || 0), 0);
  if (total !== debe) falla(`Debes descartar exactamente ${debe} cartas`);
  if (RECURSOS.some((r) => !Number.isInteger(cartas[r] || 0) || (cartas[r] || 0) < 0)) falla('Cantidad no válida');
  pagarAlBanco(e, jug, Object.fromEntries(RECURSOS.map((r) => [r, cartas[r] || 0])));
  delete e.descartes[jug.id];
  registrar(e, jug.id, 'descarte', { cantidad: debe });
  if (!Object.keys(e.descartes).length) e.fase = 'mapache';
}

export function hexesMapachePermitidos(e) {
  const actualId = jugadorEnTurno(e);
  const todos = e.tablero.ordenHexes.filter((h) => h !== e.mapache);
  if (!e.config.mapacheAmistoso) return todos;
  const protegidos = new Set(e.jugadores.filter((j) => j.id !== actualId && puntos(e, j.id, { incluirOcultos: false }) <= 2).map((j) => j.id));
  const ok = todos.filter((h) => !e.tablero.hexes[h].vertices.some((v) => protegidos.has(e.edificios[v]?.jugador)));
  return ok.length ? ok : todos;
}

export function victimasPosibles(e, hex = e.mapache) {
  const actualId = jugadorEnTurno(e);
  const ids = new Set();
  for (const v of e.tablero.hexes[hex].vertices) {
    const ed = e.edificios[v];
    if (ed && ed.jugador !== actualId && totalCartas(jugadorPorId(e, ed.jugador).recursos) > 0) ids.add(ed.jugador);
  }
  return [...ids];
}

function moverMapache(e, jug, { hex }) {
  if (!hexesMapachePermitidos(e).includes(hex)) falla('El mapache no puede ir a esa ficha');
  e.mapache = hex;
  registrar(e, jug.id, 'mapache', { hex });
  if (victimasPosibles(e).length) e.fase = 'robar';
  else { e.fase = e.volverA; e.volverA = null; }
}

/**
 * Robo. Entre bots, se lleva una carta al azar en ese momento. Si roba o es robada una persona, las cartas
 * de la víctima se revuelven y pasan a la fase 'robarCarta': quien roba las ve boca abajo y elige una. Si la
 * víctima es persona, antes tiene unos segundos para acomodarlas (en línea el servidor lleva esos relojes).
 * Un bot que roba elige una posición al azar: nunca ve el orden.
 */
function robar(e, jug, { victima }) {
  const posibles = victimasPosibles(e);
  if (!posibles.includes(victima)) falla('No le puedes robar a ese jugador');
  const v = jugadorPorId(e, victima);
  const azar = crearAzar(e.semilla);
  const mano = RECURSOS.flatMap((x) => Array(v.recursos[x]).fill(x));
  if (jug.tipo !== 'humano' && v.tipo !== 'humano') {
    const r = azar.elegir(mano);
    e.semilla = azar.semilla;
    return llevarseCarta(e, jug, v, r, null);
  }
  e.robo = { ladron: jug.id, victima, orden: azar.barajar(mano), etapa: v.tipo === 'humano' ? 'acomodar' : 'elegir', apunta: null };
  e.semilla = azar.semilla;
  e.fase = 'robarCarta';
}

function llevarseCarta(e, jug, v, r, posicion) {
  v.recursos[r]--;
  jug.recursos[r]++;
  // la vista oculta el recurso a los demás
  registrar(e, jug.id, 'robo', posicion == null ? { victima: v.id, recurso: r } : { victima: v.id, recurso: r, posicion });
  e.robo = null;
  e.fase = e.volverA;
  e.volverA = null;
}

/** Cuántas cartas hay en el robo boca abajo (sobre el estado o sobre una vista, donde el orden va oculto). */
export function cartasEnRobo(e) {
  if (!e.robo) return 0;
  return Array.isArray(e.robo.orden) ? e.robo.orden.length : e.robo.orden.quedan;
}

/** La víctima cambia el orden de sus cartas: manda la mano completa en el orden nuevo. */
function acomodarCartas(e, jug, { orden }) {
  if (e.robo.etapa !== 'acomodar') falla('Ya no puedes acomodar tus cartas');
  if (!Array.isArray(orden) || orden.length !== e.robo.orden.length) falla('Ese orden no es válido');
  const cuenta = (l) => RECURSOS.map((r) => l.filter((x) => x === r).length).join();
  if (cuenta(orden) !== cuenta(e.robo.orden)) falla('Ese orden no es válido');
  e.robo.orden = orden.slice();
}

function listoCartas(e) {
  if (e.robo.etapa !== 'acomodar') falla('Ya estaban listas');
  e.robo.etapa = 'elegir';
}

function posicionValida(e, p) {
  if (!Number.isInteger(p) || p < 0 || p >= e.robo.orden.length) falla('Esa carta no existe');
  return p;
}

/** Quien roba levanta una carta (la víctima la ve levantada); con otro toque la elige. */
function apuntarCarta(e, jug, { posicion }) {
  if (e.robo.etapa !== 'elegir') falla('Todavía está acomodando sus cartas');
  e.robo.apunta = posicionValida(e, posicion);
}

/** Sin posición (se acabó el tiempo): la carta levantada o una al azar. */
function elegirCarta(e, jug, { posicion }) {
  if (e.robo.etapa !== 'elegir') falla('Todavía está acomodando sus cartas');
  let p = posicion;
  if (p == null) p = e.robo.apunta;
  if (p == null) {
    const azar = crearAzar(e.semilla);
    p = azar.entero(0, e.robo.orden.length - 1);
    e.semilla = azar.semilla;
  }
  posicionValida(e, p);
  llevarseCarta(e, jug, jugadorPorId(e, e.robo.victima), e.robo.orden[p], p);
}

function construir(e, jug, { que, id, nombre }, { gratis = false } = {}) {
  const tipo = que;
  if (tipo === 'camino') {
    if (jug.piezas.camino <= 0) falla('Ya no te quedan caminos');
    if (!puedeCamino(e, jug.id, id)) falla('El camino debe conectar con tus caminos o edificios');
    if (!gratis) pagarAlBanco(e, jug, COSTOS.camino);
    e.caminos[id] = jug.id;
    gastarPieza(e, jug, 'camino', -1);
    registrar(e, jug.id, 'construir', { tipo, id, gratis });
    recalcularGranCamino(e);
  } else if (tipo === 'poblado') {
    if (jug.piezas.poblado <= 0) falla('Ya no te quedan poblados');
    if (!puedePoblado(e, jug.id, id)) falla('Ahí no se puede poblar (distancia o sin camino propio)');
    pagarAlBanco(e, jug, COSTOS.poblado);
    e.edificios[id] = { jugador: jug.id, tipo: 'poblado', nombre: nombrePoblado(e, nombre) };
    gastarPieza(e, jug, 'poblado', -1);
    registrar(e, jug.id, 'construir', { tipo, id, nombre: e.edificios[id].nombre });
    recalcularGranCamino(e); // un poblado puede cortar el camino de otro
  } else if (tipo === 'ciudad') {
    const ed = e.edificios[id];
    if (!ed || ed.jugador !== jug.id || ed.tipo !== 'poblado') falla('Solo puedes mejorar tus propios poblados');
    if (jug.piezas.ciudad <= 0) falla('Ya no te quedan ciudades');
    pagarAlBanco(e, jug, COSTOS.ciudad);
    if (limpiarNombrePoblado(nombre) && e.config.nombresPersonalizados) ed.nombre = limpiarNombrePoblado(nombre);
    ed.tipo = 'ciudad';
    gastarPieza(e, jug, 'ciudad', -1);
    gastarPieza(e, jug, 'poblado', +1);
    registrar(e, jug.id, 'construir', { tipo, id, nombre: ed.nombre });
  } else falla('Tipo de construcción no válido');
}

/** Cambia las piezas que le quedan a un jugador. Con "Sin límites" (piezasIlimitadas) nunca se acaban. */
function gastarPieza(e, jug, tipo, n) {
  if (e.config.piezasIlimitadas) return;
  jug.piezas[tipo] += n;
}

function comprarDesarrollo(e, jug) {
  if (!e.mazo.length && e.config.mazoIlimitado) { // se baraja un mazo nuevo con las mismas proporciones
    const azar = crearAzar(e.semilla);
    const tipos = e.config.tiposIlimitados || Object.keys(TABLEROS[e.tipoTablero].desarrollo);
    e.mazo = azar.barajar(Object.entries(TABLEROS[e.tipoTablero].desarrollo).filter(([t]) => tipos.includes(t)).flatMap(([t, n]) => Array(n).fill(t)));
    e.semilla = azar.semilla;
  }
  if (!e.mazo.length) falla('Ya no quedan cartas de desarrollo');
  pagarAlBanco(e, jug, COSTOS.desarrollo);
  const tipo = e.mazo.pop();
  jug.desarrollo.push({ tipo, compradaEnTurno: e.turno });
  registrar(e, jug.id, 'compraDesarrollo', { tipo }); // la vista lo oculta a los demás
}

/** Cartas de desarrollo que se pueden jugar por turno (regla de la sala; 0 = sin tope). */
export function topeDesarrollo(e) {
  if (e.config.desarrolloSinTope) return 0;
  const n = e.config.desarrolloPorTurno ?? 1;
  return Number.isInteger(n) && n >= 0 ? n : 1;
}
// Partidas guardadas antes del contador solo traen jugoDesarrolloEsteTurno.
const jugadasEsteTurno = (jug) => jug.desarrollosEsteTurno ?? (jug.jugoDesarrolloEsteTurno ? 1 : 0);

/** Cuántas cartas de desarrollo más puede jugar este turno (Infinity sin tope). */
export function desarrollosRestantes(e, jug) {
  const tope = topeDesarrollo(e);
  return tope ? Math.max(0, tope - jugadasEsteTurno(jug)) : Infinity;
}

function jugarDesarrollo(e, jug, { carta, recursos, recurso }) {
  if (desarrollosRestantes(e, jug) <= 0) {
    const tope = topeDesarrollo(e);
    falla(tope === 1 ? 'Solo puedes jugar una carta de desarrollo por turno' : `Solo puedes jugar ${tope} cartas de desarrollo por turno`);
  }
  if (carta === 'monumento') falla('El monumento no se juega: cuenta solo al ganar');
  const i = jug.desarrollo.findIndex((c) => c.tipo === carta && (c.compradaEnTurno < e.turno || e.config.desarrolloRecienComprada));
  if (i < 0) falla('No tienes esa carta, o la compraste en este turno');
  const volver = e.fase; // 'tirar' o 'principal'
  if (carta === 'tesoro') {
    if (!Array.isArray(recursos) || recursos.length !== 2 || !recursos.every((r) => RECURSOS.includes(r))) falla('Elige 2 recursos');
    const c = vacio();
    recursos.forEach((r) => c[r]++);
    darDelBanco(e, jug, c);
  } else if (carta === 'embargo') {
    if (!RECURSOS.includes(recurso)) falla('Elige un recurso');
    let total = 0;
    for (const o of e.jugadores) {
      if (o.id === jug.id) continue;
      total += o.recursos[recurso];
      jug.recursos[recurso] += o.recursos[recurso];
      o.recursos[recurso] = 0;
    }
    registrar(e, jug.id, 'embargo', { recurso, total });
  } else if (carta === 'obraPublica') {
    const libres = Object.keys(e.tablero.aristas).filter((a) => puedeCamino(e, jug.id, a));
    e.caminosGratis = Math.min(2, jug.piezas.camino);
    if (!libres.length || !e.caminosGratis) e.caminosGratis = 0;
  } else if (carta !== 'perroGuardian') falla('Carta no válida');
  jug.desarrollo.splice(i, 1);
  jug.jugoDesarrolloEsteTurno = true;
  jug.desarrollosEsteTurno = jugadasEsteTurno(jug) + 1;
  registrar(e, jug.id, 'jugarDesarrollo', { carta, recursos: recursos || null, recurso: recurso || null });
  if (carta === 'perroGuardian') {
    jug.perrosJugados++;
    revisarJauria(e, jug);
    e.volverA = volver;
    e.fase = 'mapache';
  } else if (carta === 'obraPublica' && e.caminosGratis > 0) {
    e.volverA = volver;
    e.fase = 'caminosGratis';
  }
}

function caminoGratis(e, jug, { id }) {
  construir(e, jug, { que: 'camino', id }, { gratis: true });
  e.caminosGratis--;
  const quedan = Object.keys(e.tablero.aristas).some((a) => puedeCamino(e, jug.id, a));
  if (e.caminosGratis <= 0 || !quedan || jug.piezas.camino <= 0) {
    e.caminosGratis = 0;
    e.fase = e.volverA;
    e.volverA = null;
  }
}

function comerciarBanco(e, jug, { da, recibe, veces = 1 }) {
  if (!RECURSOS.includes(da) || !RECURSOS.includes(recibe) || da === recibe) falla('Intercambio no válido');
  const n = Math.max(1, Math.min(20, Math.floor(Number(veces) || 1)));
  const tasa = tasaBanco(e, jug.id, da);
  pagarAlBanco(e, jug, { [da]: tasa * n });
  darDelBanco(e, jug, { [recibe]: n });
  registrar(e, jug.id, 'comercioBanco', { da, recibe, tasa, veces: n });
}

// ---- comercio entre jugadores (el reloj de 45 s lo lleva el servidor o la interfaz)

const limpiarCartas = (o) => Object.fromEntries(RECURSOS.map((r) => [r, Math.max(0, Math.min(30, Math.floor(Number(o?.[r]) || 0)))]));

function proponerOferta(e, jug, { para = 'todos', da, pide }) {
  if (e.comercio) falla('Ya hay una oferta abierta');
  if (e.ofertasTurno >= e.config.maxOfertasPorTurno) falla('Ya hiciste el máximo de ofertas de este turno');
  const d = limpiarCartas(da);
  const p = limpiarCartas(pide);
  if (!totalCartas(d) || !totalCartas(p)) falla('La oferta debe dar y pedir algo');
  if (!alcanza(jug.recursos, d)) falla('No tienes lo que ofreces');
  if (para !== 'todos' && !Array.isArray(para)) falla('Elige a quién ofrecer');
  const destinos = e.jugadores.map((j) => j.id).filter((id) => id !== jug.id && (para === 'todos' || para.includes(id)));
  if (!destinos.length) falla('Elige a quién ofrecer');
  e.comercio = { de: jug.id, da: d, pide: p, respuestas: Object.fromEntries(destinos.map((id) => [id, 'pendiente'])), contras: {}, contraofertas: 0 };
  e.ofertasTurno++;
  registrar(e, jug.id, 'oferta', { da: d, pide: p, para: destinos });
}

function responderOferta(e, jug, { acepta, contra, noTengo }) {
  const c = e.comercio;
  if (!c || c.respuestas[jug.id] == null) falla('No hay oferta para ti');
  if (contra) return contraofertar(e, jug, contra);
  if (acepta && !alcanza(jug.recursos, c.pide)) falla('No tienes lo que te piden');
  c.respuestas[jug.id] = acepta ? 'acepta' : 'rechaza';
  // "No tengo" es un no dicho de otra forma (no revela la mano: se puede decir aunque se tengan las cartas)
  registrar(e, jug.id, 'respuestaOferta', acepta ? { acepta: true } : { acepta: false, ...(noTengo ? { noTengo: true } : {}) });
}

/** Contraoferta: quien recibe la oferta propone otro trato solo a quien ofreció (da y pide desde su lado).
 *  Una por jugador y por oferta; quien ofreció puede cerrarla como un "Trato hecho". */
function contraofertar(e, jug, { da, pide }) {
  const c = e.comercio;
  if (c.respuestas[jug.id] !== 'pendiente') falla('Ya contestaste esta oferta');
  const d = limpiarCartas(da), p = limpiarCartas(pide);
  if (!totalCartas(d) || !totalCartas(p)) falla('La contraoferta debe dar y pedir algo');
  if (RECURSOS.some((r) => d[r] && p[r])) falla('No puedes dar y pedir el mismo recurso');
  if (RECURSOS.every((r) => d[r] === c.pide[r] && p[r] === c.da[r])) falla('Es la misma oferta: mejor acéptala');
  if (!alcanza(jug.recursos, d)) falla('No tienes lo que ofreces');
  c.respuestas[jug.id] = 'contra';
  // se guarda desde el lado de quien ofreció, igual que la oferta: da = lo que él da, pide = lo que recibe
  c.contras = { ...(c.contras || {}), [jug.id]: { da: p, pide: d } };
  c.contraofertas = (c.contraofertas || 0) + 1;
  registrar(e, jug.id, 'contraoferta', { para: c.de, da: d, pide: p });
}

/** Lo que se cambia al cerrar con `con`: la oferta tal cual o su contraoferta (desde el lado de quien ofreció). */
export function terminosTrato(c, con) {
  const r = c?.respuestas[con];
  if (r === 'acepta') return { da: c.da, pide: c.pide };
  if (r === 'contra' && c.contras?.[con]) return c.contras[con];
  return null;
}

function cerrarOferta(e, jug, { con }) {
  const c = e.comercio;
  if (!c || c.de !== jug.id) falla('No tienes una oferta abierta');
  const t = terminosTrato(c, con);
  if (!t) falla('Ese jugador no aceptó');
  const otro = jugadorPorId(e, con);
  if (!alcanza(jug.recursos, t.da) || !alcanza(otro.recursos, t.pide)) falla('Alguien ya no tiene las cartas');
  for (const r of RECURSOS) {
    jug.recursos[r] += t.pide[r] - t.da[r];
    otro.recursos[r] += t.da[r] - t.pide[r];
  }
  registrar(e, jug.id, 'trato', { con, da: t.da, recibe: t.pide, contra: c.respuestas[con] === 'contra' });
  e.comercio = null;
}

/** Quien ofreció le dice "No tengo" a quien aceptó o contraofreció: esa respuesta queda en no (la oferta sigue). */
function declinarTrato(e, jug, { con }) {
  const c = e.comercio;
  if (!c || c.de !== jug.id) falla('No tienes una oferta abierta');
  if (!terminosTrato(c, con)) falla('Ese jugador no aceptó');
  c.respuestas[con] = 'rechaza';
  registrar(e, jug.id, 'tratoDeclinado', { con });
}

function cancelarOferta(e, jug) {
  if (!e.comercio || e.comercio.de !== jug.id) falla('No tienes una oferta abierta');
  e.comercio = null;
  registrar(e, jug.id, 'ofertaCancelada', {});
}

function terminarTurno(e, jug) {
  e.comercio = null;
  const especial = e.tipoTablero === 'grande' && e.config.construccionEspecial;
  if (especial) {
    const n = e.orden.length;
    const pendientes = [];
    for (let k = 1; k < n; k++) pendientes.push(e.orden[(e.actual + k) % n]);
    e.especial = { pendientes };
    e.fase = 'construccionEspecial';
    registrar(e, jug.id, 'finTurno', {});
    return;
  }
  registrar(e, jug.id, 'finTurno', {});
  siguienteTurno(e);
}

function siguienteTurno(e) {
  e.especial = null;
  e.actual = (e.actual + 1) % e.orden.length;
  e.turno++;
  e.fase = 'tirar';
  e.dados = null;
  e.ofertasTurno = 0;
  for (const j of e.jugadores) { j.jugoDesarrolloEsteTurno = false; j.desarrollosEsteTurno = 0; }
  revisarVictoria(e); // p. ej. puntos alcanzados en la construcción especial
  revisarEstancamiento(e);
}

/** ¿Le queda a alguien una forma directa de sumar? Poblado en un lugar libre ya conectado, ciudad sobre
 *  un poblado o una carta del mazo. Los caminos no cuentan: abrir un lugar nuevo tarda menos de 10 rondas. */
function alguienPuedeSumar(e) {
  if (e.mazo.length || e.config.mazoIlimitado) return true;
  const T = e.tablero;
  return e.jugadores.some((j) => {
    const lleno = (t) => !e.config.piezasIlimitadas && j.piezas[t] <= 0;
    if (!lleno('ciudad') && Object.values(e.edificios).some((ed) => ed.jugador === j.id && ed.tipo === 'poblado')) return true;
    if (!lleno('poblado') && Object.keys(T.vertices).some((v) => puedePoblado(e, j.id, v))) return true;
    return false;
  });
}

/** Final por estancamiento: si la partida está atorada (nadie puede sumar) y en N rondas seguidas nadie
 *  sube su mejor puntaje, gana quien va arriba.
 *  Desempate: más puntos, luego el camino más largo, luego quien está más cerca en el orden de turno. */
function revisarEstancamiento(e) {
  const N = e.config.rondasEstancamiento;
  if (!N || e.fase === 'fin') return;
  const est = (e.estancamiento ||= { mejor: {}, turnos: 0, avisado: false });
  let subio = false;
  for (const j of e.jugadores) {
    const p = puntos(e, j.id);
    if (p > (est.mejor[j.id] ?? -1)) { est.mejor[j.id] = p; subio = true; }
  }
  // solo cuenta mientras la partida está atorada: nadie puede sumar construyendo ni comprando cartas
  if (subio || alguienPuedeSumar(e)) { est.turnos = 0; est.avisado = false; return; }
  est.turnos++;
  const n = e.orden.length;
  const rondas = Math.floor(est.turnos / n);
  const aviso = e.config.avisoEstancamiento;
  if (aviso && rondas >= aviso && !est.avisado) {
    est.avisado = true;
    registrar(e, null, 'avisoEstancamiento', { rondas, faltan: N - rondas });
  }
  if (rondas >= N) {
    const lista = e.orden.map((id, k) => ({ id, p: puntos(e, id), c: largoCamino(e, id), k: (k - e.actual + n) % n }));
    lista.sort((a, b) => b.p - a.p || b.c - a.c || a.k - b.k);
    e.fase = 'fin';
    e.ganador = lista[0].id;
    registrar(e, lista[0].id, 'victoria', { puntos: lista[0].p, estancamiento: true, rondas: N });
  }
}

function pasarEspecial(e, jug) {
  e.especial.pendientes.shift();
  registrar(e, jug.id, 'pasaEspecial', {});
  if (!e.especial.pendientes.length) siguienteTurno(e);
}

// ---------------------------------------------------------------- entrada principal

const FASES = {
  armado: ['iniciarEspiral', 'colocarFicha', 'colocarAuto'],
  colocacion: ['colocarInicial'],
  tirar: ['tirarDados', 'jugarDesarrollo'],
  descartar: ['descartar'],
  mapache: ['moverMapache'],
  robar: ['robar'],
  robarCarta: ['acomodarCartas', 'listoCartas', 'apuntarCarta', 'elegirCarta'],
  principal: ['construir', 'comprarDesarrollo', 'jugarDesarrollo', 'comerciarBanco', 'proponerOferta', 'responderOferta', 'cerrarOferta', 'declinarTrato', 'cancelarOferta', 'terminarTurno'],
  caminosGratis: ['caminoGratis'],
  construccionEspecial: ['construir', 'comprarDesarrollo', 'pasar'],
  fin: [],
};

/**
 * Copia del estado para la siguiente jugada. El tablero (topología) no cambia después de crear la
 * partida, así que se comparte; la bitácora solo crece, así que basta copiar la lista. Lo demás se
 * copia completo. Es mucho más rápido que structuredClone del estado entero (los bots simulan miles).
 */
export function clonarEstado(estado) {
  const e = {};
  for (const k of Object.keys(estado)) {
    if (k === 'tablero') e.tablero = estado.tablero;
    else if (k === 'bitacora') e.bitacora = estado.bitacora.slice();
    else e[k] = copiar(estado[k]);
  }
  return e;
}

/** Copia profunda de datos simples (objetos, listas, números, textos): el estado es JSON puro. */
export function copiar(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = copiar(v[i]);
    return out;
  }
  const out = {};
  for (const k in v) out[k] = copiar(v[k]);
  return out;
}

/**
 * Aplica una acción. No modifica el estado recibido: devuelve uno nuevo.
 * accion = { tipo, ...datos }
 */
export function aplicar(estado, jugadorId, accion) {
  const e = clonarEstado(estado);
  const desde = e.bitacora.length;
  const jug = jugadorPorId(e, jugadorId);
  if (!jug) falla('Jugador desconocido');
  const t = accion?.tipo;
  if (!FASES[e.fase].includes(t)) falla('Esa acción no se puede hacer ahora');
  if (!quienesActuan(e).includes(jugadorId)) falla('No es tu turno');
  const enTurno = jugadorEnTurno(e) === jugadorId;
  const soloEnTurno = ['tirarDados', 'jugarDesarrollo', 'moverMapache', 'robar', 'apuntarCarta', 'elegirCarta', 'comerciarBanco', 'proponerOferta', 'cerrarOferta', 'declinarTrato', 'cancelarOferta', 'terminarTurno', 'caminoGratis'];
  if (soloEnTurno.includes(t) && e.fase !== 'construccionEspecial' && !enTurno) falla('No es tu turno');
  if (t === 'responderOferta' && enTurno) falla('No puedes responder tu propia oferta');
  if (e.fase === 'principal' && !enTurno && t !== 'responderOferta') falla('No es tu turno');
  if (e.fase === 'principal' && e.comercio && enTurno && !['cerrarOferta', 'declinarTrato', 'cancelarOferta', 'terminarTurno'].includes(t)) {
    falla('Primero cierra o cancela tu oferta');
  }

  switch (t) {
    case 'iniciarEspiral': armadoIniciarEspiral(e, jug, accion); break;
    case 'colocarFicha': armadoColocar(e, jug, accion); break;
    case 'colocarAuto': armadoColocar(e, jug, accion, true); break;
    case 'colocarInicial': colocarInicial(e, jug, accion); break;
    case 'tirarDados': tirarDados(e, jug); break;
    case 'descartar': descartar(e, jug, accion); break;
    case 'moverMapache': moverMapache(e, jug, accion); break;
    case 'robar': robar(e, jug, accion); break;
    case 'acomodarCartas': acomodarCartas(e, jug, accion); break;
    case 'listoCartas': listoCartas(e); break;
    case 'apuntarCarta': apuntarCarta(e, jug, accion); break;
    case 'elegirCarta': elegirCarta(e, jug, accion); break;
    case 'construir': construir(e, jug, accion); break;
    case 'comprarDesarrollo': comprarDesarrollo(e, jug); break;
    case 'jugarDesarrollo': jugarDesarrollo(e, jug, accion); break;
    case 'caminoGratis': caminoGratis(e, jug, accion); break;
    case 'comerciarBanco': comerciarBanco(e, jug, accion); break;
    case 'proponerOferta': proponerOferta(e, jug, accion); break;
    case 'responderOferta': responderOferta(e, jug, accion); break;
    case 'cerrarOferta': cerrarOferta(e, jug, accion); break;
    case 'declinarTrato': declinarTrato(e, jug, accion); break;
    case 'cancelarOferta': cancelarOferta(e, jug); break;
    case 'terminarTurno': terminarTurno(e, jug); break;
    case 'pasar': pasarEspecial(e, jug); break;
    default: falla('Acción desconocida');
  }
  if (e.fase !== 'construccionEspecial') revisarVictoria(e);
  e.version++;
  return { estado: e, eventos: e.bitacora.slice(desde) };
}

function registrar(e, jugador, tipo, datos) {
  e.bitacora.push({ n: e.bitacora.length, turno: e.turno, jugador, tipo, datos });
}

// ---------------------------------------------------------------- acciones legales (bots e interfaz)

/** Unas pocas contraofertas cerca de la oferta (para los bots; una persona puede proponer cualquiera):
 *  dar una carta menos, pedir una más de lo mismo, o dar otra carta en lugar de una. Desde el lado de quien contesta. */
export function contraofertasCercanas(c, mano) {
  const baseDa = { ...c.pide }, basePide = { ...c.da };
  const out = [];
  const vistas = new Set();
  const poner = (da, pide) => {
    if (!totalCartas(da) || !totalCartas(pide) || !alcanza(mano, da)) return;
    if (RECURSOS.some((r) => da[r] && pide[r])) return;
    if (RECURSOS.every((r) => da[r] === baseDa[r] && pide[r] === basePide[r])) return;
    const clave = JSON.stringify([da, pide]);
    if (vistas.has(clave)) return;
    vistas.add(clave);
    out.push({ da, pide });
  };
  for (const r of RECURSOS) {
    if (baseDa[r]) poner({ ...baseDa, [r]: baseDa[r] - 1 }, basePide);
    if (basePide[r]) poner(baseDa, { ...basePide, [r]: basePide[r] + 1 });
    if (baseDa[r]) for (const s of RECURSOS) if (s !== r && !basePide[s]) poner({ ...baseDa, [r]: baseDa[r] - 1, [s]: baseDa[s] + 1 }, basePide);
  }
  return out;
}

export function accionesLegales(e, jugadorId) {
  if (!quienesActuan(e).includes(jugadorId)) return [];
  const jug = jugadorPorId(e, jugadorId);
  const T = e.tablero;
  const out = [];
  const enTurno = jugadorEnTurno(e) === jugadorId;
  const desarrolloJugable = () => {
    if (!enTurno || desarrollosRestantes(e, jug) <= 0) return;
    const tipos = new Set(jug.desarrollo.filter((c) => (c.compradaEnTurno < e.turno || e.config.desarrolloRecienComprada) && c.tipo !== 'monumento').map((c) => c.tipo));
    if (tipos.has('perroGuardian')) out.push({ tipo: 'jugarDesarrollo', carta: 'perroGuardian' });
    if (tipos.has('obraPublica') && jug.piezas.camino > 0) out.push({ tipo: 'jugarDesarrollo', carta: 'obraPublica' });
    if (tipos.has('embargo')) for (const r of RECURSOS) out.push({ tipo: 'jugarDesarrollo', carta: 'embargo', recurso: r });
    if (tipos.has('tesoro')) {
      for (let a = 0; a < 5; a++) for (let b = a; b < 5; b++) {
        const c = vacio(); c[RECURSOS[a]]++; c[RECURSOS[b]]++;
        if (!e.banco || alcanza(e.banco, c)) out.push({ tipo: 'jugarDesarrollo', carta: 'tesoro', recursos: [RECURSOS[a], RECURSOS[b]] });
      }
    }
  };
  const construcciones = () => {
    if (jug.piezas.camino > 0 && alcanza(jug.recursos, COSTOS.camino)) {
      for (const a of Object.keys(T.aristas)) if (puedeCamino(e, jug.id, a)) out.push({ tipo: 'construir', que: 'camino', id: a });
    }
    if (jug.piezas.poblado > 0 && alcanza(jug.recursos, COSTOS.poblado)) {
      for (const v of Object.keys(T.vertices)) if (puedePoblado(e, jug.id, v)) out.push({ tipo: 'construir', que: 'poblado', id: v });
    }
    if (jug.piezas.ciudad > 0 && alcanza(jug.recursos, COSTOS.ciudad)) {
      for (const [v, ed] of Object.entries(e.edificios)) if (ed.jugador === jug.id && ed.tipo === 'poblado') out.push({ tipo: 'construir', que: 'ciudad', id: v });
    }
    if ((quedanMazo(e) || e.config.mazoIlimitado) && alcanza(jug.recursos, COSTOS.desarrollo)) out.push({ tipo: 'comprarDesarrollo' });
  };

  switch (e.fase) {
    case 'armado': {
      const a = e.armado;
      if (!a.orden && a.etapa === 'puertos') {
        for (const p of Object.keys(T.puertos)) for (const s of ['horario', 'antihorario']) out.push({ tipo: 'iniciarEspiral', puerto: p, sentido: s });
      } else if (!a.orden) {
        for (const h of fichasDelBorde(T)) for (const s of ['horario', 'antihorario']) out.push({ tipo: 'iniciarEspiral', hex: h, sentido: s });
      } else if (a.visibles) {
        for (const f of fichasPermitidas(e)) out.push({ tipo: 'colocarFicha', ficha: f });
      } else out.push({ tipo: 'colocarFicha' });
      break;
    }
    case 'colocacion':
      for (const v of Object.keys(T.vertices)) {
        if (!puedePoblado(e, jug.id, v, true)) continue;
        for (const a of T.vertices[v].aristas) if (!e.caminos[a]) out.push({ tipo: 'colocarInicial', vertice: v, arista: a });
      }
      break;
    case 'tirar':
      out.push({ tipo: 'tirarDados' });
      desarrolloJugable();
      break;
    case 'descartar': {
      // una sugerencia: descartar de los recursos que más tiene
      const debe = e.descartes[jug.id];
      const c = vacio();
      const tmp = { ...jug.recursos };
      for (let k = 0; k < debe; k++) {
        const r = RECURSOS.reduce((m, x) => (tmp[x] > tmp[m] ? x : m), RECURSOS[0]);
        tmp[r]--; c[r]++;
      }
      out.push({ tipo: 'descartar', cartas: c });
      break;
    }
    case 'mapache':
      for (const h of hexesMapachePermitidos(e)) out.push({ tipo: 'moverMapache', hex: h });
      break;
    case 'robar':
      for (const v of victimasPosibles(e)) out.push({ tipo: 'robar', victima: v });
      break;
    case 'robarCarta':
      // acomodar: el orden es libre, así que solo se sugiere dejarlas como están
      if (e.robo.etapa === 'acomodar') out.push({ tipo: 'listoCartas' });
      else for (let p = 0; p < cartasEnRobo(e); p++) out.push({ tipo: 'elegirCarta', posicion: p });
      break;
    case 'caminosGratis':
      for (const a of Object.keys(T.aristas)) if (puedeCamino(e, jug.id, a)) out.push({ tipo: 'caminoGratis', id: a });
      break;
    case 'construccionEspecial':
      construcciones();
      out.push({ tipo: 'pasar' });
      break;
    case 'principal':
      if (!enTurno) {
        if (e.comercio?.respuestas[jug.id] === 'pendiente') {
          out.push({ tipo: 'responderOferta', acepta: false });
          if (alcanza(jug.recursos, e.comercio.pide)) out.push({ tipo: 'responderOferta', acepta: true });
          for (const contra of contraofertasCercanas(e.comercio, jug.recursos)) out.push({ tipo: 'responderOferta', contra });
        }
        break;
      }
      if (e.comercio) {
        for (const id of Object.keys(e.comercio.respuestas)) {
          const t = terminosTrato(e.comercio, id);
          if (t && alcanza(jug.recursos, t.da)) out.push({ tipo: 'cerrarOferta', con: id });
        }
        out.push({ tipo: 'cancelarOferta' });
        break;
      }
      construcciones();
      desarrolloJugable();
      for (const da of RECURSOS) {
        const tasa = tasaBanco(e, jug.id, da);
        if (jug.recursos[da] < tasa) continue;
        for (const recibe of RECURSOS) if (recibe !== da && (!e.banco || e.banco[recibe] > 0)) out.push({ tipo: 'comerciarBanco', da, recibe });
      }
      out.push({ tipo: 'terminarTurno' });
      break;
    default:
      break;
  }
  return out;
}

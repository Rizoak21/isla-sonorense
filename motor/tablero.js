// Topología del tablero (fichas, vértices, aristas, puertos) y su armado.
// Hexágonos con punta hacia arriba, coordenadas axiales (q, r), radio 1.

import { TABLEROS } from './datos.js';

const RAIZ3 = Math.sqrt(3);
const ANGULOS = [-90, -30, 30, 90, 150, 210]; // vértices en sentido horario desde el norte

const clave = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

/** Crea la topología vacía (sin terrenos ni números) de un tablero 'base' o 'grande'. */
export function crearTopologia(tipo) {
  const { filas } = TABLEROS[tipo];
  const k = (filas.length - 1) / 2;
  const n0 = filas[k];
  const hexes = [];
  const vertices = [];
  const aristas = [];
  const vPorClave = new Map();
  const aPorClave = new Map();

  filas.forEach((n, i) => {
    const r = i - k;
    const qmid = -r / 2 - (n0 % 2 === 0 ? 0.5 : 0);
    const qmin = Math.round(qmid - (n - 1) / 2);
    for (let j = 0; j < n; j++) {
      const q = qmin + j;
      hexes.push({ id: `h${hexes.length}`, q, r, x: RAIZ3 * (q + r / 2), y: 1.5 * r, vertices: [], aristas: [], vecinos: [] });
    }
  });
  // centrar en x (por la mitad de ficha en tableros de fila par)
  const desp = (Math.min(...hexes.map((h) => h.x)) + Math.max(...hexes.map((h) => h.x))) / 2;
  hexes.forEach((h) => (h.x -= desp));

  for (const h of hexes) {
    const ids = ANGULOS.map((a) => {
      const x = h.x + Math.cos((a * Math.PI) / 180);
      const y = h.y + Math.sin((a * Math.PI) / 180);
      const c = clave(x, y);
      if (!vPorClave.has(c)) {
        const v = { id: `v${vertices.length}`, x, y, hexes: [], vecinos: [], aristas: [], puerto: null };
        vertices.push(v);
        vPorClave.set(c, v);
      }
      const v = vPorClave.get(c);
      v.hexes.push(h.id);
      return v.id;
    });
    h.vertices = ids;
    for (let i = 0; i < 6; i++) {
      const a = ids[i];
      const b = ids[(i + 1) % 6];
      const c = [a, b].sort().join('|');
      if (!aPorClave.has(c)) {
        const ar = { id: `a${aristas.length}`, vertices: [a, b], hexes: [] };
        aristas.push(ar);
        aPorClave.set(c, ar);
      }
      const ar = aPorClave.get(c);
      ar.hexes.push(h.id);
      h.aristas.push(ar.id);
    }
  }

  const V = Object.fromEntries(vertices.map((v) => [v.id, v]));
  const H = Object.fromEntries(hexes.map((h) => [h.id, h]));
  for (const ar of aristas) {
    const [a, b] = ar.vertices;
    V[a].vecinos.push(b);
    V[b].vecinos.push(a);
    V[a].aristas.push(ar.id);
    V[b].aristas.push(ar.id);
    if (ar.hexes.length === 2) {
      H[ar.hexes[0]].vecinos.push(ar.hexes[1]);
      H[ar.hexes[1]].vecinos.push(ar.hexes[0]);
    }
  }

  return {
    tipo,
    hexes: H,
    vertices: V,
    aristas: Object.fromEntries(aristas.map((a) => [a.id, a])),
    ordenHexes: hexes.map((h) => h.id),
    puertos: {},
  };
}

/** Aristas de costa (tocan una sola ficha), ordenadas alrededor de la isla en sentido horario. */
export function aristasDeCosta(topo) {
  const lista = Object.values(topo.aristas).filter((a) => a.hexes.length === 1);
  const ang = (a) => {
    const [p, q] = a.vertices.map((id) => topo.vertices[id]);
    return Math.atan2((p.y + q.y) / 2, (p.x + q.x) / 2);
  };
  return lista.sort((a, b) => ang(a) - ang(b)).map((a) => a.id);
}

/**
 * Lugares de los puertos, repartidos de forma pareja por la costa (p0, p1… en sentido horario).
 * La topología no cambia en la partida: qué puerto va en cada lugar se guarda en el estado (e.puertos).
 */
export function colocarPuertos(topo) {
  const n = TABLEROS[topo.tipo].puertos.length;
  const costa = aristasDeCosta(topo);
  const N = costa.length;
  topo.puertos = {};
  for (let i = 0; i < n; i++) {
    const aristaId = costa[Math.round((i * N) / n) % N];
    const ar = topo.aristas[aristaId];
    const hex = topo.hexes[ar.hexes[0]];
    const [p, q] = ar.vertices.map((id) => topo.vertices[id]);
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    const L = Math.hypot(mx - hex.x, my - hex.y);
    const id = `p${i}`;
    topo.puertos[id] = {
      id,
      arista: aristaId,
      vertices: ar.vertices.slice(),
      x: mx + ((mx - hex.x) / L) * 0.62, // posición del muelle, para dibujar
      y: my + ((my - hex.y) / L) * 0.62,
    };
    for (const v of ar.vertices) topo.vertices[v].puerto = id;
  }
}

/** Puertos del sistema: 'barajados' (al azar) o 'fijos' (el orden de siempre del marco). Devuelve { lugar: tipo }. */
export function repartirPuertos(topo, azar, modo = 'barajados') {
  const tipos = TABLEROS[topo.tipo].puertos;
  const orden = modo === 'fijos' ? intercalarFijos(tipos) : azar.barajar(tipos);
  return Object.fromEntries(Object.keys(topo.puertos).map((id, i) => [id, orden[i]]));
}

/** Orden para poner los puertos a mano: desde un lugar, alrededor de la costa en el sentido elegido. */
export function ordenPuertos(topo, inicio, sentido = 'horario') {
  const ids = Object.keys(topo.puertos);
  const i0 = ids.indexOf(inicio);
  if (i0 < 0) throw new Error('Ese lugar no es de puerto');
  const n = ids.length;
  return ids.map((_, k) => ids[(i0 + (sentido === 'horario' ? k : n - k)) % n]);
}

// Orden fijo "del marco": alterna 3:1 con puertos de recurso.
function intercalarFijos(tipos) {
  const genericos = tipos.filter((t) => t === '3:1');
  const recursos = tipos.filter((t) => t !== '3:1');
  const out = [];
  while (genericos.length || recursos.length) {
    if (recursos.length) out.push(recursos.shift());
    if (genericos.length) out.push(genericos.shift());
  }
  return out;
}

/** Fichas del borde exterior (las que pueden iniciar la espiral). */
export function fichasDelBorde(topo) {
  return topo.ordenHexes.filter((id) => topo.hexes[id].vecinos.length < 6);
}

/**
 * Orden de colocación en espiral: empieza en una ficha del borde, recorre el anillo exterior
 * en el sentido elegido y sigue hacia adentro, siempre pegada a la anterior.
 */
export function ordenEspiral(topo, inicio, sentido = 'horario') {
  const H = topo.hexes;
  if (!fichasDelBorde(topo).includes(inicio)) throw new Error('La espiral debe empezar en una ficha del borde');
  const restantes = new Set(topo.ordenHexes);
  const orden = [];
  let actual = inicio;
  const signo = sentido === 'horario' ? 1 : -1;
  while (restantes.size) {
    const anillo = [...restantes].filter((id) => H[id].vecinos.filter((v) => restantes.has(v)).length < 6);
    const cx = anillo.reduce((s, id) => s + H[id].x, 0) / anillo.length;
    const cy = anillo.reduce((s, id) => s + H[id].y, 0) / anillo.length;
    const ang = (id) => Math.atan2(H[id].y - cy, H[id].x - cx) * signo;
    const porAngulo = anillo.slice().sort((a, b) => ang(a) - ang(b));
    let inicioAnillo = actual;
    if (orden.length) {
      // primera ficha del nuevo anillo, pegada a la última colocada, siguiendo el sentido
      const ultimo = orden[orden.length - 1];
      const aUlt = Math.atan2(H[ultimo].y - cy, H[ultimo].x - cx) * signo;
      const pegadas = porAngulo.filter((id) => H[ultimo].vecinos.includes(id));
      const delta = (id) => (((ang(id) - aUlt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      inicioAnillo = pegadas.length ? pegadas.sort((a, b) => delta(a) - delta(b))[0] : porAngulo[0];
    }
    const i0 = porAngulo.indexOf(inicioAnillo);
    const recorrido = porAngulo.slice(i0).concat(porAngulo.slice(0, i0));
    for (const id of recorrido) {
      orden.push(id);
      restantes.delete(id);
    }
    actual = orden[orden.length - 1];
  }
  return orden;
}

/** Tamaño del grupo de fichas iguales conectadas que incluye a `hexId` si tuviera `terreno`. */
export function tamanoGrupo(topo, terrenos, hexId, terreno) {
  const vistos = new Set([hexId]);
  const pila = [hexId];
  while (pila.length) {
    const h = pila.pop();
    for (const v of topo.hexes[h].vecinos) {
      if (!vistos.has(v) && terrenos[v] === terreno) {
        vistos.add(v);
        pila.push(v);
      }
    }
  }
  return vistos.size;
}

/** ¿Se puede poner este terreno aquí sin pasar el máximo de iguales juntas? */
export function terrenoPermitido(topo, terrenos, hexId, terreno, max) {
  if (terreno === 'desierto') return true;
  return tamanoGrupo(topo, terrenos, hexId, terreno) <= max;
}

/** ¿Se puede poner este número aquí? (regla de 6 y 8 juntos) */
export function numeroPermitido(topo, numeros, hexId, numero, seisYOchoJuntos) {
  if (seisYOchoJuntos || (numero !== 6 && numero !== 8)) return true;
  return !topo.hexes[hexId].vecinos.some((v) => numeros[v] === 6 || numeros[v] === 8);
}

/** Bolsa de fichas de terreno y de número para un tablero. */
export function bolsas(tipo) {
  const d = TABLEROS[tipo];
  const terrenos = Object.entries(d.terrenos).flatMap(([t, n]) => Array(n).fill(t));
  return { terrenos, numeros: d.numeros.slice() };
}

/**
 * Armado automático ("Sistema"): coloca terrenos y números al azar en orden de espiral,
 * respetando anti-grumos y la regla de 6 y 8. Devuelve { terrenos, numeros } por id de ficha.
 */
export function armarAutomatico(topo, azar, config) {
  const borde = fichasDelBorde(topo);
  for (let intento = 0; intento < 500; intento++) {
    const orden = ordenEspiral(topo, azar.elegir(borde), azar.elegir(['horario', 'antihorario']));
    const terrenos = colocarEnOrden(orden, azar.barajar(bolsas(topo.tipo).terrenos), (id, t, asig) =>
      terrenoPermitido(topo, asig, id, t, config.maxIgualesJuntos),
    );
    if (!terrenos) continue;
    const conNumero = orden.filter((id) => terrenos[id] !== 'desierto');
    const numeros = colocarEnOrden(conNumero, azar.barajar(bolsas(topo.tipo).numeros), (id, n, asig) =>
      numeroPermitido(topo, asig, id, n, config.seisYOchoJuntos),
    );
    if (!numeros) continue;
    for (const id of orden) if (terrenos[id] === 'desierto') numeros[id] = null;
    return { terrenos, numeros, orden };
  }
  throw new Error('No se pudo armar un tablero que cumpla las reglas');
}

// Va poniendo fichas de la bolsa en orden; si la siguiente no se permite, busca otra en la bolsa.
function colocarEnOrden(orden, bolsa, permitido) {
  const asig = {};
  const resto = bolsa.slice();
  for (const id of orden) {
    const i = resto.findIndex((f) => permitido(id, f, asig));
    if (i < 0) return null;
    asig[id] = resto.splice(i, 1)[0];
  }
  return asig;
}

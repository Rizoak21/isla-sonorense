// Simula partidas completas entre bots Principiante y revisa las reglas en cada jugada.
// Ejecutar: node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, puntos, largoCamino, faltaPremio, jugadorEnTurno, accionesLegales, tasaBanco } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { TABLEROS, PIEZAS, RECURSOS } from '../motor/datos.js';
import { crearAzar } from '../motor/azar.js';
import { tamanoGrupo } from '../motor/tablero.js';
import { elegirAccion } from '../ia/principiante.js';

function jugadores(n) {
  return Array.from({ length: n }, (_, i) => ({ id: `j${i + 1}`, nombre: `Jugador ${i + 1}`, tipo: 'bot', dificultad: 'principiante' }));
}

function revisar(e) {
  const datos = TABLEROS[e.tipoTablero];
  // cartas: nadie en negativo; con banco limitado, banco + manos = total de la caja
  for (const j of e.jugadores) for (const r of RECURSOS) assert.ok(j.recursos[r] >= 0, `recurso negativo ${j.id} ${r}`);
  if (e.banco) {
    for (const r of RECURSOS) {
      const suma = e.banco[r] + e.jugadores.reduce((s, j) => s + j.recursos[r], 0);
      assert.equal(suma, datos.cartasPorRecurso, `se perdieron o crearon cartas de ${r}`);
    }
  }
  // piezas: colocadas + restantes = caja
  for (const j of e.jugadores) {
    const pob = Object.values(e.edificios).filter((x) => x.jugador === j.id && x.tipo === 'poblado').length;
    const ciu = Object.values(e.edificios).filter((x) => x.jugador === j.id && x.tipo === 'ciudad').length;
    const cam = Object.values(e.caminos).filter((x) => x === j.id).length;
    assert.equal(cam + j.piezas.camino, PIEZAS.camino);
    assert.equal(ciu + j.piezas.ciudad, PIEZAS.ciudad);
    assert.equal(pob + ciu + j.piezas.poblado, PIEZAS.poblado + ciu);
  }
  // regla de distancia
  for (const v of Object.keys(e.edificios)) {
    for (const x of e.tablero.vertices[v].vecinos) assert.ok(!e.edificios[x], `edificios pegados en ${v} y ${x}`);
  }
  // mazo de desarrollo: mazo + manos + jugadas = caja
  const enManos = e.jugadores.reduce((s, j) => s + j.desarrollo.length, 0);
  const jugadas = e.bitacora.filter((b) => b.tipo === 'jugarDesarrollo').length;
  const caja = Object.values(datos.desarrollo).reduce((a, b) => a + b, 0);
  assert.equal(e.mazo.length + enManos + jugadas, caja);
  // gran camino: quien lo tiene tiene el camino más largo y de al menos 5
  if (e.granCamino) {
    const l = largoCamino(e, e.granCamino.jugador);
    assert.ok(l >= 5);
    for (const j of e.jugadores) assert.ok(largoCamino(e, j.id) <= l);
  }
}

function jugarPartida(n, config, semilla, maxJugadas = 20000) {
  let e = crearPartida({ jugadores: jugadores(n), config, semilla });
  const azar = crearAzar(semilla + 99);
  let jugadas = 0;
  while (e.fase !== 'fin' && jugadas < maxJugadas) {
    const quien = quienesActuan(e);
    // en una oferta abierta responden primero los demás
    const id = quien.length > 1 ? quien[1] : quien[0];
    const acc = elegirAccion(e, id, azar.siguiente);
    assert.ok(acc, `sin acciones para ${id} en fase ${e.fase}`);
    e = aplicar(e, id, acc).estado;
    revisar(e);
    jugadas++;
  }
  return { e, jugadas };
}

test('partidas completas de 3 a 6 jugadores terminan con un ganador válido', () => {
  const resumen = [];
  let semilla = 1, estancadas = 0;
  for (const n of [3, 4, 5, 6]) {
    for (const bancoLimitado of [false, true]) {
      for (let k = 0; k < 8; k++) {
        const { e, jugadas } = jugarPartida(n, { bancoLimitado }, semilla++);
        assert.equal(e.fase, 'fin', `partida sin terminar (${n} jugadores, semilla ${semilla - 1})`);
        const fin = e.bitacora.findLast((b) => b.tipo === 'victoria');
        if (fin.datos.estancamiento) { // nadie sumó en 10 rondas: gana quien iba arriba
          assert.equal(puntos(e, e.ganador), Math.max(...e.jugadores.map((j) => puntos(e, j.id))));
          estancadas++;
        } else {
          assert.ok(puntos(e, e.ganador) >= 10);
          assert.equal(jugadorEnTurno(e), e.ganador, 'solo se gana en tu propio turno');
        }
        resumen.push({ n, turnos: e.turno, jugadas });
      }
    }
  }
  const prom = (n) => {
    const r = resumen.filter((x) => x.n === n);
    return Math.round(r.reduce((s, x) => s + x.turnos, 0) / r.length);
  };
  console.log(`  ${resumen.length} partidas (${estancadas} por estancamiento) · turnos promedio: 3j=${prom(3)} 4j=${prom(4)} 5j=${prom(5)} 6j=${prom(6)}`);
});

test('armado a mano: espiral, fichas visibles y ocultas, 6 y 8 bloqueados', () => {
  for (const [visibles, sem] of [[true, 501], [false, 500], [true, 600], [false, 601], [true, 602], [false, 603]]) {
    const config = { colocaRecursos: 'j2', recursosVisibles: visibles, colocaNumeros: 'j3', numerosVisibles: visibles, colocaPuertos: 'j4', puertosVisibles: visibles };
    const { e } = jugarPartida(6, config, sem, 400);
    const H = e.tablero.hexes;
    // desierto sin número, el resto con número
    for (const id of e.tablero.ordenHexes) {
      if (e.terrenos[id] === 'desierto') assert.equal(e.numeros[id], null);
      else assert.ok(e.numeros[id] >= 2 && e.numeros[id] <= 12);
    }
    // ningún 6 u 8 pegado a otro 6 u 8
    for (const id of e.tablero.ordenHexes) {
      if (![6, 8].includes(e.numeros[id])) continue;
      for (const v of H[id].vecinos) assert.ok(![6, 8].includes(e.numeros[v]), '6 u 8 juntos');
    }
    // nunca más de 3 recursos iguales juntos
    for (const id of e.tablero.ordenHexes) {
      const t = e.terrenos[id];
      if (t !== 'desierto') assert.ok(tamanoGrupo(e.tablero, e.terrenos, id, t) <= 3, 'grumo de 4 o más');
    }
    const espirales = e.bitacora.filter((b) => b.tipo === 'espiral').length;
    assert.equal(espirales, 3, 'una espiral para recursos, otra para números y la vuelta de los puertos');
    // puertos a mano: cada muelle con uno, y son exactamente los del juego
    const lugares = Object.keys(e.tablero.puertos);
    assert.deepEqual(lugares.map((id) => e.puertos[id]).sort(), TABLEROS[e.tipoTablero].puertos.slice().sort());
    assert.ok(e.bitacora.some((b) => b.tipo === 'fichaColocada' && b.datos.etapa === 'puertos' && b.datos.puerto));
  }
});

test('puertos del sistema: al azar cambian entre partidas; fijos, siempre igual', () => {
  const tipos = (semilla, config = {}) => { const e = crearPartida({ jugadores: [1, 2, 3, 4].map((i) => ({ id: `j${i}`, nombre: `J${i}` })), semilla, config }); return Object.keys(e.tablero.puertos).map((id) => e.puertos[id]).join(','); };
  const azar = new Set([1, 2, 3, 4, 5, 6].map((s) => tipos(s)));
  assert.ok(azar.size > 1, 'por defecto los puertos salen al azar');
  const fijos = new Set([1, 2, 3].map((s) => tipos(s, { puertos: 'fijos' })));
  assert.equal(fijos.size, 1);
  const e = crearPartida({ jugadores: [1, 2, 3].map((i) => ({ id: `j${i}`, nombre: `J${i}` })), semilla: 9, config: { colocaPuertos: 'j1', puertosVisibles: true } });
  assert.equal(e.fase, 'armado');
  assert.equal(e.armado.etapa, 'puertos');
  assert.equal(accionesLegales(e, 'j1').length, Object.keys(e.tablero.puertos).length * 2, 'empieza en cualquier muelle, en los dos sentidos');
  const r = aplicar(e, 'j1', { tipo: 'iniciarEspiral', puerto: 'p3', sentido: 'antihorario' });
  assert.deepEqual(r.estado.armado.orden.slice(0, 3), ['p3', 'p2', 'p1']);
  const r2 = aplicar(r.estado, 'j1', { tipo: 'colocarFicha', ficha: 'lana' });
  assert.equal(r2.estado.puertos.p3, 'lana');
  assert.equal(tasaBanco(r2.estado, 'j1', 'lana'), 4, 'sin poblado ahí, sin puerto');
});

test('la vista de un jugador no muestra cartas ajenas ni el mazo', () => {
  const { e } = jugarPartida(4, {}, 777, 400);
  const v = vistaPara(e, 'j1');
  assert.equal(typeof v.mazo.quedan, 'number');
  assert.equal(v.semilla, undefined);
  for (const j of v.jugadores) {
    if (j.id === 'j1') assert.ok('madera' in j.recursos);
    else { assert.deepEqual(Object.keys(j.recursos), ['total']); assert.deepEqual(Object.keys(j.desarrollo), ['total']); }
  }
  for (const ev of v.bitacora) {
    if (ev.tipo === 'compraDesarrollo' && ev.jugador !== 'j1') assert.equal(ev.datos.tipo, undefined);
  }
});

test('jugadas inválidas se rechazan sin cambiar el estado', () => {
  const e = crearPartida({ jugadores: jugadores(4), semilla: 3 });
  const primero = quienesActuan(e)[0];
  const otro = e.jugadores.find((j) => j.id !== primero).id;
  assert.throws(() => aplicar(e, otro, { tipo: 'colocarInicial', vertice: 'v0', arista: 'a0' }), /No es tu turno/);
  assert.throws(() => aplicar(e, primero, { tipo: 'tirarDados' }), /no se puede hacer ahora/);
  const r = aplicar(e, primero, { tipo: 'colocarInicial', vertice: 'v0', arista: e.tablero.vertices.v0.aristas[0], nombre: 'Mi rancho' });
  assert.equal(r.estado.edificios.v0.nombre, 'Mi rancho');
  assert.equal(e.edificios.v0, undefined, 'el estado original no cambia');
  const vecino = e.tablero.vertices.v0.vecinos[0];
  const siguiente = quienesActuan(r.estado)[0];
  assert.throws(() => aplicar(r.estado, siguiente, { tipo: 'colocarInicial', vertice: vecino, arista: e.tablero.vertices[vecino].aristas[0] }), /distancia/);
});

test('comercio entre jugadores: oferta, respuestas y trato', () => {
  let { e } = jugarPartida(4, {}, 31, 0);
  // terminar la colocación con el bot
  const azar = crearAzar(5);
  while (e.fase !== 'tirar') { const id = quienesActuan(e)[0]; e = aplicar(e, id, elegirAccion(e, id, azar.siguiente)).estado; }
  e = aplicar(e, jugadorEnTurno(e), { tipo: 'tirarDados' }).estado;
  while (e.fase !== 'principal') { const id = quienesActuan(e)[0]; e = aplicar(e, id, elegirAccion(e, id, azar.siguiente)).estado; }
  const yo = jugadorEnTurno(e);
  const otro = e.orden.find((id) => id !== yo);
  // dar cartas conocidas para la prueba
  const J = (id) => e.jugadores.find((j) => j.id === id);
  J(yo).recursos.madera = 2; J(otro).recursos.mineral = 1;
  e = aplicar(e, yo, { tipo: 'proponerOferta', para: [otro], da: { madera: 2 }, pide: { mineral: 1 } }).estado;
  assert.throws(() => aplicar(e, yo, { tipo: 'construir', que: 'camino', id: 'a0' }), /cierra o cancela/);
  assert.throws(() => aplicar(e, otro, { tipo: 'construir', que: 'camino', id: 'a0' }), /No es tu turno/);
  e = aplicar(e, otro, { tipo: 'responderOferta', acepta: true }).estado;
  const antesYo = { ...J(yo).recursos }; const antesOtro = { ...J(otro).recursos };
  e = aplicar(e, yo, { tipo: 'cerrarOferta', con: otro }).estado;
  const K = (id) => e.jugadores.find((j) => j.id === id);
  assert.equal(K(yo).recursos.madera, antesYo.madera - 2);
  assert.equal(K(yo).recursos.mineral, antesYo.mineral + 1);
  assert.equal(K(otro).recursos.madera, antesOtro.madera + 2);
  assert.equal(K(otro).recursos.mineral, antesOtro.mineral - 1);
  assert.equal(e.comercio, null);
});

test('reparto inicial: con repartoDoble ambas casas reparten; sin él, solo la segunda', () => {
  for (const repartoDoble of [true, false]) {
    let e = crearPartida({ jugadores: jugadores(4), config: { repartoDoble }, semilla: 11 });
    const azar = crearAzar(5);
    while (e.fase === 'sorteo' || e.fase === 'colocacion') {
      const id = quienesActuan(e)[0];
      const antes = e.fase === 'colocacion' ? RECURSOS.reduce((s, r) => s + e.jugadores.find((j) => j.id === id).recursos[r], 0) : 0;
      const paso = e.colocacion?.paso ?? -1;
      const accion = elegirAccion(vistaPara(e, id), id, azar.siguiente);
      const r = aplicar(e, id, accion);
      if (accion.tipo === 'colocarInicial') {
        const j = r.estado.jugadores.find((x) => x.id === id);
        const total = RECURSOS.reduce((s, x) => s + j.recursos[x], 0);
        const esperado = r.estado.tablero.vertices[accion.vertice].hexes.filter((h) => r.estado.terrenos[h] !== 'desierto').length;
        const debeRecibir = repartoDoble || paso >= 4;
        assert.equal(total - antes, debeRecibir ? esperado : 0, `repartoDoble=${repartoDoble} paso ${paso}`);
      }
      e = r.estado;
    }
  }
});

test('desarrollo por turno: 1 por defecto, 2 con la regla, sin tope con 0; nunca la recién comprada', () => {
  const llegarAPrincipal = (config) => {
    let e = crearPartida({ jugadores: jugadores(4), config, semilla: 31 });
    const azar = crearAzar(5);
    while (e.fase !== 'tirar') { const id = quienesActuan(e)[0]; e = aplicar(e, id, elegirAccion(e, id, azar.siguiente)).estado; }
    e = aplicar(e, jugadorEnTurno(e), { tipo: 'tirarDados' }).estado;
    while (e.fase !== 'principal') { const id = quienesActuan(e)[0]; e = aplicar(e, id, elegirAccion(e, id, azar.siguiente)).estado; }
    const yo = jugadorEnTurno(e);
    // cartas conocidas para la prueba: 3 tesoros de turnos pasados y 1 comprada en este turno
    const j = e.jugadores.find((x) => x.id === yo);
    j.desarrollo = [0, 1, 2].map(() => ({ tipo: 'tesoro', compradaEnTurno: e.turno - 1 })).concat({ tipo: 'tesoro', compradaEnTurno: e.turno });
    return { e, yo };
  };
  const tesoro = { tipo: 'jugarDesarrollo', carta: 'tesoro', recursos: ['madera', 'lana'] };
  const jugables = (e, yo) => accionesLegales(e, yo).filter((a) => a.tipo === 'jugarDesarrollo').length;
  for (const [config, cuantas, sinTope] of [[{}, 1], [{ desarrolloPorTurno: 2 }, 2], [{ desarrolloPorTurno: 3 }, 3], [{ desarrolloPorTurno: 0 }, 3, true], [{ desarrolloSinTope: true }, 3, true]]) {
    let { e, yo } = llegarAPrincipal(config);
    for (let i = 0; i < cuantas; i++) e = aplicar(e, yo, tesoro).estado;
    assert.equal(jugables(e, yo), 0, `${JSON.stringify(config)}: no debe quedar otra jugable`);
    assert.throws(() => aplicar(e, yo, tesoro), sinTope ? /compraste en este turno/ : /cartas? de desarrollo por turno/);
    // en el turno siguiente el contador vuelve a 0
    e = aplicar(e, yo, { tipo: 'terminarTurno' }).estado;
    assert.equal(e.jugadores.find((x) => x.id === yo).desarrollosEsteTurno, 0);
  }
  // partidas guardadas antes del contador: jugoDesarrolloEsteTurno cuenta como 1
  let { e, yo } = llegarAPrincipal({ desarrolloPorTurno: 2 });
  const j = e.jugadores.find((x) => x.id === yo);
  delete j.desarrollosEsteTurno; j.jugoDesarrolloEsteTurno = true;
  e = aplicar(e, yo, tesoro).estado;
  assert.throws(() => aplicar(e, yo, tesoro), /2 cartas de desarrollo por turno/);
});

test('faltaPremio: mínimo, superar a quien lo tiene, empate sin dueño y ya es tuyo', () => {
  const e = crearPartida({ jugadores: [1, 2, 3].map((i) => ({ id: `j${i}`, nombre: `J${i}` })), semilla: 5 });
  const perros = (a, b, c, dueno) => {
    [a, b, c].forEach((n, i) => (e.jugadores[i].perrosJugados = n));
    e.jauria = dueno ? { jugador: dueno, perros: e.jugadores.find((j) => j.id === dueno).perrosJugados } : null;
    return faltaPremio(e, 'j1', 'jauria').falta;
  };
  assert.equal(perros(0, 0, 0), 3);
  assert.equal(perros(2, 2, 0), 1);
  assert.equal(perros(2, 4, 0, 'j2'), 3);
  assert.equal(perros(3, 3, 0, 'j2'), 1, 'empatar no basta');
  assert.equal(perros(3, 1, 0, 'j1'), 0);

  // caminos: tramos seguidos por la orilla de fichas distintas
  const T = e.tablero;
  const tramo = (inicio, n) => {
    const buscar = (v, vistos, aristas) => {
      if (aristas.length === n) return aristas;
      for (const a of T.vertices[v].aristas) {
        const otro = T.aristas[a].vertices.find((x) => x !== v);
        if (vistos.has(otro) || e.caminos[a]) continue;
        const r = buscar(otro, new Set([...vistos, otro]), [...aristas, a]);
        if (r) return r;
      }
      return null;
    };
    return buscar(inicio, new Set([inicio]), []);
  };
  const vertices = Object.keys(T.vertices);
  const poner = (id, v, n) => tramo(v, n).forEach((a) => (e.caminos[a] = id));
  assert.equal(faltaPremio(e, 'j1', 'granCamino').falta, 5);
  poner('j1', vertices[0], 2);
  assert.equal(faltaPremio(e, 'j1', 'granCamino').falta, 3);
  poner('j2', vertices.at(-1), 6);
  e.granCamino = { jugador: 'j2', largo: 6 };
  assert.deepEqual(faltaPremio(e, 'j1', 'granCamino'), { llevas: 2, meta: 7, falta: 5, dueno: 'j2' });
  e.granCamino = null; // empate arriba: nadie lo tiene, pero igual hay que superarlo
  assert.equal(faltaPremio(e, 'j1', 'granCamino').meta, 7);
  e.granCamino = { jugador: 'j2', largo: 6 };
  assert.equal(faltaPremio(e, 'j2', 'granCamino').falta, 0);
});

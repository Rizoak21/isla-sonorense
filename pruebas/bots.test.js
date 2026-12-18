// Bots jugando solo con su vista (vistaPara): no ven cartas ajenas ni el mazo.
// Revisa que terminen partidas, que Medio le gane a Principiante y Difícil a Medio, que Diablo juegue
// partidas completas y que la cuenta de cartas y los mundos posibles cuadren con lo que se ve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, jugadorEnTurno, accionesLegales, puntos, jugadorPorId } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { elegirJugada } from '../ia/bots.js';
import { crearAzar } from '../motor/azar.js';
import { estimarManos } from '../ia/cartas.js';
import { determinizar } from '../ia/mundo.js';

// Los bots usan Math.random para no jugar siempre igual; en las pruebas se fija para que el
// resultado sea el mismo en cada corrida.
const azarPruebas = crearAzar(20261218);
Math.random = () => azarPruebas.siguiente();

// Diablo piensa por tiempo; en las pruebas, con pocos mundos para que sea rápido y repetible.
const AJUSTES_PRUEBA = { tiempoMs: 0, minMundos: 2, maxMundos: 2, muestrasColocacion: 2 };

function partida(dificultades, semilla, config = {}) {
  const jugadores = dificultades.map((d, i) => ({ id: `j${i + 1}`, nombre: `${d} ${i + 1}`, tipo: 'bot', dificultad: d }));
  let e = crearPartida({ jugadores, semilla, config });
  let atorado = 0, jugadas = 0, enTurno = 0, ultimoTurno = -1;
  while (e.fase !== 'fin' && jugadas < 30000) {
    const quien = quienesActuan(e);
    const id = quien.length > 1 ? quien[1] : quien[0];
    const j = e.jugadores.find((x) => x.id === id);
    if (e.turno !== ultimoTurno) { ultimoTurno = e.turno; enTurno = 0; }
    let acc = elegirJugada(vistaPara(e, id), id, j.dificultad, AJUSTES_PRUEBA);
    // seguro: ningún bot se queda dando vueltas en su turno
    if (++enTurno > 80 && e.fase === 'principal' && id === jugadorEnTurno(e)) atorado++;
    if (enTurno > 80 && e.fase === 'principal' && id === jugadorEnTurno(e)) acc = e.comercio ? { tipo: 'cancelarOferta' } : { tipo: 'terminarTurno' };
    assert.ok(acc, `el bot ${id} no eligió jugada en fase ${e.fase}`);
    e = aplicar(e, id, acc).estado;
    jugadas++;
  }
  assert.equal(e.fase, 'fin', 'la partida no terminó');
  assert.equal(atorado, 0, 'un bot se quedó dando vueltas en su turno');
  return e;
}

test('bots con su vista terminan partidas de 3 a 6, y Medio le gana a Principiante', () => {
  let ganaMedio = 0, partidas = 0, turnos = 0;
  for (let s = 1; s <= 24; s++) {
    const n = 3 + (s % 4);
    // mitad Medio, mitad Principiante, alternando asientos
    const difs = Array.from({ length: n }, (_, i) => ((i + s) % 2 ? 'medio' : 'principiante'));
    const e = partida(difs, 1000 + s);
    const g = e.jugadores.find((j) => j.id === e.ganador);
    if (g.dificultad === 'medio') ganaMedio += 1;
    partidas++;
    turnos += e.turno;
  }
  console.log(`# Medio ganó ${ganaMedio} de ${partidas} · turnos promedio ${Math.round(turnos / partidas)}`);
  assert.ok(ganaMedio / partidas >= 0.6, `Medio solo ganó ${ganaMedio} de ${partidas}`);
});

test('6 bots Medio terminan una partida, con y sin construcción especial', () => {
  assert.ok(partida(Array(6).fill('medio'), 77).ganador);
  const e = partida(Array(6).fill('medio'), 78, { construccionEspecial: true });
  assert.ok(e.ganador);
  assert.ok(e.bitacora.some((b) => b.tipo === 'pasaEspecial'), 'no hubo construcción especial');
});

test('mazo sin fin: al vaciarse se baraja un mazo completo', () => {
  const libre = { mazoIlimitado: true, puntosParaGanar: 15 };
  for (const [difs, semilla] of [[Array(4).fill('medio'), 91], [['medio', 'principiante', 'medio', 'principiante', 'medio', 'principiante'], 92]]) {
    const e = partida(difs, semilla, libre);
    assert.ok(e.ganador);
  }
  // a mano: mazo vacío, con mazoIlimitado se puede comprar; sin él, no
  for (const mazoIlimitado of [true, false]) {
    let e = crearPartida({ jugadores: ['a', 'b', 'c'].map((id) => ({ id, nombre: id, tipo: 'bot', dificultad: 'medio' })), semilla: 5, config: { mazoIlimitado } });
    while (e.fase !== 'tirar') { const id = quienesActuan(e)[0]; e = aplicar(e, id, elegirJugada(vistaPara(e, id), id, 'medio')).estado; }
    const id = jugadorEnTurno(e);
    e = aplicar(e, id, { tipo: 'tirarDados' }).estado;
    while (e.fase !== 'principal') { const q = quienesActuan(e)[0]; e = aplicar(e, q, elegirJugada(vistaPara(e, q), q, 'medio')).estado; }
    e = structuredClone(e); e.mazo = []; Object.assign(e.jugadores.find((j) => j.id === id).recursos, { lana: 3, heno: 3, mineral: 3 });
    const puede = accionesLegales(e, id).some((a) => a.tipo === 'comprarDesarrollo');
    assert.equal(puede, mazoIlimitado);
    if (mazoIlimitado) {
      const r = aplicar(e, id, { tipo: 'comprarDesarrollo' }).estado;
      assert.ok(r.mazo.length > 0);
      assert.ok(r.mazo.includes('perroGuardian') && r.mazo.includes('monumento'), 'el relleno no es un mazo completo');
    }
  }
});

test('sin límites: piezas que no se acaban y meta alta alcanzable', () => {
  const e = partida(Array(4).fill('medio'), 93, { mazoIlimitado: true, piezasIlimitadas: true, puntosParaGanar: 18 });
  assert.ok(e.ganador);
  const g = e.jugadores.find((j) => j.id === e.ganador);
  assert.deepEqual(g.piezas, { camino: 15, poblado: 5, ciudad: 4 }, 'las piezas no deben gastarse');
});

test('final por estancamiento: con meta inalcanzable gana quien va arriba tras 10 rondas sin sumar', () => {
  const e = partida(Array(4).fill('medio'), 94, { puntosParaGanar: 40 });
  const fin = e.bitacora.findLast((b) => b.tipo === 'victoria');
  assert.ok(fin.datos.estancamiento, 'debió terminar por estancamiento');
  assert.ok(e.bitacora.some((b) => b.tipo === 'avisoEstancamiento' && b.datos.faltan === 5), 'faltó el aviso de la ronda 5');
  const max = Math.max(...e.jugadores.map((j) => puntos(e, j.id)));
  assert.equal(puntos(e, e.ganador), max);
});

// ---------------------------------------------------------------- Fase 3: Difícil y Diablo

const reparto = (a, b, s, n) => Array.from({ length: n }, (_, i) => ((i + s + Math.floor(s / 4)) % 2 ? a : b));

test('Difícil le gana a Medio (mismos asientos para los dos)', () => {
  let gana = 0, esperado = 0;
  const N = 40;
  for (let s = 0; s < N; s++) {
    const difs = reparto('dificil', 'medio', s, 3 + (s % 4));
    esperado += difs.filter((d) => d === 'dificil').length / difs.length;
    const e = partida(difs, 5000 + s);
    if (e.jugadores.find((j) => j.id === e.ganador).dificultad === 'dificil') gana++;
  }
  console.log(`# Difícil ganó ${gana} de ${N} (con fuerzas iguales serían ${esperado.toFixed(1)})`);
  assert.ok(gana >= N * 0.55, `Difícil solo ganó ${gana} de ${N}`);
});

test('Diablo juega partidas completas con su vista (3 y 6, Sin límites, estancamiento)', () => {
  const e1 = partida(['diablo', 'dificil', 'medio'], 6001);
  assert.ok(e1.ganador);
  const e2 = partida(['diablo', 'medio', 'dificil', 'diablo', 'medio', 'dificil'], 6002, { construccionEspecial: true });
  assert.ok(e2.ganador);
  const e3 = partida(['diablo', 'dificil', 'diablo', 'medio'], 6003, { mazoIlimitado: true, piezasIlimitadas: true, puntosParaGanar: 14 });
  assert.ok(e3.ganador);
  const e4 = partida(['diablo', 'dificil', 'medio', 'dificil'], 6004, { puntosParaGanar: 40, repartoDoble: false });
  assert.ok(e4.bitacora.findLast((b) => b.tipo === 'victoria').datos.estancamiento, 'debió terminar por estancamiento');
});

test('cuenta de cartas y mundos posibles: cuadran con lo que se ve y no tocan el estado real', () => {
  const jugadores = ['a', 'b', 'c', 'd'].map((id) => ({ id, nombre: id, tipo: 'bot', dificultad: 'medio' }));
  let e = crearPartida({ jugadores, semilla: 77 });
  for (let k = 0; k < 600 && e.fase !== 'fin'; k++) {
    const q = quienesActuan(e);
    const id = q.length > 1 ? q[1] : q[0];
    if (k % 40 === 0 && e.fase !== 'armado') {
      const v = vistaPara(e, 'a');
      const manos = estimarManos(v, 'a');
      for (const j of e.jugadores) {
        const total = Object.values(manos[j.id]).reduce((s, x) => s + x, 0);
        assert.ok(Math.abs(total - Object.values(j.recursos).reduce((s, x) => s + x, 0)) < 1e-6, 'el total estimado no cuadra');
        assert.ok(Object.values(manos[j.id]).every((x) => x >= -1e-9), 'cantidad negativa');
      }
      assert.deepEqual(manos.a, jugadorPorId(e, 'a').recursos, 'la mano propia debe ser exacta');
      const antes = JSON.stringify(v);
      const w = determinizar(v, 'a');
      assert.equal(JSON.stringify(v), antes, 'determinizar no debe cambiar la vista');
      assert.equal(w.mazo.length, e.mazo.length);
      for (const j of e.jugadores) {
        const wj = jugadorPorId(w, j.id);
        assert.equal(Object.values(wj.recursos).reduce((s, x) => s + x, 0), Object.values(j.recursos).reduce((s, x) => s + x, 0));
        assert.equal(wj.desarrollo.length, j.desarrollo.length);
      }
      // en el mundo posible se puede seguir jugando con el motor
      const qw = quienesActuan(w);
      assert.ok(accionesLegales(w, qw.length > 1 ? qw[1] : qw[0]).length > 0);
    }
    e = aplicar(e, id, elegirJugada(vistaPara(e, id), id, 'medio')).estado;
  }
});

test('bots con "Desarrollo por turno" en 3 y sin tope (con Sin límites) terminan sin atorarse', () => {
  for (const [config, semilla] of [[{ desarrolloPorTurno: 3 }, 7101], [{ desarrolloPorTurno: 0, mazoIlimitado: true, piezasIlimitadas: true }, 7102]]) {
    const e = partida(['principiante', 'medio', 'dificil', 'diablo'], semilla, config);
    const tope = config.desarrolloPorTurno || Infinity;
    // ningún jugador pasó del tope en un mismo turno
    const porTurno = {};
    let turno = 0;
    for (const ev of e.bitacora) {
      if (ev.turno != null) turno = ev.turno;
      if (ev.tipo !== 'jugarDesarrollo') continue;
      const k = `${turno}-${ev.jugador}`;
      porTurno[k] = (porTurno[k] || 0) + 1;
      assert.ok(porTurno[k] <= tope, `${ev.jugador} jugó ${porTurno[k]} cartas en el turno ${turno}`);
    }
  }
});

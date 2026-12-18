// Bots jugando solo con su vista (vistaPara): no ven cartas ajenas ni el mazo.
// Revisa que Medio termine partidas y que le gane a Principiante la mayoría de las veces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, jugadorEnTurno, accionesLegales, puntos } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { elegirJugada } from '../ia/bots.js';

function partida(dificultades, semilla, config = {}) {
  const jugadores = dificultades.map((d, i) => ({ id: `j${i + 1}`, nombre: `${d} ${i + 1}`, tipo: 'bot', dificultad: d }));
  let e = crearPartida({ jugadores, semilla, config });
  let atorado = 0, jugadas = 0, enTurno = 0, ultimoTurno = -1;
  while (e.fase !== 'fin' && jugadas < 30000) {
    const quien = quienesActuan(e);
    const id = quien.length > 1 ? quien[1] : quien[0];
    const j = e.jugadores.find((x) => x.id === id);
    if (e.turno !== ultimoTurno) { ultimoTurno = e.turno; enTurno = 0; }
    let acc = elegirJugada(vistaPara(e, id), id, j.dificultad);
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

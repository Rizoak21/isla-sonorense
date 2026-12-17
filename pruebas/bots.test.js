// Bots jugando solo con su vista (vistaPara): no ven cartas ajenas ni el mazo.
// Revisa que Medio termine partidas y que le gane a Principiante la mayoría de las veces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, jugadorEnTurno } from '../motor/reglas.js';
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

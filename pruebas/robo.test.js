// Robo boca abajo: quien roba (persona) elige una carta de la víctima sin verla; si la víctima es persona,
// antes las acomoda. Ejecutar: node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, accionesLegales, jugadorPorId, cartasEnRobo } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { RECURSOS } from '../motor/datos.js';
import { elegirAccion } from '../ia/medio.js';

/** Juega con el bot Medio por todos hasta que alguien de `ladrones` llega a la fase pedida. */
function hastaRobo(tipos, semilla) {
  const jugadores = tipos.map((tipo, i) => ({ id: `j${i + 1}`, nombre: `J${i + 1}`, tipo, dificultad: 'medio' }));
  let e = crearPartida({ jugadores, semilla });
  for (let paso = 0; paso < 20000 && e.fase !== 'fin'; paso++) {
    if (e.fase === 'robarCarta') return e;
    const id = quienesActuan(e)[0];
    const a = elegirAccion(vistaPara(e, id), id) || accionesLegales(e, id)[0];
    e = aplicar(e, id, a).estado;
  }
  return null;
}

const total = (j) => RECURSOS.reduce((s, r) => s + j.recursos[r], 0);

test('robo entre personas: acomodar, levantar y elegir boca abajo', () => {
  let e = null;
  for (let s = 1; !e && s < 40; s++) e = hastaRobo(['humano', 'humano', 'humano'], s);
  assert.ok(e, 'no se llegó a un robo');
  const { ladron, victima } = e.robo;
  assert.equal(e.robo.etapa, 'acomodar');
  assert.deepEqual(quienesActuan(e), [victima]);
  const v = jugadorPorId(e, victima);
  assert.equal(e.robo.orden.length, total(v));
  // quien roba y los demás no ven el orden; la víctima sí
  assert.deepEqual(vistaPara(e, ladron).robo.orden, { quedan: total(v) });
  assert.ok(Array.isArray(vistaPara(e, victima).robo.orden));
  assert.equal(cartasEnRobo(vistaPara(e, ladron)), total(v));
  // quien roba todavía no puede elegir
  assert.throws(() => aplicar(e, ladron, { tipo: 'elegirCarta', posicion: 0 }));
  // acomodar: solo un orden con las mismas cartas
  const alReves = e.robo.orden.slice().reverse();
  e = aplicar(e, victima, { tipo: 'acomodarCartas', orden: alReves }).estado;
  assert.deepEqual(e.robo.orden, alReves);
  assert.throws(() => aplicar(e, victima, { tipo: 'acomodarCartas', orden: alReves.map(() => 'mineral').concat('lana') }));
  e = aplicar(e, victima, { tipo: 'listoCartas' }).estado;
  assert.equal(e.robo.etapa, 'elegir');
  assert.deepEqual(quienesActuan(e), [ladron]);
  assert.throws(() => aplicar(e, victima, { tipo: 'acomodarCartas', orden: alReves }));
  assert.equal(accionesLegales(vistaPara(e, ladron), ladron).length, total(v));
  // levantar una y dejar que se acabe el tiempo (elegir sin posición): se lleva la levantada
  const p = e.robo.orden.length - 1;
  e = aplicar(e, ladron, { tipo: 'apuntarCarta', posicion: p }).estado;
  assert.equal(vistaPara(e, victima).robo.apunta, p);
  const antes = { ...jugadorPorId(e, ladron).recursos }, r = e.robo.orden[p];
  e = aplicar(e, ladron, { tipo: 'elegirCarta' }).estado;
  assert.equal(jugadorPorId(e, ladron).recursos[r], antes[r] + 1);
  assert.equal(e.robo, null);
  assert.notEqual(e.fase, 'robarCarta');
  const ev = e.bitacora.at(-1);
  assert.deepEqual([ev.tipo, ev.datos.recurso, ev.datos.posicion], ['robo', r, p]);
  // los demás solo ven que hubo robo
  const otro = e.jugadores.find((j) => j.id !== ladron && j.id !== victima).id;
  assert.equal(vistaPara(e, otro).bitacora.at(-1).datos.recurso, undefined);
});

test('persona le roba a un bot: elige boca abajo sin esperar; bot roba al instante', () => {
  let e = null;
  for (let s = 1; !e && s < 60; s++) {
    const x = hastaRobo(['humano', 'bot', 'bot'], s);
    if (x && x.robo.ladron === 'j1') e = x;
  }
  assert.ok(e, 'no se llegó a un robo de la persona');
  assert.equal(e.robo.etapa, 'elegir');
  const n = cartasEnRobo(e);
  e = aplicar(e, 'j1', { tipo: 'elegirCarta', posicion: n - 1 }).estado;
  assert.equal(e.robo, null);
  // un bot nunca pasa por la fase boca abajo
  for (let s = 1; s < 15; s++) {
    let x = crearPartida({ jugadores: ['a', 'b', 'c'].map((id) => ({ id, nombre: id, tipo: 'bot', dificultad: 'medio' })), semilla: s });
    for (let k = 0; k < 3000 && x.fase !== 'fin'; k++) {
      assert.notEqual(x.fase, 'robarCarta');
      const id = quienesActuan(x)[0];
      x = aplicar(x, id, elegirAccion(vistaPara(x, id), id) || accionesLegales(x, id)[0]).estado;
    }
  }
});

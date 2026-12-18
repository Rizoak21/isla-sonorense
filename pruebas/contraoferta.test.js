// Contraofertas: quien recibe una oferta propone otro trato a quien ofreció; este puede cerrarlo.
// Ejecutar: node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, accionesLegales, jugadorPorId, jugadorEnTurno } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { RECURSOS } from '../motor/datos.js';
import { TIEMPOS_SALA, venceTrasContra } from '../motor/sala.js';
import { elegirAccion as medio } from '../ia/medio.js';
import { elegirAccion as dificil } from '../ia/dificil.js';

const nada = () => Object.fromEntries(RECURSOS.map((r) => [r, 0]));
const una = (r) => ({ ...nada(), [r]: 1 });

/** Juega con Medio hasta que quien tiene el turno (fase principal) y j2 tienen cartas distintas para tratar. */
function hastaComercio(semilla) {
  const jugadores = ['j1', 'j2', 'j3'].map((id) => ({ id, nombre: id.toUpperCase(), tipo: 'humano', dificultad: 'medio' }));
  let e = crearPartida({ jugadores, semilla });
  for (let paso = 0; paso < 20000 && e.fase !== 'fin'; paso++) {
    const yo = jugadorEnTurno(e);
    if (e.fase === 'principal' && !e.comercio && yo !== 'j2') {
      const mia = jugadorPorId(e, yo).recursos, suya = jugadorPorId(e, 'j2').recursos;
      const a = RECURSOS.find((r) => mia[r] > 0);
      const b = RECURSOS.find((r) => r !== a && suya[r] > 0 && RECURSOS.some((s) => s !== r && s !== a && suya[s] > 0));
      if (a && b) return { e, yo, a, b };
    }
    const id = quienesActuan(e)[0];
    e = aplicar(e, id, medio(vistaPara(e, id), id) || accionesLegales(e, id)[0]).estado;
  }
  return null;
}

function preparar() {
  for (let s = 1; s < 40; s++) { const r = hastaComercio(s); if (r) return r; }
  throw new Error('no se llegó a un turno con comercio');
}

test('contraoferta: se guarda, se cierra con sus términos y cuenta en la bitácora', () => {
  const { e: e0, yo, a, b } = preparar();
  let e = aplicar(e0, yo, { tipo: 'proponerOferta', para: ['j2'], da: una(a), pide: una(b) }).estado;
  assert.deepEqual(e.comercio.respuestas, { j2: 'pendiente' });
  // la contraoferta de j2: da la misma carta pero pide además la que quien ofrece dio
  const suya = jugadorPorId(e, 'j2').recursos;
  const otra = RECURSOS.find((r) => r !== a && r !== b && suya[r] > 0);
  const contra = { da: { ...una(b), [otra]: 1 }, pide: una(a) };
  assert.ok(accionesLegales(e, 'j2').some((x) => x.contra), 'los bots tienen contraofertas cercanas');
  // no se puede contraofrecer lo mismo, ni dar lo que no tienes, ni dar y pedir el mismo recurso
  assert.throws(() => aplicar(e, 'j2', { tipo: 'responderOferta', contra: { da: una(b), pide: una(a) } }), /misma oferta/);
  assert.throws(() => aplicar(e, 'j2', { tipo: 'responderOferta', contra: { da: { ...nada(), [b]: 30 }, pide: una(a) } }), /No tienes/);
  assert.throws(() => aplicar(e, 'j2', { tipo: 'responderOferta', contra: { da: una(b), pide: una(b) } }), /mismo recurso/);
  e = aplicar(e, 'j2', { tipo: 'responderOferta', contra }).estado;
  assert.equal(e.comercio.respuestas.j2, 'contra');
  assert.equal(e.comercio.contraofertas, 1);
  assert.deepEqual(e.comercio.contras.j2, { da: una(a), pide: { ...una(b), [otra]: 1 } });
  // ya contestó: no puede volver a contraofrecer
  assert.throws(() => aplicar(e, 'j2', { tipo: 'responderOferta', contra }));
  assert.ok(accionesLegales(e, yo).some((x) => x.tipo === 'cerrarOferta' && x.con === 'j2'));
  const antes = { yo: { ...jugadorPorId(e, yo).recursos }, j2: { ...jugadorPorId(e, 'j2').recursos } };
  const r = aplicar(e, yo, { tipo: 'cerrarOferta', con: 'j2' });
  e = r.estado;
  assert.equal(e.comercio, null);
  assert.equal(jugadorPorId(e, yo).recursos[a], antes.yo[a] - 1);
  assert.equal(jugadorPorId(e, yo).recursos[b], antes.yo[b] + 1);
  assert.equal(jugadorPorId(e, yo).recursos[otra], antes.yo[otra] + 1);
  assert.equal(jugadorPorId(e, 'j2').recursos[otra], antes.j2[otra] - 1);
  const ev = e.bitacora.at(-1);
  assert.equal(ev.tipo, 'trato');
  assert.equal(ev.datos.contra, true);
  assert.ok(e.bitacora.some((x) => x.tipo === 'contraoferta' && x.jugador === 'j2'));
});

test('contraoferta: los bots contestan y cierran solo con jugadas válidas', () => {
  for (const bot of [medio, dificil]) {
    for (let s = 1; s <= 12; s++) {
      const r = hastaComercio(s);
      if (!r) continue;
      const { yo, a, b } = r;
      // una oferta mala para quien la recibe: pide 1 y da 1, o pide 2 y da 1
      let e = aplicar(r.e, yo, { tipo: 'proponerOferta', para: 'todos', da: una(a), pide: { ...nada(), [b]: 1 + (s % 2) } }).estado;
      for (const id of Object.keys(e.comercio.respuestas)) {
        const acc = bot(vistaPara(e, id), id);
        assert.equal(acc.tipo, 'responderOferta');
        e = aplicar(e, id, acc).estado;
      }
      // quien ofreció (si un bot juega por él): cierra o retira, nunca se traba
      const acc = bot(vistaPara(e, yo), yo);
      assert.ok(['cerrarOferta', 'cancelarOferta'].includes(acc.tipo));
      e = aplicar(e, yo, acc).estado;
      assert.equal(e.comercio, null);
    }
  }
});

test('reloj de la oferta: cada contraoferta suma 15 s, sin pasar de 60 s', () => {
  const t0 = 1_000_000;
  const vence = t0 + TIEMPOS_SALA.oferta;
  assert.equal(venceTrasContra(vence, t0), t0 + 60_000);             // 45 + 15 = 60
  assert.equal(venceTrasContra(t0 + 60_000, t0), t0 + 60_000);       // ya en el tope
  assert.equal(venceTrasContra(vence, t0 + 40_000), vence + 15_000); // le quedaban 5 s: 20 s
});

// Los bots proponen tratos: solo los que les completan algo que construir, uno por turno, nunca
// a quien está a 1–2 puntos de ganar; y en línea esperan la respuesta de las personas.
// Ejecutar: node --test pruebas/
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPartida, aplicar, quienesActuan, accionesLegales, jugadorPorId, jugadorEnTurno } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { RECURSOS, COSTOS } from '../motor/datos.js';
import { crearAzar } from '../motor/azar.js';
import { elegirJugada } from '../ia/bots.js';
import { objetivos, faltantes, cercaDeGanar, OFERTAS_BOT } from '../ia/valor.js';
import { ofrecerTrato } from '../ia/medio.js';
import { Sala } from '../servidor/sala.js';
import { unirVista } from '../web/red.js';
import { TIEMPOS_SALA } from '../motor/sala.js';

const azarPruebas = crearAzar(20261219);
Math.random = () => azarPruebas.siguiente();
const AJUSTES_PRUEBA = { tiempoMs: 0, minMundos: 2, maxMundos: 2, muestrasColocacion: 2 };

test('bots: proponen tratos que les completan una construcción, a lo más dos por turno y a nadie cerca de ganar', () => {
  let ofertas = 0, tratos = 0;
  for (const [n, difs] of [[0, ['medio', 'dificil', 'diablo', 'principiante']], [1, ['dificil', 'medio', 'medio']], [2, ['medio', 'medio', 'dificil', 'medio', 'dificil']]]) {
    const jugadores = difs.map((d, i) => ({ id: `j${i + 1}`, nombre: d, tipo: 'bot', dificultad: d }));
    let e = crearPartida({ jugadores, semilla: 7100 + n });
    for (let paso = 0; paso < 30000 && e.fase !== 'fin'; paso++) {
      const q = quienesActuan(e);
      const id = q.length > 1 ? q[1] : q[0];
      const j = jugadorPorId(e, id);
      const v = vistaPara(e, id);
      const acc = elegirJugada(v, id, j.dificultad, AJUSTES_PRUEBA);
      if (acc.tipo === 'proponerOferta') {
        ofertas++;
        assert.equal(id, jugadorEnTurno(e));
        assert.ok(e.ofertasTurno < OFERTAS_BOT.porTurno, 'a lo más dos ofertas por turno');
        // le completa algo que construir y no le falta nada de lo que da
        const tras = Object.fromEntries(RECURSOS.map((r) => [r, j.recursos[r] + (acc.pide[r] || 0) - (acc.da[r] || 0)]));
        assert.ok(RECURSOS.every((r) => tras[r] >= 0));
        assert.ok(objetivos(v, id).some((o) => faltantes(o.costo, j.recursos) > 0 && faltantes(o.costo, tras) === 0), 'completa una construcción');
        // nunca a quien está a 1–2 puntos de ganar
        for (const otro of acc.para) assert.ok(otro !== id && !cercaDeGanar(v, otro));
        assert.ok(acc.para.length > 0);
      }
      e = aplicar(e, id, acc).estado;
      if (e.bitacora.at(-1)?.tipo === 'trato') tratos++;
    }
    assert.equal(e.fase, 'fin');
  }
  console.log(`# ${ofertas} ofertas de bots, ${tratos} tratos cerrados`);
  assert.ok(ofertas > 20 && tratos > 3, 'los bots proponen y a veces cierran tratos');
});

test('bots: no le ofrecen a quien está a 1–2 puntos de ganar; la segunda oferta mejora la primera y no hay tercera', () => {
  const jugadores = ['j1', 'j2', 'j3'].map((id) => ({ id, nombre: id, tipo: 'bot', dificultad: 'medio' }));
  let e = crearPartida({ jugadores, semilla: 3 });
  // jugar hasta un turno en que Medio quiera ofrecer
  let oferta = null;
  for (let paso = 0; paso < 20000 && e.fase !== 'fin'; paso++) {
    const yo = jugadorEnTurno(e);
    if (e.fase === 'principal' && !e.comercio && (oferta = ofrecerTrato(vistaPara(e, yo), yo))) break;
    const q = quienesActuan(e);
    const id = q.length > 1 ? q[1] : q[0];
    e = aplicar(e, id, elegirJugada(vistaPara(e, id), id, 'medio')).estado;
  }
  assert.ok(oferta, 'Medio quiso ofrecer');
  const yo = jugadorEnTurno(e);
  // con la meta a 2 puntos de lo que llevan todos, nadie es destino: no hay oferta
  const cerca = structuredClone(e);
  cerca.config.puntosParaGanar = 4;
  assert.ok(cerca.jugadores.filter((j) => j.id !== yo).every((j) => cercaDeGanar(cerca, j.id)));
  assert.equal(ofrecerTrato(vistaPara(cerca, yo), yo), null);
  // tras ofrecer y que se retire, la segunda (si la hay) da más o pide menos; una tercera ya no
  let e2 = aplicar(e, yo, oferta).estado;
  e2 = aplicar(e2, yo, { tipo: 'cancelarOferta' }).estado;
  const segunda = ofrecerTrato(vistaPara(e2, yo), yo);
  if (segunda) {
    assert.ok(RECURSOS.every((r) => segunda.da[r] >= oferta.da[r] && segunda.pide[r] <= oferta.pide[r]));
    assert.ok(RECURSOS.some((r) => segunda.da[r] !== oferta.da[r] || segunda.pide[r] !== oferta.pide[r]));
    e2 = aplicar(e2, yo, segunda).estado;
    e2 = aplicar(e2, yo, { tipo: 'cancelarOferta' }).estado;
  }
  assert.equal(ofrecerTrato(vistaPara(e2, yo), yo), null);
});

test('sala: la oferta de un bot espera a la persona; si acepta, el bot cierra el trato', () => {
  const az = crearAzar(11);
  const vistas = {};
  const sala = new Sala(null, {
    azar: az.siguiente,
    enviar: (pid, m) => { if (m.t === 'partida') vistas[pid] = { v: unirVista(vistas[pid]?.v, m), relojes: m.relojes }; },
  });
  const r = sala.hola({ codigo: 'K7MQ2', llave: 'a'.repeat(20), nombre: 'Rizo', color: 'azul', crear: { reglas: { jugadores: 4, velocidad: 'rapida' }, asientos: [{ tipo: 'abierto' }, { tipo: 'bot', dificultad: 'medio' }, { tipo: 'bot', dificultad: 'medio' }] } }, 1000);
  const ana = sala.hola({ llave: 'b'.repeat(20), nombre: 'Ana', color: 'rojo' }, 1010).pid;
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(r.pid, { t: 'iniciar' }, 2100);
  const P = () => sala.datos.partida;
  const humanos = { [r.pid]: 'j1', [ana]: P().jugadorDe[ana] };
  const bots = P().e.jugadores.filter((j) => j.tipo === 'bot').map((j) => j.id);
  let t = 2200, s = 0, probadas = 0, aceptadas = 0;
  for (let i = 0; i < 20000 && P().e.fase !== 'fin' && aceptadas < 1; i++) {
    const e = P().e;
    const c = e.comercio;
    // una oferta de bot con una persona pendiente: el bot no la cierra ni la retira mientras la persona piensa
    const pidPend = c && bots.includes(c.de) && Object.keys(humanos).find((p) => c.respuestas[humanos[p]] === 'pendiente');
    if (pidPend) {
      probadas++;
      const jid = humanos[pidPend];
      const vence = vistas[pidPend].relojes.oferta;
      assert.ok(vence > t, 'la persona ve el reloj de la oferta');
      // pasan unos segundos: los bots ya contestaron, pero la oferta sigue esperando a la persona
      for (const p of Object.keys(humanos)) if (p !== pidPend && c.respuestas[humanos[p]] === 'pendiente') sala.mensaje(p, { t: 'jugada', s: ++s, accion: { tipo: 'responderOferta', acepta: false } }, t);
      t += 5000; sala.tick(t);
      assert.ok(P().e.comercio && P().e.comercio.respuestas[jid] === 'pendiente', 'espera a la persona');
      const mano = jugadorPorId(P().e, jid).recursos;
      const puede = RECURSOS.every((x) => mano[x] >= (c.pide[x] || 0));
      sala.mensaje(pidPend, { t: 'jugada', s: ++s, accion: { tipo: 'responderOferta', acepta: puede } }, t);
      for (let k = 0; k < 10 && P().e.comercio; k++) { t = Math.max(t, sala.proximo()); sala.tick(t); }
      assert.equal(P().e.comercio, null, 'el bot decidió en cuanto contestaron todos');
      const ult = P().e.bitacora.filter((b) => b.tipo === 'trato' || b.tipo === 'ofertaCancelada').at(-1);
      if (puede && ult.tipo === 'trato' && ult.datos.con === jid) aceptadas++;
      continue;
    }
    let jugo = false;
    for (const [pid, jid] of Object.entries(humanos)) {
      if (!quienesActuan(e).includes(jid)) continue;
      if (c?.respuestas[jid] === 'pendiente' && !bots.includes(c.de)) { sala.mensaje(pid, { t: 'jugada', s: ++s, accion: { tipo: 'responderOferta', acepta: false } }, t); jugo = true; break; }
      if (c && c.respuestas[jid] == null && c.de !== jid) continue;
      sala.mensaje(pid, { t: 'jugada', s: ++s, accion: elegirJugada(vistas[pid].v, jid, 'medio') }, t);
      jugo = true; break;
    }
    if (!jugo) { t = Math.max(t, sala.proximo()); sala.tick(t); }
  }
  console.log(`# ofertas de bots a personas: ${probadas}, aceptadas y cerradas: ${aceptadas}`);
  assert.ok(probadas > 0, 'algún bot le ofreció a una persona');
  assert.equal(aceptadas, 1, 'el bot cerró el trato que la persona aceptó');
});

test('bots: si ofrecen o contraofrecen dos veces en un turno, la segunda mejora la primera', () => {
  let segundas = 0, contras2 = 0;
  for (const [n, difs] of [[0, ['medio', 'dificil', 'medio']], [1, ['dificil', 'medio', 'dificil', 'medio']], [2, ['medio', 'medio', 'medio', 'dificil', 'dificil']]]) {
    const jugadores = difs.map((d, i) => ({ id: `j${i + 1}`, nombre: d, tipo: 'bot', dificultad: d }));
    let e = crearPartida({ jugadores, semilla: 8200 + n });
    // hace que el primero en turno repita su oferta a medias para provocar contraofertas seguidas
    for (let paso = 0; paso < 30000 && e.fase !== 'fin'; paso++) {
      const q = quienesActuan(e);
      const id = q.length > 1 ? q[1] : q[0];
      const j = jugadorPorId(e, id);
      const acc = elegirJugada(vistaPara(e, id), id, j.dificultad, AJUSTES_PRUEBA);
      const delTurno = (tipo, f) => e.bitacora.filter((b) => b.turno === e.turno && b.tipo === tipo && f(b)).map((b) => b.datos);
      const mejora = (a, o) => RECURSOS.every((r) => (o.da[r] || 0) >= (a.da[r] || 0) && (o.pide[r] || 0) <= (a.pide[r] || 0))
        && RECURSOS.some((r) => (o.da[r] || 0) !== (a.da[r] || 0) || (o.pide[r] || 0) !== (a.pide[r] || 0));
      if (acc.tipo === 'proponerOferta') {
        const antes = delTurno('oferta', (b) => b.jugador === id);
        assert.ok(antes.length < OFERTAS_BOT.porTurno);
        if (antes.length) {
          segundas++;
          assert.ok(mejora(antes.at(-1), acc), 'la segunda oferta da más o pide menos');
          assert.ok(!e.bitacora.some((b) => b.turno === e.turno && b.tipo === 'trato'), 'solo si nadie tomó la primera');
        }
      }
      if (acc.tipo === 'responderOferta' && acc.contra) {
        const antes = delTurno('contraoferta', (b) => b.jugador === id && b.datos.para === e.comercio.de);
        if (antes.length) { contras2++; assert.ok(mejora(antes.at(-1), acc.contra), 'la segunda contraoferta mejora la primera'); }
      }
      e = aplicar(e, id, acc).estado;
    }
  }
  console.log(`# segundas ofertas: ${segundas}, segundas contraofertas: ${contras2}`);
  assert.ok(segundas > 0 && contras2 > 0, 'hubo segundas ofertas y segundas contraofertas');
});

test('"No tengo": se puede contestar aunque tengas las cartas, y quien ofreció lo puede decir a quien aceptó', () => {
  const jugadores = ['j1', 'j2', 'j3'].map((id) => ({ id, nombre: id, tipo: 'humano', dificultad: 'medio' }));
  let e = crearPartida({ jugadores, semilla: 5 });
  for (let paso = 0; paso < 20000; paso++) {
    const yo = jugadorEnTurno(e);
    const mia = jugadorPorId(e, yo).recursos;
    const otros = e.jugadores.filter((j) => j.id !== yo);
    if (e.fase === 'principal' && !e.comercio) {
      const a = RECURSOS.find((r) => mia[r] > 0);
      const b = a && RECURSOS.find((r) => r !== a && otros.every((j) => j.recursos[r] > 0));
      if (b) {
        const una = (r) => Object.fromEntries(RECURSOS.map((x) => [x, x === r ? 1 : 0]));
        e = aplicar(e, yo, { tipo: 'proponerOferta', para: 'todos', da: una(a), pide: una(b) }).estado;
        const [p, q] = otros.map((j) => j.id);
        // p tiene la carta y aun así dice "No tengo"
        e = aplicar(e, p, { tipo: 'responderOferta', acepta: false, noTengo: true }).estado;
        assert.equal(e.comercio.respuestas[p], 'rechaza');
        assert.deepEqual(e.bitacora.at(-1).datos, { acepta: false, noTengo: true });
        // q acepta y quien ofreció le dice "No tengo": la oferta sigue abierta y q ya no puede cerrarse
        e = aplicar(e, q, { tipo: 'responderOferta', acepta: true }).estado;
        assert.throws(() => aplicar(e, p, { tipo: 'declinarTrato', con: q }), /No es tu turno|oferta/);
        e = aplicar(e, yo, { tipo: 'declinarTrato', con: q }).estado;
        assert.equal(e.comercio.respuestas[q], 'rechaza');
        assert.equal(e.bitacora.at(-1).tipo, 'tratoDeclinado');
        assert.throws(() => aplicar(e, yo, { tipo: 'cerrarOferta', con: q }), /no aceptó/);
        return;
      }
    }
    const q = quienesActuan(e);
    const id = q.length > 1 ? q[1] : q[0];
    e = aplicar(e, id, elegirJugada(vistaPara(e, id), id, 'medio')).estado;
  }
  assert.fail('no se llegó a una oferta');
});

// Sala en línea (servidor/sala.js) sin red: anfitrión, invitados, aceptar reglas, sacar, iniciar,
// partida completa con humanos y bots, desconexión con bot suplente y reconexión con la llave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sala } from '../servidor/sala.js';
import { unirVista } from '../web/red.js';
import { crearAzar } from '../motor/azar.js';
import { quienesActuan, accionesLegales } from '../motor/reglas.js';
import { elegirJugada } from '../ia/bots.js';
import { TIEMPOS_SALA } from '../motor/sala.js';

const LLAVE = (c) => c.repeat(20);

/** Una sala con buzones por persona y una vista armada como lo hace la pantalla. */
function armar(semilla = 7) {
  const az = crearAzar(semilla);
  const buzon = {};
  const vistas = {};
  const sala = new Sala(null, {
    azar: az.siguiente,
    enviar: (pid, m) => {
      (buzon[pid] ||= []).push(m);
      if (m.t === 'partida') {
        const v = unirVista(vistas[pid]?.v, m);
        assert.ok(v, `vista incompleta para ${pid}`);
        vistas[pid] = { v, yo: m.yo, auto: m.auto };
      }
    },
  });
  const ultimo = (pid, t) => (buzon[pid] || []).filter((m) => m.t === t).at(-1);
  return { sala, buzon, vistas, ultimo };
}

function crearConInvitados(t0 = 1000, semilla = 7) {
  const x = armar(semilla);
  const r = x.sala.hola({ codigo: 'K7MQ2', llave: LLAVE('a'), nombre: 'Rizo', color: 'azul', crear: { reglas: { jugadores: 4, velocidad: 'rapida' }, asientos: [{ tipo: 'abierto' }, { tipo: 'bot', dificultad: 'medio' }, { tipo: 'abierto' }] } }, t0);
  assert.equal(r.pid, 'p1');
  const a = x.sala.hola({ llave: LLAVE('b'), nombre: 'Ana', color: 'azul' }, t0 + 10);
  return { ...x, host: r.pid, ana: a.pid };
}

test('sala: invitados, colores, aceptar reglas y 90 s', () => {
  const { sala, ultimo, host, ana } = crearConInvitados();
  const s = ultimo(ana, 'sala').sala;
  const yo = s.asientos.find((x) => x.pid === ana);
  assert.ok(yo, 'Ana quedó sentada');
  assert.notEqual(yo.color, 'azul', 'el azul ya era del anfitrión');
  assert.equal(yo.acepto, false);
  assert.equal(yo.vence, 1010 + TIEMPOS_SALA.aceptar);
  // el anfitrión no puede iniciar si falta que acepten
  sala.mensaje(host, { t: 'iniciar' }, 2000);
  assert.match(ultimo(host, 'error').texto, /Ana/);
  // la sala no existe con otro código para quien no crea
  const vacia = armar().sala;
  assert.equal(vacia.hola({ llave: LLAVE('z') }, 1).motivo, 'noExiste');
  // Beto entra y no acepta: a los 90 s queda de espectador
  const beto = sala.hola({ llave: LLAVE('c'), nombre: 'Beto<b>' }, 3000).pid;
  assert.equal(sala.datos.personas[beto].nombre, 'Betob', 'sin etiquetas en el nombre');
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 4000);
  sala.tick(3000 + TIEMPOS_SALA.aceptar + 1);
  const s2 = ultimo(beto, 'sala').sala;
  assert.ok(s2.espectadores.some((p) => p.pid === beto), 'Beto quedó de espectador');
  assert.ok(s2.asientos.some((x) => x.tipo === 'abierto'));
  assert.ok(s2.asientos.find((x) => x.pid === ana).acepto, 'Ana sí aceptó');
  // el anfitrión cambia algo: se borra la aceptación y los 90 s empiezan de nuevo
  sala.mensaje(host, { t: 'reglas', reglas: { puntos: 12 } }, 100000);
  const s3 = ultimo(ana, 'sala').sala;
  assert.deepEqual(s3.cambios, ['puntos']);
  assert.equal(s3.asientos.find((x) => x.pid === ana).acepto, false);
  assert.equal(s3.asientos.find((x) => x.pid === ana).vence, 100000 + TIEMPOS_SALA.aceptar);
  // un invitado no puede cambiar reglas
  sala.mensaje(ana, { t: 'reglas', reglas: { puntos: 8 } }, 100001);
  assert.equal(sala.datos.reglas.puntos, 12);
  // Beto se vuelve a sentar; el anfitrión lo saca y ya no puede volver con su llave
  sala.mensaje(beto, { t: 'sentarse' }, 100002);
  assert.ok(sala.asientoDe(beto) > 0);
  sala.mensaje(host, { t: 'sacar', pid: beto }, 100003);
  assert.equal(ultimo(beto, 'fuera').motivo, 'sacado');
  assert.equal(sala.hola({ llave: LLAVE('c') }, 100004).motivo, 'vetado');
  // cerrar la sala: nadie nuevo entra
  sala.mensaje(host, { t: 'cerrar', si: true }, 100005);
  assert.equal(sala.hola({ llave: LLAVE('d') }, 100006).motivo, 'cerrada');
});

test('sala: si el anfitrión se va antes de empezar, el rol pasa al que lleva más tiempo', () => {
  const { sala, ultimo, host, ana } = crearConInvitados();
  sala.hola({ llave: LLAVE('c'), nombre: 'Beto' }, 2000);
  sala.mensaje(host, { t: 'salir' }, 3000);
  assert.equal(sala.datos.anfitrion, ana);
  assert.equal(sala.datos.asientos[0].pid, ana, 'el nuevo anfitrión ocupa el primer asiento');
  assert.equal(ultimo(ana, 'sala').sala.anfitrion, ana);
  // desconexión antes de empezar: el asiento se guarda 60 s
  sala.desconectar(ana, 4000);
  sala.tick(4000 + TIEMPOS_SALA.gracia - 1);
  assert.ok(sala.datos.personas[ana]);
  sala.tick(4000 + TIEMPOS_SALA.gracia + 1);
  assert.ok(!sala.datos.personas[ana], 'se fue');
  assert.notEqual(sala.datos.anfitrion, ana);
});

test('sala: partida completa en línea con 2 humanos, bots, suplente por reloj y reconexión', () => {
  const { sala, vistas, ultimo, buzon, host, ana } = crearConInvitados();
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  const P = sala.datos.partida;
  assert.ok(P, 'empezó');
  assert.equal(P.e.jugadores.length, 4);
  assert.equal(P.e.jugadores.filter((j) => j.tipo === 'bot').length, 2, 'el asiento abierto se llenó con un bot');
  // cada quien ve solo lo suyo
  const vh = vistas[host].v;
  assert.equal(vistas[host].yo, 'j1');
  assert.ok(vh.jugadores.filter((j) => j.id !== 'j1').every((j) => typeof j.recursos.total === 'number'));
  assert.ok(!('semilla' in vh));
  assert.ok(!Array.isArray(vh.mazo));
  // con la partida empezada nadie nuevo entra, ni a mirar
  const n = Object.keys(sala.datos.personas).length;
  assert.equal(sala.hola({ llave: LLAVE('x'), nombre: 'Mirón' }, 2150).motivo, 'enJuego');
  assert.equal(Object.keys(sala.datos.personas).length, n);

  let t = 2200, s = 0, pasos = 0, desconecto = false, volvio = false, sinVolver = 0;
  const humanos = { [host]: 'j1', [ana]: P.jugadorDe[ana] };
  while (sala.datos.partida.e.fase !== 'fin' && pasos < 6000) {
    pasos++;
    const e = sala.datos.partida.e;
    // a media partida Ana se desconecta; el reloj vence y juega el bot Medio por ella; luego vuelve
    if (!desconecto && e.turno === 8) { sala.desconectar(ana, t); desconecto = true; }
    if (desconecto && !volvio && sala.datos.partida.auto[humanos[ana]] === 'reloj') {
      if (++sinVolver > 30) {
        const n0 = buzon[ana].length;
        sala.hola({ llave: LLAVE('b') }, t);
        volvio = true;
        assert.ok(!sala.datos.partida.auto[humanos[ana]], 'al volver retoma el control');
        assert.ok(buzon[ana].slice(n0).some((m) => m.t === 'partida' && m.completa), 'al volver recibe la partida completa');
      }
    }
    let jugo = false;
    for (const [pid, jid] of Object.entries(humanos)) {
      if (pid === ana && desconecto && !volvio) continue;
      if (!quienesActuan(sala.datos.partida.e).includes(jid) || sala.datos.partida.auto[jid]) continue;
      // decide con su propia vista, como la pantalla
      const accion = elegirJugada(vistas[pid].v, jid, 'medio');
      sala.mensaje(pid, { t: 'jugada', s: ++s, accion }, t);
      jugo = true;
      break;
    }
    if (jugo) continue;
    const prox = sala.proximo();
    assert.ok(prox != null);
    t = Math.max(t, prox);
    sala.tick(t);
  }
  assert.equal(sala.datos.partida.e.fase, 'fin', `terminó (${pasos} pasos)`);
  assert.ok(desconecto && volvio);
  // al final se ve todo
  const fin = ultimo(host, 'partida');
  assert.ok(fin.vista.jugadores.every((j) => Array.isArray(j.desarrollo)));
  // las jugadas repetidas se ignoran
  const antes = buzon[host].length;
  sala.mensaje(host, { t: 'jugada', s: 1, accion: { tipo: 'terminarTurno' } }, t);
  assert.equal(buzon[host].length, antes);
  // media hora después de terminar, la sala se borra
  sala.tick(t + TIEMPOS_SALA.trasFin + 1);
  assert.ok(sala.borrar);
});

test('sala: oferta entre humanos y cambio de dificultad de un bot', () => {
  const { sala, vistas, ultimo, host, ana } = crearConInvitados();
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  const P = () => sala.datos.partida;
  const humanos = { [host]: 'j1', [ana]: P().jugadorDe[ana] };
  let t = 2200, s = 0;
  // jugar hasta que sea el turno principal de un humano con cartas
  const avanzarHasta = (cond) => {
    for (let i = 0; i < 4000 && !cond(); i++) {
      let jugo = false;
      for (const [pid, jid] of Object.entries(humanos)) {
        if (!quienesActuan(P().e).includes(jid)) continue;
        sala.mensaje(pid, { t: 'jugada', s: ++s, accion: elegirJugada(vistas[pid].v, jid, 'medio') }, t);
        jugo = true; break;
      }
      if (!jugo) { t = Math.max(t, sala.proximo()); sala.tick(t); }
    }
    assert.ok(cond());
  };
  const ofertaPosible = () => {
    const e = P().e;
    if (e.fase !== 'principal' || e.comercio) return false;
    const jid = e.orden[e.actual];
    const pid = Object.keys(humanos).find((p) => humanos[p] === jid);
    return pid && Object.values(e.jugadores.find((j) => j.id === jid).recursos).some((n) => n > 0);
  };
  avanzarHasta(ofertaPosible);
  const e = P().e;
  const de = e.orden[e.actual];
  const pidDe = Object.keys(humanos).find((p) => humanos[p] === de);
  const otro = Object.keys(humanos).find((p) => p !== pidDe);
  const r = Object.entries(e.jugadores.find((j) => j.id === de).recursos).find(([, n]) => n > 0)[0];
  const pedido = r === 'lana' ? 'heno' : 'lana';
  sala.mensaje(pidDe, { t: 'jugada', s: ++s, accion: { tipo: 'proponerOferta', para: 'todos', da: { [r]: 1 }, pide: { [pedido]: 1 } } }, t);
  assert.ok(P().e.comercio, 'oferta abierta');
  assert.equal(ultimo(otro, 'partida').relojes.oferta, t + TIEMPOS_SALA.oferta);
  // el otro humano contraofrece si tiene con qué (la oferta sube a 60 s y quien ofreció la cierra); si no, rechaza
  const manoOtro = P().e.jugadores.find((j) => j.id === humanos[otro]).recursos;
  const suya = Object.keys(manoOtro).find((x) => x !== r && x !== pedido && manoOtro[x] > 0);
  if (suya) {
    sala.mensaje(otro, { t: 'jugada', s: ++s, accion: { tipo: 'responderOferta', contra: { da: { [suya]: 1 }, pide: { [r]: 1 } } } }, t + 100);
    assert.equal(P().e.comercio.respuestas[humanos[otro]], 'contra');
    assert.equal(ultimo(pidDe, 'partida').relojes.oferta, t + TIEMPOS_SALA.oferta + TIEMPOS_SALA.contraoferta); // 45 + 15
    sala.tick(t + 900);
    sala.mensaje(pidDe, { t: 'jugada', s: ++s, accion: { tipo: 'cerrarOferta', con: humanos[otro] } }, t + 1000);
    assert.equal(P().e.comercio, null);
    const trato = P().e.bitacora.findLast((b) => b.tipo === 'trato');
    assert.equal(trato.datos.contra, true);
    assert.equal(trato.datos.recibe[suya], 1);
  } else {
    // los bots contestan solos en 1 a 3 s (velocidad rápida: 0.3 a 0.8 s)
    sala.mensaje(otro, { t: 'jugada', s: ++s, accion: { tipo: 'responderOferta', acepta: false } }, t + 100);
    sala.tick(t + 900);
    assert.ok(Object.values(P().e.comercio.respuestas).every((x) => x !== 'pendiente'), 'todos contestaron');
    // nadie cierra: a los 45 s la oferta se cancela sola
    sala.tick(t + TIEMPOS_SALA.oferta + 1);
    assert.equal(P().e.comercio, null);
    assert.ok(P().e.bitacora.some((b) => b.tipo === 'ofertaCancelada'));
  }
  // dificultad: no durante el turno del anfitrión; luego sí, y entra en la siguiente ronda
  const bot = Object.keys(P().niveles)[0];
  t += TIEMPOS_SALA.oferta + 10;
  avanzarHasta(() => P().e.orden[P().e.actual] !== 'j1');
  sala.mensaje(host, { t: 'nivelBot', id: bot, dificultad: 'principiante' }, t);
  assert.equal(P().cambiosNivel[bot], 'principiante');
  assert.match(ultimo(ana, 'aviso').texto, /siguiente ronda/);
  sala.mensaje(host, { t: 'nivelBot', id: bot, dificultad: 'dificil' }, t);
  assert.match(ultimo(host, 'error').texto, /ya cambió/);
  const turno = P().e.turno;
  avanzarHasta(() => P().e.turno > turno + P().e.orden.length);
  assert.equal(P().niveles[bot], 'principiante');
});

/** Juega partidas (otra semilla si hace falta) hasta un robo entre los dos humanos. */
function hastaRoboEntreHumanos() {
  for (let semilla = 7; semilla < 30; semilla++) {
    const x = crearConInvitados(1000, semilla);
    const { sala, vistas, host, ana } = x;
    sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
    sala.mensaje(host, { t: 'iniciar' }, 2100);
    const P = () => sala.datos.partida;
    const humanos = { [host]: 'j1', [ana]: P().jugadorDe[ana] };
    let t = 2200, s = 0;
    const roboEntreHumanos = () => P().e.fase === 'robarCarta' && P().e.robo.etapa === 'acomodar' && Object.values(humanos).includes(P().e.robo.ladron);
    for (let i = 0; i < 20000 && !roboEntreHumanos() && P().e.fase !== 'fin'; i++) {
      let jugo = false;
      for (const [pid, jid] of Object.entries(humanos)) {
        if (!quienesActuan(P().e).includes(jid)) continue;
        sala.mensaje(pid, { t: 'jugada', s: ++s, accion: elegirJugada(vistas[pid].v, jid, 'medio') }, t);
        jugo = true; break;
      }
      if (!jugo) { t = Math.max(t, sala.proximo()); sala.tick(t); }
    }
    if (roboEntreHumanos()) return { ...x, P, humanos, t, s };
  }
  return null;
}

test('sala: robo boca abajo entre humanos con sus relojes de 10 s y 15 s', () => {
  const r0 = hastaRoboEntreHumanos();
  assert.ok(r0, 'hubo un robo entre los dos humanos');
  const { sala, vistas, ultimo, P, humanos } = r0;
  let { t, s } = r0;
  const pidDe = (jid) => Object.keys(humanos).find((p) => humanos[p] === jid);
  const { ladron, victima } = P().e.robo;
  const pl = pidDe(ladron), pv = pidDe(victima);
  // reloj de 10 s para acomodar; quien roba no ve el orden
  assert.equal(ultimo(pv, 'partida').relojes.robo, t + TIEMPOS_SALA.roboAcomodar);
  assert.ok(Array.isArray(vistas[pv].v.robo.orden));
  assert.equal(typeof vistas[pl].v.robo.orden.quedan, 'number');
  sala.tick(t + TIEMPOS_SALA.roboAcomodar - 1);
  assert.equal(P().e.robo.etapa, 'acomodar');
  t += TIEMPOS_SALA.roboAcomodar;
  sala.tick(t);
  assert.equal(P().e.robo.etapa, 'elegir', 'a los 10 s se quedan como están');
  assert.equal(ultimo(pl, 'partida').relojes.robo, t + TIEMPOS_SALA.roboElegir);
  // levanta una; la víctima la ve; a los 15 s se la lleva
  const n = P().e.robo.orden.length, p = n - 1, r = P().e.robo.orden[p];
  sala.mensaje(pl, { t: 'jugada', s: ++s, accion: { tipo: 'apuntarCarta', posicion: p } }, t + 500);
  assert.equal(vistas[pv].v.robo.apunta, p);
  t += TIEMPOS_SALA.roboElegir;
  sala.tick(t);
  assert.equal(P().e.robo, null);
  const ev = P().e.bitacora.findLast((b) => b.tipo === 'robo');
  assert.deepEqual([ev.jugador, ev.datos.victima, ev.datos.recurso, ev.datos.posicion], [ladron, victima, r, p]);
});

test('sala: armado a mano — reglas, bot y humano con 20 s / 10 s por ficha', async () => {
  const { limpiarReglas, configDeReglas } = await import('../motor/sala.js');
  // reglas: 'sistema' o un asiento que exista; al quitar asientos vuelve a 'sistema'
  assert.equal(limpiarReglas({}).colocaRecursos, 'sistema');
  assert.equal(limpiarReglas({ jugadores: 4, colocaRecursos: 3 }).colocaRecursos, 3);
  assert.equal(limpiarReglas({ jugadores: 3, colocaRecursos: 3 }).colocaRecursos, 'sistema');
  assert.equal(limpiarReglas({ colocaNumeros: 'x' }).colocaNumeros, 'sistema');
  const cfg = configDeReglas(limpiarReglas({ colocaRecursos: 0, recursosVisibles: true, colocaNumeros: 2 }));
  assert.equal(cfg.colocaRecursos, 'j1');
  assert.equal(cfg.recursosVisibles, true);
  assert.equal(cfg.colocaNumeros, 'j3');
  assert.equal(cfg.numerosVisibles, false);
  assert.equal(cfg.colocaPuertos, 'sistema', 'puertos: al azar por defecto');
  assert.equal(configDeReglas(limpiarReglas({ colocaPuertos: 1, puertosVisibles: true })).colocaPuertos, 'j2');

  // Ana (asiento 1) pone los recursos a la vista; el bot del asiento 2 los números
  const { sala, vistas, ultimo, host, ana } = crearConInvitados();
  sala.mensaje(host, { t: 'reglas', reglas: { colocaRecursos: 1, recursosVisibles: true, colocaNumeros: 2 } }, 1500);
  assert.deepEqual(ultimo(ana, 'sala').sala.cambios.sort(), ['colocaNumeros', 'colocaRecursos', 'recursosVisibles']);
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  const P = sala.datos.partida;
  const jAna = P.jugadorDe[ana];
  assert.equal(jAna, 'j2');
  assert.equal(P.e.fase, 'armado');
  assert.equal(P.e.armado.coloca, 'j2');
  // 20 s para empezar la espiral; la pantalla recibe el reloj
  assert.equal(P.armado.vence, 2100 + TIEMPOS_SALA.armadoInicio);
  assert.equal(ultimo(ana, 'partida').relojes.armado, 2100 + TIEMPOS_SALA.armadoInicio);
  assert.ok(Array.isArray(vistas[host].v.armado.bolsa), 'a la vista todos ven la bolsa');
  // Ana empieza la espiral y pone 3 fichas eligiendo; cada una reinicia los 10 s
  let s = 0;
  const jugada = (accion, t) => sala.mensaje(ana, { t: 'jugada', s: ++s, accion }, t);
  const borde = elegirJugada(vistas[ana].v, jAna, 'medio');
  assert.equal(borde.tipo, 'iniciarEspiral');
  jugada({ tipo: 'iniciarEspiral', hex: borde.hex, sentido: 'antihorario' }, 3000);
  assert.equal(P.armado.vence, 3000 + TIEMPOS_SALA.armadoFicha);
  for (let i = 0; i < 3; i++) {
    const v = vistas[ana].v;
    assert.ok(Array.isArray(v.armado.bolsa));
    const l = accionesLegales(v, jAna);
    assert.ok(l.length && l.every((x) => x.tipo === 'colocarFicha' && v.armado.bolsa.includes(x.ficha)), 'elige entre las fichas de la bolsa');
    jugada(l.at(-1), 3500 + i);
  }
  assert.equal(Object.keys(sala.datos.partida.e.terrenos).length, 3);
  // Ana se queda quieta: a los 10 s el sistema pone una al azar, y así hasta acabar los recursos
  let t = 3502;
  for (let k = 0; k < 40 && sala.datos.partida.e.armado?.etapa === 'terrenos'; k++) { t = sala.datos.partida.armado.vence; sala.tick(t); }
  const e = sala.datos.partida.e;
  assert.equal(Object.keys(e.terrenos).length, e.tablero.ordenHexes.length, 'todos los recursos puestos');
  assert.ok(e.bitacora.some((b) => b.tipo === 'fichaColocada' && b.datos.auto), 'el sistema puso las que faltaron');
  // los números los pone el bot (sin reloj de armado), al azar, y luego empieza la colocación
  assert.equal(e.armado.coloca, 'j3');
  assert.equal(sala.datos.partida.armado, null);
  for (let k = 0; k < 200 && sala.datos.partida.e.fase === 'armado'; k++) sala.tick(sala.datos.partida.botEn.cuando);
  const f = sala.datos.partida.e;
  assert.equal(f.fase, 'colocacion');
  for (const id of f.tablero.ordenHexes) assert.equal(f.numeros[id] == null, f.terrenos[id] === 'desierto');
});

test('sala: armado a mano — si quien coloca se desconecta, el sistema no lo espera', () => {
  const { sala, host, ana } = crearConInvitados();
  sala.mensaje(host, { t: 'reglas', reglas: { colocaRecursos: 1, colocaNumeros: 1, colocaPuertos: 1 } }, 1500);
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  sala.desconectar(ana, 2200);
  const P = sala.datos.partida;
  assert.ok(P.armado.vence < 2200 + 2000, 'sin esperar los 20 s');
  let t = 2200;
  for (let k = 0; k < 200 && sala.datos.partida.e.fase === 'armado'; k++) { t = Math.max(t, sala.proximo()); sala.tick(t); }
  const e = sala.datos.partida.e;
  assert.equal(e.fase, 'colocacion');
  assert.ok(e.bitacora.some((b) => b.tipo === 'espiral' && b.datos.etapa === 'puertos'), 'también los puertos los puso el sistema por ella');
  assert.ok(Object.keys(e.tablero.puertos).every((id) => e.puertos[id]), 'todos los muelles con puerto');
});

test('chat: solo texto limpio, 200 caracteres, 1 por segundo, frases con código e historial al volver', () => {
  const { sala, buzon, ultimo, host, ana } = crearConInvitados();
  sala.mensaje(ana, { t: 'chat', texto: '  hola\n\u0007 <b>todos</b>  ' }, 5000);
  const m = ultimo(host, 'chat').m;
  assert.equal(m.texto, 'hola <b>todos</b>', 'el texto llega tal cual (la página lo pinta como texto, no como HTML)');
  assert.equal(m.nombre, 'Ana');
  assert.equal(ultimo(ana, 'chat').m.n, m.n, 'también le llega a quien lo mandó');
  // 1 mensaje por segundo
  sala.mensaje(ana, { t: 'chat', texto: 'otra vez' }, 5500);
  assert.equal(ultimo(host, 'chat').m.n, m.n, 'el segundo mensaje en menos de 1 s no sale');
  assert.ok(ultimo(ana, 'chatEspera'), 'a quien escribe muy rápido se le avisa');
  sala.mensaje(ana, { t: 'chat', texto: 'x'.repeat(500) }, 6600);
  assert.equal(ultimo(host, 'chat').m.texto.length, 200);
  sala.mensaje(ana, { t: 'chat', texto: '   ' }, 8000);
  sala.mensaje(ana, { t: 'chat', texto: 42 }, 9000);
  assert.equal(sala.datos.chat.length, 2, 'vacíos y no-texto no cuentan');
  // frases: solo códigos conocidos; "¿Alguien tiene?" lleva un recurso válido
  sala.mensaje(host, { t: 'frase', codigo: 'tienes', recurso: 'lana' }, 10000);
  assert.deepEqual([ultimo(ana, 'chat').m.frase, ultimo(ana, 'chat').m.recurso], ['tienes', 'lana']);
  sala.mensaje(host, { t: 'frase', codigo: 'malo' }, 12000);
  sala.mensaje(host, { t: 'frase', codigo: 'tienes', recurso: 'oro' }, 14000);
  assert.equal(sala.datos.chat.length, 3);
  // se guardan los últimos 100
  for (let i = 0; i < 120; i++) sala.mensaje(host, { t: 'chat', texto: `m${i}` }, 20000 + i * 1000);
  assert.equal(sala.datos.chat.length, 100);
  assert.equal(sala.datos.chat.at(-1).texto, 'm119');
  // quien vuelve con su llave recibe el historial
  sala.desconectar(ana, 200000);
  buzon[ana] = [];
  sala.hola({ llave: LLAVE('b') }, 201000);
  const h = buzon[ana].find((x) => x.t === 'chat' && x.historial);
  assert.equal(h.historial.length, 100);
});

test('sala: revancha al terminar — directa con las mismas reglas, o de vuelta a la espera para cambiarlas', () => {
  const { sala, ultimo, buzon, host, ana } = crearConInvitados();
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  const terminar = (t) => { const e = sala.datos.partida.e; e.fase = 'fin'; e.ganador = 'j3'; sala.trasCambio(t); };
  // antes de terminar no hay revancha, y solo la pide el anfitrión
  sala.mensaje(host, { t: 'revancha', directo: true }, 2200);
  assert.match(ultimo(host, 'error').texto, /no termina/);
  terminar(2300);
  sala.mensaje(ana, { t: 'revancha', directo: true }, 2400);
  assert.match(ultimo(ana, 'error').texto, /anfitrión/);
  const reglas = { ...sala.datos.reglas };
  const n1 = ultimo(host, 'partida').n;
  // directa: otra partida en la misma sala, mismos asientos y reglas
  sala.mensaje(host, { t: 'revancha', directo: true }, 2500);
  const P = sala.datos.partida;
  assert.ok(P && P.e.fase !== 'fin', 'empezó otra');
  assert.deepEqual(sala.datos.reglas, reglas);
  assert.equal(P.e.jugadores.filter((j) => j.tipo === 'humano').length, 2);
  assert.equal(P.jugadorDe[host], 'j1');
  const m = ultimo(ana, 'partida');
  assert.ok(m.completa && m.n === n1 + 1, 'la pantalla sabe que es otra partida');
  // cambiar reglas: vuelve a la espera; los dos ya aceptaron, el anfitrión cambia algo y Ana tiene 90 s otra vez
  terminar(3000);
  sala.mensaje(host, { t: 'revancha', directo: false }, 3100);
  assert.equal(sala.datos.partida, null);
  const s = ultimo(ana, 'sala').sala;
  assert.equal(s.enJuego, false);
  assert.ok(s.asientos.find((a) => a.pid === ana).acepto, 'ya aceptó estas reglas');
  sala.mensaje(host, { t: 'reglas', reglas: { puntos: 12 } }, 3200);
  const s2 = ultimo(ana, 'sala').sala;
  assert.ok(!s2.asientos.find((a) => a.pid === ana).acepto);
  assert.deepEqual(s2.cambios, ['puntos']);
  sala.mensaje(host, { t: 'iniciar' }, 3300);
  assert.equal(sala.datos.partida, null, 'sin aceptar no empieza');
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 3400);
  sala.mensaje(host, { t: 'iniciar' }, 3500);
  assert.equal(sala.datos.partida.e.config.puntosParaGanar, 12);
  // quien se fue durante la partida deja su asiento a un bot en la revancha
  terminar(4000);
  sala.mensaje(ana, { t: 'salir' }, 4100);
  sala.mensaje(host, { t: 'revancha', directo: true }, 4200);
  assert.equal(sala.datos.partida.e.jugadores.filter((j) => j.tipo === 'humano').length, 1);
  assert.ok(buzon[host].some((x) => x.t === 'aviso' && /Revancha/.test(x.texto)));
});

test('sala: resumen para el listado del creador (sin código, nombres, llaves ni chat)', () => {
  const { sala, host, ana } = crearConInvitados();
  sala.mensaje(ana, { t: 'chat', texto: 'secreto de Ana' }, 1500);
  let r = sala.resumen();
  assert.equal(r.estado, 'espera');
  assert.equal(r.personas, 2);
  assert.equal(r.conectadas, 2);
  assert.equal(r.asientos, 4);
  assert.equal(r.bots, 1);
  assert.equal(r.meta, 10);
  const texto = JSON.stringify(r);
  for (const x of ['K7MQ2', 'Rizo', 'Ana', 'secreto', LLAVE('a')]) assert.ok(!texto.includes(x), `el resumen no lleva ${x}`);
  sala.mensaje(ana, { t: 'aceptar', version: sala.datos.version }, 2000);
  sala.mensaje(host, { t: 'iniciar' }, 2100);
  r = sala.resumen();
  assert.equal(r.estado, 'jugando');
  assert.equal(r.bots, 2, 'el asiento abierto se llenó con un bot');
  assert.equal(r.puntosMax, 0);
  assert.equal(typeof r.turno, 'number');
  assert.equal(armar().sala.resumen(), null, 'sala que no existe');
});

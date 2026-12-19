// Una sala en línea: espera (quién entró, aceptar reglas, asientos) y partida (el servidor es la autoridad).
// Lógica pura: no sabe de Cloudflare ni de sockets. Recibe la hora como argumento y manda mensajes con
// enviar(pid, objeto). Todo su estado está en `datos` (JSON simple) para guardarlo después de cada cambio.
//
// pid = persona en la sala (la reconoce su llave); jid = asiento en la partida ('j1'…'j6').

import { crearPartida, aplicar, accionesLegales, quienesActuan, jugadorEnTurno, jugadorPorId, puntos } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { COLORES, RECURSOS } from '../motor/datos.js';
import { REGLAS_DEFECTO, TIEMPOS_SALA, venceTrasContra, NIVELES, limpiarReglas, configDeReglas, limpiarNombre, colorValido } from '../motor/sala.js';
import { NOMBRE_COLOR } from '../web/textos.js';
import { elegirJugada, DIFICULTADES } from '../ia/bots.js';

export const VELOCIDAD_BOTS = {
  lenta: { paso: 1300, dados: 1300, respuesta: [2000, 3500] },
  normal: { paso: 650, dados: 1100, respuesta: [1000, 3000] },
  rapida: { paso: 120, dados: 600, respuesta: [300, 800] },
};
// En el servidor el reloj no avanza mientras se calcula: Diablo piensa con un número fijo de mundos.
export const AJUSTES_SERVIDOR = { diablo: { tiempoMs: 1e9, minMundos: 16, maxMundos: 16 } };
const MAX_PERSONAS = 14;
const MAX_JUGADAS_BOT_POR_TURNO = 80;
const FRASES_RAPIDAS = ['hola', 'tienes', 'trato', 'niLoco', 'mejora', 'ultimo', 'noTengo', 'gracias', 'bien', 'suerte'];
export const CHAT = { largo: 200, guardados: 100, espera: 1000 }; // caracteres por mensaje, mensajes que se guardan, ms entre mensajes

const ERRORES = {
  noExiste: 'No hay ninguna sala con ese código. Revisa que esté bien escrito.',
  ocupado: 'Ese código ya está en uso.',
  cerrada: 'El anfitrión cerró la sala: ya no entra nadie nuevo.',
  vetado: 'El anfitrión te sacó de esta sala.',
  llena: 'La sala está llena.',
  enJuego: 'Esa partida ya empezó: solo pueden volver quienes ya estaban en la sala.',
};

export class Sala {
  /**
   * @param {object|null} datos  lo guardado (null = la sala no existe todavía)
   * @param {{ enviar: (pid: string, msg: object) => void, azar?: () => number }} op
   */
  constructor(datos, { enviar, azar = Math.random } = {}) {
    this.datos = datos;
    this.enviar = enviar || (() => {});
    this.azar = azar;
    this.ahora = 0;
  }

  get existe() { return !!this.datos; }
  get borrar() { return !!this.datos?.borrar; }

  // ------------------------------------------------------------ entrada

  /** Primer mensaje de una conexión. Devuelve { pid } o { error }. */
  hola(msg, ahora) {
    this.ahora = ahora;
    const llave = typeof msg?.llave === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(msg.llave) ? msg.llave : null;
    if (!llave) return { error: 'Llave no válida' };
    const codigo = msg.codigo;
    if (!this.datos) {
      if (!msg.crear) return { error: ERRORES.noExiste, motivo: 'noExiste' };
      return this.crear(codigo, llave, msg, ahora);
    }
    const d = this.datos;
    d.actividad = ahora;
    const ya = Object.entries(d.personas).find(([, p]) => p.llave === llave);
    if (ya) { // vuelve a su lugar
      const [pid, p] = ya;
      p.conectado = true; p.seFue = null;
      if (d.partida) {
        const jid = d.partida.jugadorDe[pid];
        if (jid && ['reloj', 'salio'].includes(d.partida.auto[jid])) {
          delete d.partida.auto[jid];
          this.avisoTodos(`${p.nombre} volvió y retoma su lugar`);
        }
      }
      this.enviarBienvenida(pid);
      this.trasCambio(ahora);
      return { pid };
    }
    if (msg.crear) return { error: ERRORES.ocupado, motivo: 'ocupado' };
    if (d.vetados.includes(llave)) return { error: ERRORES.vetado, motivo: 'vetado' };
    if (d.cerrada) return { error: ERRORES.cerrada, motivo: 'cerrada' };
    // con la partida empezada nadie nuevo entra, ni a mirar: solo vuelve quien ya estaba (con su llave)
    if (d.partida) return { error: ERRORES.enJuego, motivo: 'enJuego' };
    if (Object.keys(d.personas).length >= MAX_PERSONAS) return { error: ERRORES.llena, motivo: 'llena' };
    const pid = `p${d.siguiente++}`;
    d.personas[pid] = { llave, nombre: limpiarNombre(msg.nombre), color: colorValido(msg.color) ? msg.color : null, desde: ahora, conectado: true, seFue: null, acepto: null, vence: null, s: 0, fraseEn: 0 };
    if (!d.partida) this.sentar(pid, ahora);
    this.enviarBienvenida(pid);
    this.trasCambio(ahora);
    return { pid };
  }

  crear(codigo, llave, msg, ahora) {
    const reglas = limpiarReglas(msg.crear.reglas);
    const asientos = [{ tipo: 'humano', pid: 'p1' }];
    const pedidos = Array.isArray(msg.crear.asientos) ? msg.crear.asientos : [];
    for (let i = 1; i < reglas.jugadores; i++) asientos.push(asientoLimpio(pedidos[i - 1]));
    this.datos = {
      codigo, creada: ahora, actividad: ahora, anfitrion: 'p1', cerrada: false, borrar: false,
      reglas, version: 1, cambios: [],
      personas: { p1: { llave, nombre: limpiarNombre(msg.nombre, 'Anfitrión'), color: colorValido(msg.color) ? msg.color : 'azul', desde: ahora, conectado: true, seFue: null, acepto: 1, vence: null, s: 0, fraseEn: 0 } },
      asientos, vetados: [], siguiente: 2, partida: null,
    };
    this.enviarBienvenida('p1');
    this.trasCambio(ahora);
    return { pid: 'p1' };
  }

  /** Se cerró la última conexión de esa persona. */
  desconectar(pid, ahora) {
    this.ahora = ahora;
    const p = this.datos?.personas[pid];
    if (!p) return;
    p.conectado = false;
    p.seFue = ahora;
    this.trasCambio(ahora);
  }

  /** Un mensaje de una persona ya presentada. */
  mensaje(pid, msg, ahora) {
    this.ahora = ahora;
    const d = this.datos;
    const p = d?.personas[pid];
    if (!p || !msg || typeof msg.t !== 'string') return;
    d.actividad = ahora;
    const anf = pid === d.anfitrion;
    const t = msg.t;
    try {
      if (t === 'salir') return this.salir(pid, ahora);
      if (t === 'frase') return this.frase(pid, msg.codigo, ahora, msg.recurso);
      if (t === 'chat') return this.chat(pid, msg.texto, ahora);
      if (t === 'refrescar') { this.enviarSala(pid); if (d.partida) this.enviarPartida(pid, true); return; }
      if (!d.partida) {
        if (t === 'perfil') return this.perfil(pid, msg, ahora);
        if (t === 'aceptar') { if (msg.version === d.version && this.asientoDe(pid) >= 0) { p.acepto = d.version; p.vence = null; } return this.trasCambio(ahora); }
        if (t === 'sentarse') { this.sentar(pid, ahora); return this.trasCambio(ahora); }
        if (t === 'levantarse') { if (!anf) this.levantar(pid); return this.trasCambio(ahora); }
        if (!anf) return this.error(pid, 'Solo el anfitrión puede hacer eso');
        if (t === 'reglas') return this.cambiarReglas(msg.reglas, ahora);
        if (t === 'asiento') return this.cambiarAsiento(msg.i, msg, ahora);
        if (t === 'sacar') return this.sacar(msg.pid, ahora);
        if (t === 'cerrar') { d.cerrada = !!msg.si; return this.trasCambio(ahora); }
        if (t === 'iniciar') return this.iniciar(ahora);
        return;
      }
      if (t === 'jugada') return this.jugadaHumana(pid, msg, ahora);
      if (t === 'auto') return this.auto(pid, !!msg.si, ahora);
      if (t === 'nivelBot') return this.nivelBot(pid, msg.id, msg.dificultad, ahora);
      if (t === 'sacar' && anf) return this.sacar(msg.pid, ahora);
      if (t === 'revancha') return anf ? this.revancha(!!msg.directo, ahora) : this.error(pid, 'Solo el anfitrión decide la revancha');
    } catch (err) {
      this.error(pid, 'Algo falló en el servidor');
      console.error(err);
    }
  }

  // ------------------------------------------------------------ espera (antes de jugar)

  asientoDe(pid) { return this.datos.asientos.findIndex((a) => a.tipo === 'humano' && a.pid === pid); }

  /** Colores: cada humano el suyo; los bots, los que sobran en orden. */
  colores() {
    const d = this.datos;
    const usados = new Set();
    const out = d.asientos.map((a) => {
      if (a.tipo !== 'humano') return null;
      let c = d.personas[a.pid].color;
      if (!c || usados.has(c)) c = COLORES.find((x) => !usados.has(x) && !d.asientos.some((b) => b.tipo === 'humano' && d.personas[b.pid].color === x && b.pid !== a.pid));
      usados.add(c);
      return c;
    });
    for (let i = 0; i < out.length; i++) if (!out[i]) { out[i] = COLORES.find((x) => !usados.has(x)); usados.add(out[i]); }
    return out;
  }

  sentar(pid, ahora) {
    const d = this.datos;
    if (this.asientoDe(pid) >= 0) return;
    const i = d.asientos.findIndex((a) => a.tipo === 'abierto');
    if (i < 0) return;
    d.asientos[i] = { tipo: 'humano', pid };
    const p = d.personas[pid];
    // si su color ya lo tiene otro humano, le toca uno libre
    const otros = d.asientos.filter((a) => a.tipo === 'humano' && a.pid !== pid).map((a) => d.personas[a.pid].color);
    if (!p.color || otros.includes(p.color)) p.color = COLORES.find((c) => !otros.includes(c));
    p.acepto = null;
    p.vence = ahora + TIEMPOS_SALA.aceptar;
  }

  levantar(pid) {
    const d = this.datos;
    const i = this.asientoDe(pid);
    if (i >= 0) d.asientos[i] = { tipo: 'abierto' };
    const p = d.personas[pid];
    if (p) { p.acepto = null; p.vence = null; }
  }

  perfil(pid, msg, ahora) {
    const d = this.datos;
    const p = d.personas[pid];
    if (msg.nombre != null) p.nombre = limpiarNombre(msg.nombre, p.nombre);
    if (colorValido(msg.color)) {
      const ocupado = d.asientos.some((a) => a.tipo === 'humano' && a.pid !== pid && d.personas[a.pid].color === msg.color);
      if (ocupado) this.error(pid, 'Ese color ya lo tiene otro jugador');
      else p.color = msg.color;
    }
    this.trasCambio(ahora);
  }

  cambiarReglas(nuevas, ahora) {
    const d = this.datos;
    const r = limpiarReglas({ ...d.reglas, ...(nuevas || {}) });
    const cambios = Object.keys(r).filter((k) => r[k] !== d.reglas[k]);
    if (!cambios.length) return;
    d.reglas = r;
    // asientos: crecer con bots Medio; achicar quitando primero asientos abiertos y bots del final
    while (d.asientos.length < r.jugadores) d.asientos.push({ tipo: 'bot', dificultad: 'medio' });
    while (d.asientos.length > r.jugadores) {
      let i = d.asientos.findLastIndex((a) => a.tipo !== 'humano');
      if (i < 1) i = d.asientos.length - 1;
      const a = d.asientos[i];
      if (a.tipo === 'humano') { const p = d.personas[a.pid]; p.acepto = null; p.vence = null; this.enviar(a.pid, { t: 'aviso', texto: 'El anfitrión quitó tu asiento: quedas de espectador' }); }
      d.asientos.splice(i, 1);
    }
    this.nuevaVersion(cambios, ahora);
  }

  cambiarAsiento(i, msg, ahora) {
    const d = this.datos;
    i = Number(i);
    const a = d.asientos[i];
    if (!a || i === 0 || a.tipo === 'humano') return this.error(this.datos.anfitrion, 'Ese asiento no se puede cambiar');
    const nuevo = asientoLimpio(msg);
    if (JSON.stringify(nuevo) === JSON.stringify(a)) return;
    d.asientos[i] = nuevo;
    // abrir o cerrar un asiento no cambia las reglas; la dificultad de un bot sí está en el resumen
    if (nuevo.tipo === 'bot' || a.tipo === 'bot') this.nuevaVersion([`asiento${i}`], ahora);
    else this.trasCambio(ahora);
    if (nuevo.tipo === 'abierto') this.sentarEspectadores(ahora);
  }

  /** Si se abre un asiento y hay espectadores, se sienta el que lleva más tiempo. */
  sentarEspectadores(ahora) {
    const d = this.datos;
    const esp = Object.entries(d.personas).filter(([pid, p]) => p.conectado && this.asientoDe(pid) < 0).sort((a, b) => a[1].desde - b[1].desde);
    for (const [pid] of esp) {
      if (!d.asientos.some((a) => a.tipo === 'abierto')) break;
      this.sentar(pid, ahora);
    }
    this.trasCambio(ahora);
  }

  /** El anfitrión cambió algo: se marcan los cambios y todos vuelven a tener 90 s para aceptar. */
  nuevaVersion(cambios, ahora) {
    const d = this.datos;
    d.version++;
    d.cambios = cambios;
    for (const a of d.asientos) {
      if (a.tipo !== 'humano' || a.pid === d.anfitrion) continue;
      const p = d.personas[a.pid];
      p.acepto = null;
      p.vence = ahora + TIEMPOS_SALA.aceptar;
    }
    d.personas[d.anfitrion].acepto = d.version;
    this.trasCambio(ahora);
  }

  sacar(pid, ahora) {
    const d = this.datos;
    const p = d.personas[pid];
    if (!p || pid === d.anfitrion) return;
    if (d.partida) return this.error(d.anfitrion, 'Ya empezó la partida: no se puede sacar a nadie');
    d.vetados.push(p.llave);
    this.enviar(pid, { t: 'fuera', motivo: 'sacado', texto: 'El anfitrión te sacó de la sala' });
    this.quitarPersona(pid, ahora);
  }

  salir(pid, ahora) {
    const d = this.datos;
    if (d.partida && d.partida.jugadorDe[pid]) {
      const jid = d.partida.jugadorDe[pid];
      const p = d.personas[pid];
      p.conectado = false;
      if (d.partida.e.fase !== 'fin') {
        d.partida.auto[jid] = 'salio';
        this.avisoTodos(`${p.nombre} salió: un bot Medio juega por él`);
      }
      if (pid === d.anfitrion) this.pasarAnfitrion(ahora);
      return this.trasCambio(ahora);
    }
    this.quitarPersona(pid, ahora);
  }

  quitarPersona(pid, ahora) {
    const d = this.datos;
    const p = d.personas[pid];
    if (!p) return;
    this.levantar(pid);
    delete d.personas[pid];
    if (pid === d.anfitrion) this.pasarAnfitrion(ahora);
    if (!d.borrar) this.sentarEspectadores(ahora);
  }

  /** El rol pasa al humano que lleva más tiempo en la sala; si no queda nadie, la sala se cierra. */
  pasarAnfitrion(ahora) {
    const d = this.datos;
    const quedan = Object.entries(d.personas).filter(([pid, p]) => pid !== d.anfitrion && (p.conectado || d.partida)).sort((a, b) => a[1].desde - b[1].desde);
    if (!quedan.length) {
      if (!d.partida) d.borrar = true;
      return;
    }
    const [pid, p] = quedan[0];
    d.anfitrion = pid;
    if (!d.partida) {
      // el nuevo anfitrión se sienta (si estaba de espectador) en el primer asiento
      const i = this.asientoDe(pid);
      if (i < 0) {
        const libre = d.asientos.findIndex((a) => a.tipo !== 'humano');
        if (libre >= 0) d.asientos[libre] = { tipo: 'humano', pid };
      }
      const j = this.asientoDe(pid);
      if (j > 0) [d.asientos[0], d.asientos[j]] = [d.asientos[j], d.asientos[0]];
      p.acepto = d.version; p.vence = null;
    }
    this.avisoTodos(`Ahora ${p.nombre} es el anfitrión`);
  }

  iniciar(ahora) {
    const d = this.datos;
    const faltan = d.asientos.filter((a) => a.tipo === 'humano' && d.personas[a.pid].acepto !== d.version).map((a) => d.personas[a.pid].nombre);
    if (faltan.length) return this.error(d.anfitrion, `Falta que acepte${faltan.length > 1 ? 'n' : ''} las reglas: ${faltan.join(', ')}`);
    // los asientos abiertos se llenan con bots Medio
    d.asientos = d.asientos.map((a) => (a.tipo === 'abierto' ? { tipo: 'bot', dificultad: 'medio' } : a));
    const colores = this.colores();
    const jugadores = d.asientos.map((a, i) => {
      const id = `j${i + 1}`;
      if (a.tipo === 'humano') return { id, nombre: d.personas[a.pid].nombre, color: colores[i], tipo: 'humano' };
      return { id, nombre: `Bot ${NOMBRE_COLOR[colores[i]]}`, color: colores[i], tipo: 'bot', dificultad: a.dificultad };
    });
    const semilla = Math.floor(this.azar() * 2 ** 31);
    const e = crearPartida({ jugadores, semilla, config: configDeReglas(d.reglas) });
    const jugadorDe = {};
    d.asientos.forEach((a, i) => { if (a.tipo === 'humano') jugadorDe[a.pid] = `j${i + 1}`; });
    const niveles = Object.fromEntries(jugadores.filter((j) => j.tipo === 'bot').map((j) => [j.id, j.dificultad]));
    d.partidas = (d.partidas || 0) + 1;
    d.partida = {
      e, jugadorDe, niveles, auto: {}, plazos: {}, oferta: null, respuestasBot: {}, botEn: null,
      cambiosNivel: {}, cambiadosRonda: [], rondaTurno: 0, jugadasBot: { turno: -1, n: 0 }, enviados: {}, terminadaEn: null,
      empezo: ahora,
    };
    for (const p of Object.values(d.personas)) p.vence = null;
    this.reprogramar(ahora, []); // relojes y bots antes de mandar la primera vista (lleva los relojes)
    for (const pid of Object.keys(d.personas)) this.enviarPartida(pid, true);
    this.trasCambio(ahora, { inicio: true });
  }

  /**
   * Revancha al terminar: la sala vuelve a la espera con los mismos asientos y reglas (sin salir ni crear otra).
   * Quien sigue en la sala ya aceptó estas reglas; los bots quedan con su nivel de ahora y los asientos de quien
   * se fue quedan abiertos (al empezar, un bot Medio). directo: empieza ya; si no, el anfitrión puede cambiar
   * reglas y los demás las vuelven a aceptar (90 s).
   */
  revancha(directo, ahora) {
    const d = this.datos, P = d.partida;
    if (!P || P.e.fase !== 'fin') return this.error(d.anfitrion, 'La partida todavía no termina');
    const niveles = { ...P.niveles, ...P.cambiosNivel };
    d.asientos = d.asientos.map((a, i) => {
      const jid = `j${i + 1}`;
      if (a.tipo === 'humano') return d.personas[a.pid]?.conectado ? a : { tipo: 'abierto' };
      return { tipo: 'bot', dificultad: NIVELES.includes(niveles[jid]) ? niveles[jid] : a.dificultad || 'medio' };
    });
    // el anfitrión va en el primer asiento (si el rol pasó a otro durante la partida)
    if (this.asientoDe(d.anfitrion) < 0) {
      const libre = d.asientos.findIndex((a) => a.tipo !== 'humano');
      if (libre >= 0) d.asientos[libre] = { tipo: 'humano', pid: d.anfitrion };
    }
    const j = this.asientoDe(d.anfitrion);
    if (j > 0) [d.asientos[0], d.asientos[j]] = [d.asientos[j], d.asientos[0]];
    d.partida = null;
    d.cambios = [];
    for (const [pid, p] of Object.entries(d.personas)) {
      p.vence = null;
      if (!p.conectado) { p.seFue = p.seFue || ahora; p.acepto = null; continue; }
      p.acepto = this.asientoDe(pid) >= 0 ? d.version : null;
    }
    if (directo) {
      this.avisoTodos('¡Revancha! Misma sala y mismas reglas');
      return this.iniciar(ahora);
    }
    this.sentarEspectadores(ahora);
    this.avisoTodos('Revancha: el anfitrión está viendo las reglas');
  }

  // ------------------------------------------------------------ partida

  esHumano(jid) { return jugadorPorId(this.datos.partida.e, jid)?.tipo === 'humano'; }
  pidDe(jid) { return Object.keys(this.datos.partida.jugadorDe).find((pid) => this.datos.partida.jugadorDe[pid] === jid); }
  juegaSolo(jid) { return !this.esHumano(jid) || !!this.datos.partida.auto[jid]; }

  jugadaHumana(pid, msg, ahora) {
    const d = this.datos, P = d.partida;
    const p = d.personas[pid];
    const jid = P.jugadorDe[pid];
    if (!jid) return this.error(pid, 'Estás de espectador');
    // jugadas numeradas: una repetida (reintento de la conexión) se ignora
    const s = Number(msg.s);
    if (!Number.isInteger(s) || s <= p.s) return;
    p.s = s;
    if (P.auto[jid] === 'pedido') return this.error(pid, 'Estás en modo automático');
    if (P.auto[jid]) delete P.auto[jid]; // jugar a mano retoma el control
    const accion = msg.accion;
    if (!accion || typeof accion !== 'object' || typeof accion.tipo !== 'string') return this.error(pid, 'Jugada no válida');
    this.aplicarJugada(jid, accion, ahora, pid);
  }

  /** Aplica una jugada; si falla, avisa a quien la hizo (si es humano) y devuelve false. */
  aplicarJugada(jid, accion, ahora, pid = null) {
    const P = this.datos.partida;
    let r;
    try { r = aplicar(P.e, jid, accion); } catch (err) {
      if (pid) { this.error(pid, err?.message || 'Jugada no válida'); this.enviarPartida(pid, false); }
      return false;
    }
    P.e = r.estado;
    this.trasCambio(ahora, { eventos: r.eventos });
    return true;
  }

  auto(pid, si, ahora) {
    const P = this.datos.partida;
    const jid = P.jugadorDe[pid];
    if (!jid) return;
    if (si) P.auto[jid] = 'pedido'; else delete P.auto[jid];
    this.trasCambio(ahora);
  }

  /** Cambio de dificultad de un bot: público, entra en la siguiente ronda, nunca en el turno del anfitrión, 1 por bot por ronda. */
  nivelBot(pid, jid, dificultad, ahora) {
    const d = this.datos, P = d.partida;
    if (pid !== d.anfitrion) return this.error(pid, 'Solo el anfitrión cambia la dificultad');
    if (!NIVELES.includes(dificultad) || !P.niveles[jid]) return this.error(pid, 'Ese jugador no es un bot');
    if (jugadorEnTurno(P.e) === P.jugadorDe[pid]) return this.error(pid, 'No se puede durante tu turno');
    if (P.cambiadosRonda.includes(jid)) return this.error(pid, 'Ese bot ya cambió en esta ronda');
    if (P.niveles[jid] === dificultad) return;
    P.cambiosNivel[jid] = dificultad;
    P.cambiadosRonda.push(jid);
    const j = jugadorPorId(P.e, jid);
    this.avisoTodos(`El anfitrión cambió a ${j.nombre} de ${DIFICULTADES[P.niveles[jid]]} a ${DIFICULTADES[dificultad]} (desde la siguiente ronda)`, 'nivel');
    this.trasCambio(ahora);
  }

  /** Después de cualquier cambio: relojes, bots y mandar a cada quien lo suyo. */
  trasCambio(ahora, { eventos = [], inicio = false } = {}) {
    const d = this.datos;
    if (!d || d.borrar) return;
    if (d.partida) this.reprogramar(ahora, eventos);
    if (d.partida && !inicio) for (const [pid, p] of Object.entries(d.personas)) if (p.conectado) this.enviarPartida(pid, false);
    for (const pid of Object.keys(d.personas)) this.enviarSala(pid);
  }

  reprogramar(ahora, eventos) {
    const d = this.datos, P = d.partida, e = P.e;
    if (e.fase === 'fin') {
      if (!P.terminadaEn) P.terminadaEn = ahora;
      P.plazos = {}; P.botEn = null; P.oferta = null; P.respuestasBot = {}; P.robo = null; P.armado = null;
      return;
    }
    const vel = VELOCIDAD_BOTS[d.reglas.velocidad] || VELOCIDAD_BOTS.normal;
    // nueva ronda: entran los cambios de dificultad pendientes
    if (e.turno !== P.rondaTurno && jugadorEnTurno(e) === e.orden[0] && e.fase === 'tirar') {
      P.rondaTurno = e.turno;
      for (const [jid, dif] of Object.entries(P.cambiosNivel)) {
        P.niveles[jid] = dif;
        this.avisoTodos(`${jugadorPorId(e, jid).nombre} ya juega en ${DIFICULTADES[dif]}`, 'nivel');
      }
      P.cambiosNivel = {};
      P.cambiadosRonda = [];
    }
    const actuan = quienesActuan(e);
    // reloj de turno: solo con 2 o más humanos y si la sala lo usa
    const humanos = e.jugadores.filter((j) => j.tipo === 'humano').length;
    const reloj = d.reglas.relojTurno > 0 && humanos >= 2 ? d.reglas.relojTurno * 1000 : 0;
    for (const jid of Object.keys(P.plazos)) if (!actuan.includes(jid)) delete P.plazos[jid];
    for (const jid of Object.keys(P.auto)) {
      // el bot que entró por el reloj se retira en cuanto la decisión atrasada quedó hecha, si la persona está
      const p = d.personas[this.pidDe(jid)];
      if (P.auto[jid] === 'reloj' && !actuan.includes(jid) && p?.conectado) delete P.auto[jid];
    }
    for (const jid of actuan) {
      if (e.fase === 'armado') { delete P.plazos[jid]; continue; } // el armado lleva su propio reloj
      if (!reloj || !this.esHumano(jid) || P.auto[jid]) { delete P.plazos[jid]; continue; }
      if (!P.plazos[jid]) P.plazos[jid] = ahora + reloj;
    }
    // oferta entre jugadores: 45 s; los bots contestan en 1 a 3 s
    if (e.fase === 'principal' && e.comercio) {
      const id = `${e.turno}:${e.ofertasTurno}`;
      if (P.oferta?.id !== id) {
        P.oferta = { id, vence: ahora + TIEMPOS_SALA.oferta, contras: 0 };
        P.respuestasBot = {};
      }
      const contras = e.comercio.contraofertas || 0;
      if (contras > (P.oferta.contras || 0)) { P.oferta.contras = contras; P.oferta.vence = venceTrasContra(P.oferta.vence, ahora); }
      for (const [jid, r] of Object.entries(e.comercio.respuestas)) {
        if (r === 'pendiente' && this.juegaSolo(jid) && !P.respuestasBot[jid]) P.respuestasBot[jid] = ahora + vel.respuesta[0] + this.azar() * (vel.respuesta[1] - vel.respuesta[0]);
        if (r !== 'pendiente' || !this.juegaSolo(jid)) delete P.respuestasBot[jid];
      }
      // mientras la oferta corre, el reloj de turno de quien ofrece espera
      const de = e.comercio.de;
      if (P.plazos[de]) P.plazos[de] = Math.max(P.plazos[de], P.oferta.vence + 30_000);
    } else { P.oferta = null; P.respuestasBot = {}; }
    // robo boca abajo: la víctima tiene 10 s para acomodar y quien roba 15 s para elegir
    if (e.fase === 'robarCarta') {
      const clave = `${e.turno}:${e.bitacora.length}:${e.robo.etapa}`;
      if (P.robo?.clave !== clave) P.robo = { clave, vence: ahora + (e.robo.etapa === 'acomodar' ? TIEMPOS_SALA.roboAcomodar : TIEMPOS_SALA.roboElegir) };
    } else P.robo = null;
    // armado a mano: 20 s para empezar la espiral y 10 s por ficha; si no, el sistema pone una al azar
    if (e.fase === 'armado' && !this.juegaSolo(e.armado.coloca)) {
      // si quien coloca no está conectado, el sistema sigue sin esperar
      const fuera = !d.personas[this.pidDe(e.armado.coloca)]?.conectado;
      const espera = fuera ? vel.paso : e.armado.orden ? TIEMPOS_SALA.armadoFicha : TIEMPOS_SALA.armadoInicio;
      if (P.armado?.version !== e.version || (fuera && P.armado.vence > ahora + espera)) P.armado = { version: e.version, vence: ahora + espera };
    } else P.armado = null;
    // siguiente bot (o jugador en automático)
    const conDados = eventos.some((ev) => ev.tipo === 'dados');
    const pendientesOferta = e.comercio ? Object.values(e.comercio.respuestas).includes('pendiente') : false;
    const id = actuan.filter((x) => this.juegaSolo(x) && !(e.comercio && x !== e.comercio.de)).find((x) => !(e.comercio && x === e.comercio.de && pendientesOferta));
    if (!id) P.botEn = null;
    else if (!P.botEn || P.botEn.id !== id || P.botEn.version !== e.version) {
      // en el robo boca abajo el bot se toma un momento para que se vea la carta que levanta
      const paso = e.fase === 'descartar' ? 250 : e.fase === 'robarCarta' ? Math.max(1000, vel.paso) : vel.paso;
      P.botEn = { id, version: e.version, cuando: ahora + paso + (conDados ? vel.dados : 0) };
    }
  }

  jugadaBot(jid, ahora) {
    const d = this.datos, P = d.partida, e = P.e;
    const dificultad = this.esHumano(jid) ? 'medio' : P.niveles[jid] || 'medio';
    let accion = null;
    try { accion = elegirJugada(vistaPara(e, jid), jid, dificultad, AJUSTES_SERVIDOR[dificultad]); } catch (err) { console.error(err); }
    if (P.jugadasBot.turno !== e.turno) P.jugadasBot = { turno: e.turno, n: 0 };
    if (++P.jugadasBot.n > MAX_JUGADAS_BOT_POR_TURNO && jid === jugadorEnTurno(e) && e.fase === 'principal' && !e.comercio) accion = { tipo: 'terminarTurno' };
    if (accion && this.aplicarJugada(jid, accion, ahora)) return;
    // un bot eligió mal: que juegue cualquier cosa legal para no trabar la partida
    const l = accionesLegales(e, jid);
    const otra = l.find((a) => ['terminarTurno', 'pasar', 'tirarDados'].includes(a.tipo)) || l[0];
    if (!otra || !this.aplicarJugada(jid, otra, ahora)) P.botEn = null;
  }

  // ------------------------------------------------------------ relojes

  /** Próximo momento en que hay algo que hacer (para la alarma). */
  proximo() {
    const d = this.datos;
    if (!d) return null;
    if (d.borrar) return 0;
    const t = [d.actividad + TIEMPOS_SALA.inactiva];
    for (const p of Object.values(d.personas)) {
      if (!d.partida && p.vence) t.push(p.vence);
      if (!d.partida && !p.conectado && p.seFue) t.push(p.seFue + TIEMPOS_SALA.gracia);
    }
    const P = d.partida;
    if (P) {
      if (P.terminadaEn) t.push(P.terminadaEn + TIEMPOS_SALA.trasFin);
      t.push(...Object.values(P.plazos), ...Object.values(P.respuestasBot));
      if (P.oferta) t.push(P.oferta.vence);
      if (P.robo) t.push(P.robo.vence);
      if (P.armado) t.push(P.armado.vence);
      if (P.botEn) t.push(P.botEn.cuando);
    }
    return Math.min(...t);
  }

  /** Hace todo lo que ya venció. */
  tick(ahora) {
    this.ahora = ahora;
    for (let vuelta = 0; vuelta < 400; vuelta++) {
      const d = this.datos;
      if (!d || d.borrar) return;
      const prox = this.proximo();
      if (prox == null || prox > ahora) return;
      if (ahora >= d.actividad + TIEMPOS_SALA.inactiva || (d.partida?.terminadaEn && ahora >= d.partida.terminadaEn + TIEMPOS_SALA.trasFin)) {
        d.borrar = true;
        for (const pid of Object.keys(d.personas)) this.enviar(pid, { t: 'fuera', motivo: 'cerrada', texto: 'La sala se cerró' });
        return;
      }
      if (!d.partida) { this.tickEspera(ahora); continue; }
      this.tickPartida(ahora);
    }
  }

  tickEspera(ahora) {
    const d = this.datos;
    for (const [pid, p] of Object.entries(d.personas)) {
      if (!p.conectado && p.seFue && ahora >= p.seFue + TIEMPOS_SALA.gracia) { this.quitarPersona(pid, ahora); return; }
      if (p.vence && ahora >= p.vence) {
        p.vence = null;
        if (p.acepto !== d.version && this.asientoDe(pid) >= 0) {
          this.levantar(pid);
          this.enviar(pid, { t: 'aviso', texto: 'Se acabó el tiempo para aceptar: quedas de espectador. Puedes volver a sentarte.' });
        }
        this.trasCambio(ahora);
        return;
      }
    }
  }

  tickPartida(ahora) {
    const P = this.datos.partida, e = P.e;
    if (P.terminadaEn) return;
    if (P.robo && ahora >= P.robo.vence) {
      // se acabó el tiempo del robo: las cartas se quedan como están, o se lleva la levantada (o una al azar)
      P.robo = null;
      if (e.fase !== 'robarCarta') return this.trasCambio(ahora);
      const quien = quienesActuan(e)[0];
      this.aplicarJugada(quien, e.robo.etapa === 'acomodar' ? { tipo: 'listoCartas' } : { tipo: 'elegirCarta' }, ahora);
      return;
    }
    if (P.armado && ahora >= P.armado.vence) {
      P.armado = null;
      if (e.fase !== 'armado') return this.trasCambio(ahora);
      this.aplicarJugada(e.armado.coloca, { tipo: 'colocarAuto' }, ahora);
      return;
    }
    for (const [jid, vence] of Object.entries(P.plazos)) {
      if (ahora < vence) continue;
      delete P.plazos[jid];
      P.auto[jid] = 'reloj';
      const pid = this.pidDe(jid);
      const p = this.datos.personas[pid];
      if (p?.conectado) this.enviar(pid, { t: 'aviso', texto: 'Se acabó tu tiempo: el bot Medio jugó por ti' });
      else this.avisoTodos(`${jugadorPorId(e, jid).nombre} no está: un bot Medio juega por él`);
      return this.trasCambio(ahora);
    }
    if (P.oferta && ahora >= P.oferta.vence && e.comercio) {
      P.oferta = null;
      this.aplicarJugada(e.comercio.de, { tipo: 'cancelarOferta' }, ahora);
      return;
    }
    for (const [jid, cuando] of Object.entries(P.respuestasBot)) {
      if (ahora < cuando) continue;
      delete P.respuestasBot[jid];
      if (e.comercio?.respuestas[jid] !== 'pendiente') return this.trasCambio(ahora);
      const dificultad = this.esHumano(jid) ? 'medio' : P.niveles[jid] || 'medio';
      let a = null;
      try { a = elegirJugada(vistaPara(e, jid), jid, dificultad, AJUSTES_SERVIDOR[dificultad]); } catch { a = null; }
      if (a?.tipo !== 'responderOferta' || !this.aplicarJugada(jid, a, ahora)) this.aplicarJugada(jid, { tipo: 'responderOferta', acepta: false }, ahora);
      return;
    }
    if (P.botEn && ahora >= P.botEn.cuando) {
      const id = P.botEn.id;
      P.botEn = null;
      if (quienesActuan(e).includes(id) && this.juegaSolo(id)) this.jugadaBot(id, ahora);
      else this.trasCambio(ahora);
    }
  }

  // ------------------------------------------------------------ mensajes de salida

  /** Frase rápida (un código, no texto). Se guarda en el chat de la sala junto con los mensajes. */
  frase(pid, codigo, ahora, recurso) {
    if (!FRASES_RAPIDAS.includes(codigo)) return;
    if (codigo === 'tienes' && recurso != null && !RECURSOS.includes(recurso)) return;
    this.alChat(pid, ahora, codigo === 'tienes' && recurso ? { frase: codigo, recurso } : { frase: codigo });
  }

  /** Mensaje escrito: solo entre humanos, 200 caracteres, 1 por segundo por persona. */
  chat(pid, texto, ahora) {
    if (typeof texto !== 'string') return;
    // sin caracteres de control ni espacios de más
    texto = texto.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!texto) return;
    if (texto.length > CHAT.largo) texto = [...texto].slice(0, CHAT.largo).join('');
    this.alChat(pid, ahora, { texto });
  }

  alChat(pid, ahora, contenido) {
    const d = this.datos, p = d.personas[pid];
    if (ahora - (p.fraseEn || 0) < CHAT.espera) return this.enviar(pid, { t: 'chatEspera' });
    p.fraseEn = ahora;
    const jid = d.partida?.jugadorDe[pid] || null;
    const jug = jid ? d.partida.e.jugadores.find((j) => j.id === jid) : null;
    const m = { n: (d.chatN = (d.chatN || 0) + 1), pid, de: jid || pid, nombre: jug?.nombre || p.nombre, color: jug?.color || p.color, hora: ahora, ...contenido };
    d.chat = (d.chat || []).concat(m).slice(-CHAT.guardados);
    for (const otro of Object.keys(d.personas)) this.enviar(otro, { t: 'chat', m });
  }

  /** Lo que ve el creador en salas.html: cuántos hay y cómo va, sin código, nombres, cartas ni chat. */
  resumen() {
    const d = this.datos;
    if (!d) return null;
    const P = d.partida;
    const personas = Object.values(d.personas);
    const r = {
      estado: !P ? 'espera' : P.e.fase === 'fin' ? 'terminada' : 'jugando',
      creada: d.creada, actividad: d.actividad, partidas: d.partidas || 0,
      personas: personas.length, conectadas: personas.filter((p) => p.conectado).length,
      asientos: d.asientos.length, bots: d.asientos.filter((a) => a.tipo === 'bot').length,
      cerrada: d.cerrada, meta: d.reglas.puntos,
    };
    if (P) {
      // solo los puntos que se ven en la mesa (sin monumentos ocultos)
      r.turno = P.e.turno;
      r.fase = P.e.fase;
      r.puntosMax = Math.max(0, ...P.e.jugadores.map((j) => puntos(P.e, j.id, { incluirOcultos: P.e.fase === 'fin' })));
      r.empezo = P.empezo;
    }
    return r;
  }

  error(pid, texto) { this.enviar(pid, { t: 'error', texto }); }
  avisoTodos(texto, tipo = '') { for (const pid of Object.keys(this.datos.personas)) this.enviar(pid, { t: 'aviso', texto, tipo }); }

  enviarBienvenida(pid) {
    this.enviar(pid, { t: 'bienvenida', pid, codigo: this.datos.codigo });
    this.enviar(pid, { t: 'chat', historial: this.datos.chat || [] });
    this.enviarSala(pid);
    if (this.datos.partida) this.enviarPartida(pid, true);
  }

  /** Lo que todos ven de la sala (sin llaves). */
  salaPara(pid) {
    const d = this.datos;
    const colores = this.colores();
    const persona = (id) => {
      const p = d.personas[id];
      return { pid: id, nombre: p.nombre, color: p.color, conectado: p.conectado, acepto: p.acepto === d.version, vence: p.vence, anfitrion: id === d.anfitrion };
    };
    return {
      codigo: d.codigo, yo: pid, anfitrion: d.anfitrion, cerrada: d.cerrada, reglas: d.reglas, version: d.version, cambios: d.cambios,
      enJuego: !!d.partida,
      asientos: d.asientos.map((a, i) => (a.tipo === 'humano' ? { tipo: 'humano', color: colores[i], ...persona(a.pid) } : a.tipo === 'bot' ? { tipo: 'bot', dificultad: a.dificultad, color: colores[i], nombre: `Bot ${NOMBRE_COLOR[colores[i]]}` } : { tipo: 'abierto' })),
      espectadores: Object.keys(d.personas).filter((id) => this.asientoDe(id) < 0 && !d.partida?.jugadorDe[id]).map(persona),
    };
  }

  enviarSala(pid) {
    if (!this.datos.personas[pid]?.conectado) return;
    this.enviar(pid, { t: 'sala', sala: this.salaPara(pid), ahora: this.ahora });
  }

  /** Vista de la partida para una persona. Completa la primera vez; después, sin el tablero y solo con la bitácora nueva. */
  enviarPartida(pid, completa) {
    const d = this.datos, P = d.partida;
    if (!P || !d.personas[pid]?.conectado) return;
    const jid = P.jugadorDe[pid] || null;
    const v = P.e.fase === 'fin' ? revelar(P.e) : vistaPara(P.e, jid);
    const desde = completa ? 0 : Math.min(P.enviados[pid] ?? 0, v.bitacora.length);
    const nuevos = v.bitacora.slice(desde);
    P.enviados[pid] = v.bitacora.length;
    delete v.bitacora;
    if (!completa) delete v.tablero;
    const conectados = Object.fromEntries(Object.entries(P.jugadorDe).map(([p, j]) => [j, !!d.personas[p]?.conectado]));
    this.enviar(pid, {
      t: 'partida', n: d.partidas || 1, completa, yo: jid, vista: v, desde, nuevos,
      relojes: { plazos: P.plazos, oferta: P.oferta?.vence || null, robo: P.robo?.vence || null, armado: P.armado?.vence || null },
      auto: P.auto, niveles: P.niveles, cambiosNivel: P.cambiosNivel, cambiadosRonda: P.cambiadosRonda, conectados,
      anfitrion: P.jugadorDe[d.anfitrion] || null, soyAnfitrion: pid === d.anfitrion,
      empezo: P.empezo || null, termino: P.terminadaEn || null, // cronómetro de la partida (solo información)
      ahora: this.ahora,
    });
  }
}

function asientoLimpio(a) {
  if (a?.tipo === 'abierto') return { tipo: 'abierto' };
  return { tipo: 'bot', dificultad: NIVELES.includes(a?.dificultad) ? a.dificultad : 'medio' };
}

/** Al terminar se ve todo (cartas y monumentos de cada quien), menos la semilla. */
function revelar(e) {
  const v = structuredClone(e);
  delete v.semilla;
  v.mazo = { quedan: e.mazo.length };
  return v;
}

export { REGLAS_DEFECTO };

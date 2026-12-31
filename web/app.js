// Interfaz: 1 humano contra bots (todo corre en el navegador; los bots piensan en un Web Worker) o
// partida en línea (el servidor decide todo y manda a cada quien solo su vista; ver web/red.js).
// Toda jugada pasa por aplicar(); la pantalla se dibuja con la vista del humano (vistaPara).

import { crearPartida, aplicar, accionesLegales, quienesActuan, jugadorEnTurno, jugadorPorId, puntos, largoCamino, faltaPremio, tasaBanco, cartasEnRobo, desarrollosRestantes, topeDesarrollo, ErrorDeJugada } from '../motor/reglas.js';
import { vistaPara } from '../motor/vista.js';
import { RECURSOS, COSTOS, COLORES, CONFIG_DEFECTO, TABLEROS } from '../motor/datos.js';
import { dibujarFondo, dibujarPiezas, posiciones, fichaBolsa } from './tablero-svg.js';
import { COLORES_JUGADOR } from './piezas.js';
import { crearDados } from './dados.js';
import { textoEvento, NOMBRE_RECURSO, NOMBRE_COLOR, CARTAS, FRASES, listaCartas, ETAPA_ARMADO, UNIDAD_PREMIO } from './textos.js';
import { icono, costo, cartaRecurso, cartaGrande, cartaMini, cartaPremio, pieza, selectorCantidades, eleccionRecurso } from './ui.js';
import { elegirJugada, DIFICULTADES } from '../ia/bots.js';
import { Conexion, unirVista, urlServidor, llaveDeSala } from './red.js';
import { Chat, textoMensaje } from './chat.js';
import { sonar, sonidoActivo, ponerSonido, volumen, ponerVolumen, musicaActiva, ponerMusica, volumenMusica, ponerVolumenMusica, silencio, ponerSilencio, musicaRobo } from './sonido.js';
import { montarTutorial } from './tutorial.js';
import { festejar, pararFestejo, letreroVisible } from './festejo.js';
import { enviarComentario, mandarPendientes, contextoAparato } from './comentarios.js';
import { LETRAS_SALA, codigoValido, NIVELES, TIEMPOS_SALA, venceTrasContra, jugadorQueColoca, CARTAS_POR_TURNO } from '../motor/sala.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const GUARDADO = 'isla-sonorense:partida';
const PREFS = 'isla-sonorense:preferencias';
const VELOCIDAD = { lenta: { paso: 1300, dados: 1300, respuesta: [2000, 3500] }, normal: { paso: 650, dados: 1100, respuesta: [1000, 3000] }, rapida: { paso: 120, dados: 600, respuesta: [300, 800] } };
const RELOJ_OFERTA = 45; // segundos por oferta
const MAX_JUGADAS_BOT_POR_TURNO = 80;
const vacio = () => Object.fromEntries(RECURSOS.map((r) => [r, 0]));

const app = {
  e: null, yo: 'j1', prefs: null,
  auto: false,             // modo automático: el bot Medio juega por el humano
  modo: null,              // { tipo: 'camino'|'poblado'|'ciudad' } mientras el humano elige dónde construir
  elegido: null,           // vértice elegido en la colocación inicial
  ocupado: false,          // animación de dados en curso
  programado: null,        // temporizador del siguiente bot
  jugadasBot: { turno: -1, n: 0 },
  pos: null, base: null, vb: null,
  oferta: null,            // { vence, reloj, respuestas programadas }
  ofertaOculta: null,      // oferta recibida que cerraste con la ✕: queda un botón para volver a verla
  contra: null,            // contraoferta que estás armando (en línea): { id, da, pide }
  verTodo: false,
  dados: null,
  // en línea
  red: null,               // conexión con el servidor de salas
  sala: null,              // lo último que mandó el servidor de la sala (antes de jugar)
  enLinea: false,          // la partida la lleva el servidor
  desfase: 0,              // hora del servidor - hora de este aparato
  relojes: null, autoServ: {}, niveles: {}, cambiosNivel: {}, cambiadosRonda: [], conectados: {}, soyAnfitrion: false,
  cola: Promise.resolve(), // los cambios que llegan se muestran en orden (los dados tardan)
  // armado de la isla a mano
  inicioEspiral: null,     // ficha de la orilla elegida para empezar (falta el sentido)
  relojArmado: null,       // contra bots: { version, vence, t } (en línea lo lleva el servidor)
  fondoClave: null,        // terrenos y números con que se dibujó el fondo
  crono: null,             // cronómetro (solo información): contra bots { fecha, jugado, desde }; en línea { n, empezo, termino }
};

// ---------------------------------------------------------------- bots en Web Worker (con respaldo en el hilo principal)

let worker = null, pedidos = 0;
const esperando = new Map();
try {
  worker = new Worker(new URL(`../ia/worker.js${new URL(import.meta.url).search}`, import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { const r = esperando.get(data.pedido); if (r) { esperando.delete(data.pedido); r(data); } };
  worker.onerror = () => { worker = null; };
} catch { worker = null; }

function pedirJugada(jugador) {
  const vista = vistaPara(app.e, jugador);
  const j = jugadorPorId(app.e, jugador);
  const dificultad = j.tipo === 'bot' ? j.dificultad : 'medio'; // modo automático: siempre Medio
  if (!worker) {
    try { return Promise.resolve({ accion: elegirJugada(vista, jugador, dificultad) }); } catch (err) { return Promise.resolve({ error: String(err) }); }
  }
  const pedido = ++pedidos;
  return new Promise((listo) => {
    esperando.set(pedido, listo);
    worker.postMessage({ pedido, vista, jugador, dificultad });
    setTimeout(() => { // si el worker no contesta, piensa aquí
      if (esperando.has(pedido)) { esperando.delete(pedido); worker = null; listo({ accion: elegirJugada(vista, jugador, dificultad) }); }
    }, 4000);
  });
}

// ---------------------------------------------------------------- inicio

function cargarPrefs() {
  try { return { ...prefsDefecto(), ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch { return prefsDefecto(); }
}
function prefsDefecto() {
  return { nombre: 'Tú', color: 'azul', jugadores: 4, dificultades: ['medio', 'medio', 'medio', 'medio', 'medio'], puntos: 10, velocidad: 'normal', mapacheAmistoso: false, bancoLimitado: false, seisYOcho: false, nombrar: true, especial: false, repartoDoble: true, ordenPuntos: true, desarrolloLibre: false, desarrolloPorTurno: 1, colocaRecursos: 'sistema', recursosVisibles: false, colocaNumeros: 'sistema', numerosVisibles: false, colocaPuertos: 'sistema', puertosVisibles: false };
}

function pintarInicio() {
  const p = app.prefs;
  const n = p.jugadores;
  pintarAsientos();
  $('#inicio-color').innerHTML = COLORES.map((c) => `<button type="button" class="color ${c === p.color ? 'sel' : ''}" data-color="${c}" style="background:${COLORES_JUGADOR[c][0]}" aria-label="${NOMBRE_COLOR[c]}"></button>`).join('');
  $$('#inicio-num button').forEach((b) => b.classList.toggle('sel', Number(b.dataset.n) === n));
  $('#inicio-nombre').value = p.nombre;
  $('#inicio-puntos').value = p.puntos;
  $('#inicio-velocidad').value = p.velocidad;
  $('#inicio-mapache').checked = p.mapacheAmistoso;
  $('#inicio-banco').checked = !p.bancoLimitado; // la casilla dice "ilimitado"
  $('#inicio-68').checked = p.seisYOcho;
  $('#inicio-nombrar').checked = p.nombrar;
  $('#inicio-especial').checked = p.especial;
  $('#inicio-doble').checked = p.repartoDoble !== false;
  $('#inicio-orden').checked = p.ordenPuntos !== false;
  $('#inicio-libre').checked = !!p.desarrolloLibre;
  $('#inicio-cartas').value = String(cartasPorTurno(p.desarrolloPorTurno));
  $('#fila-especial').hidden = n < 5; // solo existe con 5 o 6 jugadores
  const armado = textoArmado(), txt = $('#inicio-armado-txt');
  for (const t of armado) { txt.textContent = t; if (txt.scrollWidth <= txt.clientWidth) break; }
  $('#inicio-armado').title = `Armado de la isla: ${armado[0]}`;
  $('#sala-codigo').textContent = codigoSala();
  pintarEstadoRed();
}

/** Asientos del anfitrión: tú, bots con su nivel, asientos abiertos para amigos y quién entró en cada uno. */
function pintarAsientos() {
  const p = app.prefs, n = p.jugadores;
  const s = salaPropia();
  const puedeAbrir = !!urlServidor();
  const libres = COLORES.filter((c) => c !== p.color);
  const filas = [`<div class="bot-fila tu-fila"><span class="punto" style="background:${COLORES_JUGADOR[p.color][0]}"></span><span class="bot-nombre">Tú</span><span class="tu-rol">Anfitrión</span></div>`];
  for (let i = 0; i < n - 1; i++) {
    const a = s?.asientos[i + 1];
    if (a?.tipo === 'humano') { filas.push(filaInvitado(a)); continue; }
    let quiero = p.dificultades[i] || 'medio';
    if (quiero === 'abierto' && !puedeAbrir) quiero = 'medio';
    const color = s?.asientos[i + 1]?.color || libres[i];
    const nom = quiero === 'abierto' ? 'Asiento libre' : `Bot ${NOMBRE_COLOR[color]}`;
    const ops = (puedeAbrir ? [['abierto', 'Abierto (amigo)']] : []).concat(Object.entries(DIFICULTADES));
    filas.push(`<label class="bot-fila ${quiero === 'abierto' ? 'libre' : ''}"><span class="punto" style="background:${quiero === 'abierto' ? 'transparent' : COLORES_JUGADOR[color][0]}"></span><span class="bot-nombre">${nom}</span>
      <select data-bot="${i}" aria-label="Asiento ${i + 2}">${ops.map(([k, v]) => `<option value="${k}" ${quiero === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`);
  }
  $('#inicio-bots').innerHTML = filas.join('');
}

/** Nombres de los asientos como los ve el anfitrión (0 = tú). */
function nombresAsientos() {
  const p = app.prefs, s = salaPropia();
  const libres = COLORES.filter((c) => c !== p.color);
  const out = ['Tú (anfitrión)'];
  for (let i = 1; i < p.jugadores; i++) {
    const a = s?.asientos[i];
    if (a?.tipo === 'humano') out.push(a.nombre);
    else if (p.dificultades[i - 1] === 'abierto' && urlServidor()) out.push(`Asiento ${i + 1} (amigo)`);
    else out.push(`Bot ${NOMBRE_COLOR[a?.color || libres[i - 1]]}`);
  }
  return out;
}

/** Quién pone las fichas: 'sistema' o un asiento que exista (0 = anfitrión). */
const colocaValido = (v) => (v === 'sistema' || v == null || v === '' || !(Number(v) < app.prefs.jugadores) ? 'sistema' : Number(v));

/** Resumen corto del armado para el botón de "Tu sala". */
function textoArmado() {
  const p = app.prefs, n = nombresAsientos();
  const q = (v) => { v = colocaValido(v); return v === 'sistema' ? 'Sistema' : v === 0 ? 'Tú' : n[v]; };
  const quienes = [p.colocaRecursos, p.colocaNumeros, p.colocaPuertos].map(q);
  const [r] = quienes;
  // de más largo a más corto: el botón usa el primero que quepa sin cortarse
  if (quienes.every((x) => x === r)) return r === 'Sistema' ? ['Sistema (al azar)', 'Sistema'] : r === 'Tú' ? ['Tú pones todo'] : [`${r} pone todo`, r];
  // a mano solo una parte: quiénes ponen algo (el resto, el sistema)
  return [`A mano: ${[...new Set(quienes.filter((x) => x !== 'Sistema'))].join(', ')}`, 'Parte a mano'];
}

/** Ventana del anfitrión: quién pone los recursos, los números y los puertos, y si ve las fichas o las saca a ciegas. */
function abrirArmado() {
  leerPrefsDelFormulario();
  const p = app.prefs;
  const pintarVentana = () => {
    const n = nombresAsientos();
    const fila = (et, k, kv) => {
      const v = colocaValido(p[k]), vis = !!p[kv], sis = v === 'sistema';
      const ops = [['sistema', 'Sistema (al azar)'], ...n.map((t, i) => [String(i), t])].map(([o, t]) => `<option value="${o}" ${String(v) === o ? 'selected' : ''}>${t}</option>`).join('');
      return `<span class="et">${et}</span><select data-k="${k}" aria-label="Quién pone los ${et.toLowerCase()}">${ops}</select>`
        + `<div class="segmentos" data-kv="${kv}" role="group" aria-label="Fichas de ${et.toLowerCase()}"><button type="button" data-v="0" class="${!vis ? 'sel' : ''}" ${sis ? 'disabled' : ''}>A ciegas</button><button type="button" data-v="1" class="${vis ? 'sel' : ''}" ${sis ? 'disabled' : ''}>A la vista</button></div>`;
    };
    const caja = abrirModal(`<div class="armado-ajustes"><h2>Armado de la isla<button type="button" class="ojo" data-ayuda="armado" aria-label="¿Cómo se arma la isla a mano?" title="¿Cómo funciona?">${OJO}</button></h2>
      <div class="armado-tabla">${fila('Recursos', 'colocaRecursos', 'recursosVisibles')}${fila('Números', 'colocaNumeros', 'numerosVisibles')}${fila('Puertos', 'colocaPuertos', 'puertosVisibles')}</div>
      <p class="nota">Primero los recursos y los números, en espiral desde una ficha de la orilla; al final los puertos, de muelle en muelle alrededor de la costa. Quien coloca elige dónde empieza y el sentido, y tiene 10 s por ficha.</p>
      <div class="botones"><button class="oro" id="ar-ok">Listo</button></div></div>`);
    $('#modal').dataset.tipo = 'armado';
    $$('select[data-k]', caja).forEach((sel) => (sel.onchange = () => { p[sel.dataset.k] = sel.value === 'sistema' ? 'sistema' : Number(sel.value); guardarArmado(); pintarVentana(); }));
    $$('[data-kv] button', caja).forEach((b) => (b.onclick = () => { p[b.parentElement.dataset.kv] = b.dataset.v === '1'; guardarArmado(); pintarVentana(); }));
    $('.ojo', caja).onclick = () => ayudaRegla('armado', pintarVentana);
    $('#ar-ok', caja).onclick = cerrarModal;
  };
  const guardarArmado = () => { localStorage.setItem(PREFS, JSON.stringify(p)); sincronizarSala(); pintarInicio(); };
  pintarVentana();
}

/** Un amigo sentado: si ya aceptó las reglas, cuánto le queda para aceptar, y el botón para sacarlo. */
function filaInvitado(a) {
  const est = !a.conectado ? ['sin-red', 'Sin conexión'] : a.acepto ? ['acepto', 'Aceptó ✓'] : ['leyendo', 'Leyendo'];
  return `<div class="bot-fila invitado-fila"><span class="punto" style="background:${COLORES_JUGADOR[a.color][0]}"></span><span class="bot-nombre" title="${a.nombre}">${a.nombre}</span><span class="estado-inv ${est[0]}" ${!a.acepto && a.vence ? `data-vence="${a.vence}"` : ''}>${est[1]}</span><button type="button" class="sacar" data-sacar="${a.pid}" title="Sacar a ${a.nombre} de la sala" aria-label="Sacar a ${a.nombre}">✕</button></div>`;
}

/** La sala en línea si soy su anfitrión y todavía no empieza. */
const salaPropia = () => (app.red && app.sala && !app.sala.enJuego && app.sala.yo === app.sala.anfitrion ? app.sala : null);
/** Amigos (humanos) sentados en mi sala, sin contarme. */
const amigosSentados = () => (salaPropia()?.asientos || []).filter((a) => a.tipo === 'humano' && a.pid !== app.sala.yo);

function pintarEstadoRed() {
  const el = $('#sala-estado');
  if (!el) return;
  const s = salaPropia();
  const cerrar = $('#sala-cerrar');
  cerrar.hidden = !s;
  if (s) {
    cerrar.setAttribute('aria-pressed', String(s.cerrada));
    cerrar.classList.toggle('activo', s.cerrada);
    cerrar.querySelector('span').textContent = s.cerrada ? 'Cerrada' : 'Abierta';
    cerrar.title = s.cerrada ? 'La sala está cerrada: nadie nuevo entra. Toca para abrirla.' : 'Cerrar la sala: nadie más entra';
  }
  let t = '';
  if (!urlServidor()) t = 'Por ahora solo contra bots: el servidor en línea todavía no está publicado.';
  else if (!app.red || app.redEstado === 'conectando') t = 'Abriendo la sala en línea…';
  else if (app.redEstado === 'reconectando') t = 'Se cortó la conexión; reconectando…';
  else if (s) {
    const mirando = s.espectadores.filter((x) => x.pid !== s.yo).map((x) => x.nombre);
    t = s.cerrada ? 'Sala cerrada: nadie nuevo puede entrar.' : 'Sala en línea: tus amigos entran con el código o el enlace.';
    if (mirando.length) t += ` Mirando: ${mirando.join(', ')}.`;
  }
  el.textContent = t;
}

/** Reglas de la sala tal como las tiene el formulario del anfitrión. */
function reglasDePrefs() {
  const p = app.prefs;
  return { jugadores: p.jugadores, puntos: p.puntos, velocidad: p.velocidad, mapacheAmistoso: p.mapacheAmistoso, bancoLimitado: p.bancoLimitado, seisYOcho: p.seisYOcho, nombrar: p.nombrar, especial: p.especial, repartoDoble: p.repartoDoble !== false, ordenPuntos: p.ordenPuntos !== false, desarrolloLibre: !!p.desarrolloLibre, desarrolloPorTurno: cartasPorTurno(p.desarrolloPorTurno),
    colocaRecursos: colocaValido(p.colocaRecursos), recursosVisibles: !!p.recursosVisibles, colocaNumeros: colocaValido(p.colocaNumeros), numerosVisibles: !!p.numerosVisibles,
    colocaPuertos: colocaValido(p.colocaPuertos), puertosVisibles: !!p.puertosVisibles };
}
const asientoDePref = (d) => (d === 'abierto' ? { tipo: 'abierto' } : { tipo: 'bot', dificultad: d || 'medio' });
const nombreParaSala = () => (app.prefs.nombre && app.prefs.nombre !== 'Tú' ? app.prefs.nombre : '');

/** El anfitrión cambió algo en el formulario: se lo dice al servidor (el servidor ignora lo que no cambió). */
function sincronizarSala() {
  const s = salaPropia();
  if (!s) return;
  const p = app.prefs;
  const yo = s.asientos[0];
  if (yo && (yo.nombre !== (nombreParaSala() || yo.nombre) || yo.color !== p.color)) app.red.mandar({ t: 'perfil', nombre: nombreParaSala() || undefined, color: p.color });
  const r = reglasDePrefs();
  if (Object.keys(r).some((k) => r[k] !== s.reglas[k])) app.red.mandar({ t: 'reglas', reglas: r });
  if (r.jugadores !== s.reglas.jugadores) return; // los asientos se acomodan cuando llegue la sala nueva
  for (let i = 1; i < s.asientos.length; i++) {
    const a = s.asientos[i];
    if (a.tipo === 'humano') continue;
    const quiero = asientoDePref(p.dificultades[i - 1]);
    if (quiero.tipo !== a.tipo || (quiero.tipo === 'bot' && quiero.dificultad !== a.dificultad)) app.red.mandar({ t: 'asiento', i, ...quiero });
  }
}

function leerPrefsDelFormulario() {
  const p = app.prefs;
  p.nombre = $('#inicio-nombre').value.trim().slice(0, 14) || 'Tú';
  p.puntos = Math.max(8, Math.min(15, Number($('#inicio-puntos').value) || 10));
  p.velocidad = $('#inicio-velocidad').value;
  p.mapacheAmistoso = $('#inicio-mapache').checked;
  p.bancoLimitado = !$('#inicio-banco').checked;
  p.seisYOcho = $('#inicio-68').checked;
  p.nombrar = $('#inicio-nombrar').checked;
  p.especial = $('#inicio-especial').checked;
  p.repartoDoble = $('#inicio-doble').checked;
  p.ordenPuntos = $('#inicio-orden').checked;
  p.desarrolloLibre = $('#inicio-libre').checked;
  p.desarrolloPorTurno = cartasPorTurno($('#inicio-cartas').value);
  $$('#inicio-bots select').forEach((s) => (p.dificultades[Number(s.dataset.bot)] = s.value));
  localStorage.setItem(PREFS, JSON.stringify(p));
  sincronizarSala();
}

// "Sin límites" (Rizo): mazo de desarrollo y piezas infinitos; se sigue jugando 1 carta por turno y
// La jauría y Gran camino siguen únicos.
const DESARROLLO_LIBRE = { mazoIlimitado: true, piezasIlimitadas: true };

/** Cartas de desarrollo por turno (regla de la sala): de 1 a 5 o 0 = sin tope. */
const cartasPorTurno = (v) => (CARTAS_POR_TURNO.includes(Number(v)) ? Number(v) : 1);
const textoCartasPorTurno = (n) => (n ? String(n) : 'Todas');

/** Meta de puntos que se alcanza bien con las piezas y el mazo normales. */
const META_SEGURA = 12;

// Qué hace cada opción de las reglas (el ojito junto a cada casilla).
const AYUDA_REGLAS = {
  nombrar: { t: 'Ponerle nombre a mis poblados', d: 'Cada vez que fundas un poblado aparece un campo para ponerle nombre (hasta 20 letras). Es opcional: si lo dejas vacío, le toca un pueblo de Cajeme.', c: 'Apagada: tus poblados reciben nombre solos, sin preguntarte. Los bots siempre usan nombres de la lista.' },
  libre: { t: 'Sin límites', d: 'Para partidas caóticas o con meta alta de puntos. El mazo de desarrollo nunca se acaba (cuando se vacía se baraja uno nuevo completo) y tus caminos, poblados y ciudades tampoco: puedes construir todos los que te alcancen. Se siguen jugando las cartas por turno que diga la regla "Desarrollo por turno" (1 si no la cambias), nunca la que compraste ese turno, y La jauría y el Gran camino siguen siendo únicos.', c: 'Apagada: el mazo trae 25 cartas (34 con 5 o 6 jugadores) y cada quien tiene 15 caminos, 5 poblados y 4 ciudades.' },
  cartas: { t: 'Cartas de desarrollo por turno', d: 'Cuántas cartas de desarrollo puedes jugar en tu turno: de 1 a 5, o todas las que quieras. Se pueden jugar antes o después de tirar los dados, pero nunca la que compraste ese mismo turno, y el monumento no se juega.', c: 'Lo normal es 1. Con más, los turnos rinden más: un perro y luego una obra pública, o dos embargos seguidos.' },
  orden: { t: 'Listado por puntos', d: 'El listado de jugadores (la columna de la izquierda) se ordena de mayor a menor puntaje, para ver de un vistazo quién va ganando y quién va atrás. Si empatan, van en orden de turno. Cuando alguien sube o baja de lugar, su recuadro se desliza; el que tiene el turno siempre va resaltado.', c: 'Apagada: el listado va en orden de turno.' },
  doble: { t: 'Reparto en ambas casas', d: 'Al inicio cada quien pone dos casas. Marcada: cada casa, en cuanto se pone, te da 1 recurso por cada ficha que toca (el desierto no da nada). Así el reparto inicial se hace dos veces.', c: 'Apagada: solo la segunda casa da recursos, como en las reglas de siempre.' },
  mapache: { t: 'Mapache amistoso', d: 'El mapache no puede meterse a una ficha donde viva un jugador con 2 puntos o menos (sin contar monumentos ocultos). Así nadie se queda atorado al principio.', c: 'Útil si juegan personas que van empezando.' },
  banco: { t: 'Banco ilimitado', d: 'El banco nunca se acaba: cada tirada reparte a todos lo que les toca, sin importar cuántas cartas haya afuera.', c: 'Apagada: el banco tiene 19 cartas de cada recurso (24 con 5 o 6 jugadores), como el juego de mesa. Si en una tirada no alcanzan para todos los que deben recibir un recurso, nadie recibe ese recurso.' },
  '68': { t: '6 y 8 pueden quedar juntos', d: 'Normalmente un 6 o un 8 nunca queda pegado a otro 6 u 8, para que no haya un rincón de la isla que produzca demasiado.', c: 'Marcada: los números se ponen sin esa restricción y puede haber zonas muy ricas.' },
  armado: { t: 'Armado de la isla', d: 'Sistema: la isla se arma sola, al azar, también los puertos (cambian en cada partida). Si eliges a un jugador, él pone las fichas una por una: primero todos los recursos, luego todos los números y al final los puertos. Los recursos y números empiezan en cualquier ficha de la orilla y siguen en espiral hacia el centro (horario o antihorario), sin saltarse lugares; el desierto no lleva número. Los puertos van en los muelles de la costa: empieza en cualquiera y sigue alrededor de la isla. Tiene 20 s para empezar y 10 s por ficha: si no, el sistema pone una al azar. Nunca quedan más de 3 recursos iguales juntos, ni un 6 pegado a un 8 (salvo que la regla lo permita).', c: 'A ciegas: toca el lugar marcado y sale una ficha al azar de la bolsa. A la vista: ve las fichas que quedan y elige cuál va en cada lugar. Si le toca a un bot, coloca al azar. Los demás ven la isla llenarse en vivo.' },
  especial: { t: 'Construcción especial (5–6)', d: 'Solo con 5 o 6 jugadores. Al terminar cada turno, los demás, en orden, pueden construir o comprar una carta de desarrollo, pero no comerciar ni jugar cartas.', c: 'Sirve para no esperar tanto con muchas cartas en la mano. Apagada: solo construyes en tu turno.' },
};

function ayudaRegla(k, volver = null) {
  // en el resumen del invitado: quién pone cada parte de la isla, y abajo cómo funciona
  if (k === 'armadoSala' && app.sala) {
    const filas = detalleArmado(app.sala).map((x) => `<div class="rr"><span class="rt">${x.nom}</span><b>${x.valor === 'Sistema' ? 'Sistema (al azar)' : x.valor}</b><span class="ojo-hueco"></span></div>`).join('');
    abrirModal(`<div class="ayuda-regla"><h2>Armado de la isla</h2><div class="resumen-reglas detalle-armado">${filas}</div><p>${AYUDA_REGLAS.armado.d}</p><p class="cuando">${AYUDA_REGLAS.armado.c}</p><div class="botones"><button class="oro" id="ayuda-ok">Entendido</button></div></div>`);
    $('#modal').dataset.tipo = 'ayuda';
    $('#ayuda-ok').onclick = () => { cerrarModal(); if (volver) volver(); };
    return;
  }
  const a = AYUDA_REGLAS[k];
  if (!a) return;
  abrirModal(`<div class="ayuda-regla"><h2>${a.t}</h2><p>${a.d}</p><p class="cuando">${a.c}</p><div class="botones"><button class="oro" id="ayuda-ok">Entendido</button></div></div>`);
  $('#modal').dataset.tipo = 'ayuda';
  $('#ayuda-ok').onclick = () => { cerrarModal(); if (volver) volver(); };
}

// ---------------------------------------------------------------- portada y sala

// Código de sala: 5 caracteres sin letras que se confundan (ni 0/O ni 1/I/L); ver motor/sala.js.
const SALA = 'isla-sala';

function codigoSala(nuevo = false) {
  if (nuevo) sessionStorage.removeItem(SALA);
  let c = sessionStorage.getItem(SALA);
  if (!c || !/^[A-Z2-9]{5}$/.test(c)) {
    const n = crypto.getRandomValues(new Uint32Array(5));
    c = [...n].map((x) => LETRAS_SALA[x % LETRAS_SALA.length]).join('');
    sessionStorage.setItem(SALA, c);
  }
  return c;
}
const enlaceSala = () => `${location.origin}${location.pathname}?sala=${codigoSala()}`;
const limpiarCodigo = (t) => (t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function toast(texto, ms = 2200) {
  const t = $('#toast');
  t.textContent = texto; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}

async function copiar(texto, aviso) {
  try { await navigator.clipboard.writeText(texto); }
  catch {
    const a = Object.assign(document.createElement('textarea'), { value: texto });
    document.body.append(a); a.select();
    try { document.execCommand('copy'); } catch { /* sin portapapeles */ }
    a.remove();
  }
  toast(aviso);
}

/**
 * El teléfono deja la app abierta en segundo plano por días sin volver a pedir la página: al regresar a ella
 * (o a la portada) se pregunta si hay versión nueva y, si la hay, se recarga. Solo en la portada, nunca a media partida.
 */
let ultimaRevision = 0;
async function buscarVersionNueva() {
  const libre = () => document.visibilityState === 'visible' && !$('#portada').hidden && $('#portada-unirse').hidden && $('#modal').hidden && !app.red;
  if (!libre() || Date.now() - ultimaRevision < 10000) return;
  ultimaRevision = Date.now();
  try {
    const { v } = await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
    const mia = $('meta[name="version"]')?.content;
    const ultimaRecarga = Number(sessionStorage.getItem('isla-recarga')) || 0;
    if (!v || !mia || v === mia || !libre() || Date.now() - ultimaRecarga < 60000) return; // sin dar vueltas si la red trae algo viejo
    sessionStorage.setItem('isla-recarga', String(Date.now()));
    const u = new URL(location.href);
    u.searchParams.set('v', v);
    location.replace(u);
  } catch { /* sin internet: se queda la que hay */ }
}

function mostrarPantalla(cual) {
  pararFestejo(); app.porFestejar = false;
  $('#portada').hidden = cual !== 'portada';
  $('#inicio').hidden = cual !== 'inicio';
  $('#invitado').hidden = cual !== 'invitado';
  if (cual !== 'juego') $('#juego').hidden = true;
  if (cual === 'portada') {
    buscarVersionNueva();
    $('#continuar').hidden = !leerGuardado();
    const u = ultimaSala();
    $('#volver-sala').hidden = !u || !urlServidor();
    if (u) $('#volver-sala').textContent = `Volver a la sala ${u.codigo}`;
  }
  if (cual === 'inicio') {
    // la sala del anfitrión se abre en línea en cuanto entra, para que sus amigos puedan unirse
    if (!app.red && urlServidor()) conectar(codigoSala(), { crear: true });
    pintarInicio();
  }
  if (cual === 'invitado') pintarInvitado();
}

// ---------------------------------------------------------------- en línea: conexión y sala

const ULTIMA_SALA = 'isla-ultima-sala';
function ultimaSala() {
  try {
    const u = JSON.parse(localStorage.getItem(ULTIMA_SALA) || 'null');
    return u && codigoValido(u.codigo) && Date.now() - u.cuando < TIEMPOS_SALA.inactiva ? u : null;
  } catch { return null; }
}

/** Abre la conexión con la sala. crear: soy el anfitrión y la sala se crea si no existe. */
function conectar(codigo, { crear = false } = {}) {
  cerrarRed(false);
  const url = urlServidor();
  if (!url) return false;
  app.redEstado = 'conectando';
  app.creando = crear;
  if (app.chatSala !== codigo) { chat.reiniciar(); app.chatSala = codigo; }
  app.red = new Conexion(url, codigo, {
    hola: () => ({ llave: llaveDeSala(codigo), nombre: nombreParaSala(), color: app.prefs.color, ...(crear ? { crear: { reglas: reglasDePrefs(), asientos: app.prefs.dificultades.slice(0, app.prefs.jugadores - 1).map(asientoDePref) } } : {}) }),
    alMensaje: mensajeServidor,
    alEstado: (e) => { app.redEstado = e; pintarEstadoRed(); pintarEstadoInvitado(); if (app.enLinea && app.e) pintarPanel(vista()); },
  });
  return true;
}

function cerrarRed(salir = true) {
  if (app.red) app.red.cerrar(salir);
  app.red = null;
  app.sala = null;
  app.redEstado = null;
}

/** Salir de la sala en línea (o de la partida en línea) y volver a la portada. */
function salirDeLinea(salir = true) {
  cerrarRed(salir);
  if (salir) localStorage.removeItem(ULTIMA_SALA);
  app.enLinea = false;
  cerrarCajonChat();
  pintarBotonesChat();
  cancelarProgramado();
  detenerRelojOferta();
  cerrarModal();
  $('#sorteo').hidden = true;
  app.e = null;
  mostrarPantalla('portada');
}

/** Se deja la pantalla de la partida en línea sin salir de la sala (la sala volvió a la espera). */
function dejarPartidaEnLinea() {
  app.enLinea = false;
  cancelarProgramado();
  detenerRelojOferta();
  cerrarModal();
  cerrarCajonChat();
  $('#sorteo').hidden = true;
  app.e = null;
  app.auto = false;
  $('#juego').hidden = true;
}

/** Las reglas y asientos de la sala pasan al formulario del anfitrión. */
function prefsDeSala(s) {
  const p = app.prefs, r = s.reglas;
  for (const k of ['jugadores', 'puntos', 'velocidad', 'mapacheAmistoso', 'bancoLimitado', 'seisYOcho', 'nombrar', 'especial', 'repartoDoble', 'ordenPuntos', 'desarrolloLibre', 'desarrolloPorTurno', 'colocaRecursos', 'recursosVisibles', 'colocaNumeros', 'numerosVisibles', 'colocaPuertos', 'puertosVisibles']) if (r[k] !== undefined) p[k] = r[k];
  s.asientos.slice(1).forEach((a, i) => { if (a.tipo === 'bot') p.dificultades[i] = a.dificultad; else if (a.tipo === 'abierto') p.dificultades[i] = 'abierto'; });
  if (s.asientos[0]?.color) p.color = s.asientos[0].color;
  localStorage.setItem(PREFS, JSON.stringify(p));
}

function mensajeServidor(m) {
  const enJuego = app.enLinea && !$('#juego').hidden;
  switch (m.t) {
    case 'bienvenida':
      app.pid = m.pid;
      chat.yo = m.pid;
      localStorage.setItem(ULTIMA_SALA, JSON.stringify({ codigo: m.codigo, cuando: Date.now() }));
      break;
    case 'sala': {
      app.sala = m.sala;
      app.desfase = m.ahora - Date.now();
      pintarBotonesChat();
      if (m.sala.enJuego) break;
      if (app.enLinea) dejarPartidaEnLinea(); // revancha: la sala volvió a la espera
      if (m.sala.anfitrion === m.sala.yo) {
        // el formulario toma lo que tiene la sala (si no, mis preferencias guardadas pisarían las reglas acordadas)
        if ($('#inicio').hidden) { prefsDeSala(m.sala); sessionStorage.setItem(SALA, m.sala.codigo); app.creando = true; mostrarPantalla('inicio'); } else pintarInicio();
        sincronizarSala(); // asientos nuevos (p. ej. al cambiar el número de jugadores) toman lo del formulario
      } else if ($('#invitado').hidden) mostrarPantalla('invitado');
      else pintarInvitado();
      break;
    }
    case 'partida': app.cola = app.cola.then(() => recibirPartida(m)).catch((err) => console.error(err)); break;
    case 'error': if (enJuego) aviso(m.texto, 'error'); else toast(m.texto, 3500); break;
    case 'aviso': if (enJuego) aviso(m.texto, m.tipo || ''); else toast(m.texto, 3500); break;
    case 'chat': chat.recibir(m); break;
    case 'chatEspera': if (enJuego) aviso('Espera un segundo para mandar otro mensaje'); else toast('Espera un segundo para mandar otro mensaje'); break;
    case 'fuera': salirDeLinea(false); localStorage.removeItem(ULTIMA_SALA); toast(m.texto || 'Saliste de la sala', 4000); break;
    case 'rechazo':
      if (m.motivo === 'ocupado' && app.creando) { conectar(codigoSala(true), { crear: true }); pintarInicio(); break; }
      cerrarRed(false);
      if (['noExiste', 'vetado', 'cerrada', 'enJuego'].includes(m.motivo)) localStorage.removeItem(ULTIMA_SALA);
      mostrarPantalla('portada');
      verUnirse(true, app.codigoUnirse || '');
      $('#unirse-msg').textContent = m.texto;
      $('#unirse-msg').classList.add('error');
      break;
    default:
  }
}

// ---------------------------------------------------------------- chat de la sala (solo entre humanos)

const chat = new Chat({
  mandar: (m) => app.red?.mandar(m),
  alCambio: pintarBurbujas,
  alNuevo: (m, visible) => {
    const texto = textoMensaje(m);
    sonar('chat');
    if (app.enLinea && !$('#juego').hidden) frase(m.de, texto, 3500); // el globo sale sobre su recuadro
    else if (!visible) toast(`${m.nombre}: ${texto}`, 3500);
  },
});

/** Mensajes sin leer en los botones de chat (espera) y en la pestaña (partida). */
function pintarBurbujas() {
  const n = chat.sinLeer;
  for (const b of $$('.btn-chat .burbuja, #tab-chat .burbuja')) { b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); }
  for (const b of $$('.btn-chat, #tab-chat')) b.setAttribute('aria-label', n ? `Chat (${n} sin leer)` : 'Chat de la sala');
}

/** En la espera el chat sale si hay alguien más con quien platicar. */
function pintarBotonesChat() {
  const s = app.sala;
  const humanos = s ? s.asientos.filter((a) => a.tipo === 'humano').length + s.espectadores.length : 0;
  const ver = !!app.red && humanos > 1;
  for (const b of $$('.btn-chat')) b.hidden = !ver;
  if (!ver && !$('#chat-cajon').hidden) cerrarCajonChat();
}

function abrirCajonChat() {
  $('#chat-cajon-cuerpo').append(chat.raiz);
  $('#chat-cajon').hidden = false;
  chat.mostrar(true);
}
function cerrarCajonChat() {
  $('#chat-cajon').hidden = true;
  chat.mostrar(false);
}

/** Pestañas del panel en la partida: Bitácora o Chat (el chat solo en línea). */
function verPestana(cual) {
  const enChat = cual === 'chat' && app.enLinea;
  if (enChat) $('#chat-juego').append(chat.raiz);
  $('#bitacora').hidden = enChat;
  $('#chat-juego').hidden = !enChat;
  $('#ver-todo').hidden = enChat;
  $('#tab-bitacora').setAttribute('aria-selected', String(!enChat));
  $('#tab-chat').setAttribute('aria-selected', String(enChat));
  chat.mostrar(enChat);
}

// ---------------------------------------------------------------- en línea: pantalla del invitado

const OJO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/></svg>';
const VELOCIDAD_NOMBRE = { lenta: 'Lenta', normal: 'Normal', rapida: 'Instantánea' };

/** Resumen de las reglas que eligió el anfitrión; lo que cambió en la última versión va marcado. */
function resumenReglas(s) {
  const r = s.reglas;
  const si = (b) => (b ? 'Sí' : 'No');
  const filas = [
    ['jugadores', 'Jugadores', r.jugadores],
    ['puntos', 'Puntos para ganar', r.puntos],
    ['relojTurno', 'Reloj de turno', r.relojTurno ? `${r.relojTurno} s` : 'Sin límite'],
    ['velocidad', 'Velocidad bots', VELOCIDAD_NOMBRE[r.velocidad]],
    ['bancoLimitado', 'Banco ilimitado', si(!r.bancoLimitado), 'banco'],
    ['repartoDoble', 'Reparto en ambas casas', si(r.repartoDoble), 'doble'],
    ['mapacheAmistoso', 'Mapache amistoso', si(r.mapacheAmistoso), 'mapache'],
    ['desarrolloLibre', 'Sin límites', si(r.desarrolloLibre), 'libre'],
    ['desarrolloPorTurno', 'Desarrollo por turno', textoCartasPorTurno(r.desarrolloPorTurno ?? 1), 'cartas'],
    ['seisYOcho', '6 y 8 juntos', si(r.seisYOcho), '68'],
    ['nombrar', 'Nombrar poblados', si(r.nombrar), 'nombrar'],
    ['ordenPuntos', 'Lista por puntos', si(r.ordenPuntos), 'orden'],
  ];
  if (r.jugadores >= 5) filas.push(['especial', 'Construcción especial', si(r.especial), 'especial']);
  // armado de la isla: una sola casilla (el ojito dice quién pone qué y cómo)
  const etapas = detalleArmado(s);
  const claves = ['colocaRecursos', 'recursosVisibles', 'colocaNumeros', 'numerosVisibles', 'colocaPuertos', 'puertosVisibles'];
  const valor = etapas.every((x) => x.valor === 'Sistema') ? 'Sistema' : etapas.some((x) => x.valor.startsWith('Tú')) ? 'Te toca' : 'A mano';
  filas.push([claves, 'Armado de la isla', valor, 'armadoSala']);
  return filas.map(([k, t, v, ayuda, ancha = '']) => `<div class="rr ${ancha} ${[].concat(k).some((x) => s.cambios.includes(x)) ? 'cambio' : ''}"><span class="rt">${t}</span><b>${v}</b>${ayuda ? `<button type="button" class="ojo" data-ayuda="${ayuda}" aria-label="¿Qué hace ${t.toLowerCase()}?" title="¿Qué hace?">${OJO}</button>` : '<span class="ojo-hueco"></span>'}</div>`).join('');
}

/** Quién pone cada parte de la isla y cómo, según las reglas de la sala. */
function detalleArmado(s) {
  const r = s.reglas;
  return [['Recursos', 'colocaRecursos', 'recursosVisibles'], ['Números', 'colocaNumeros', 'numerosVisibles'], ['Puertos', 'colocaPuertos', 'puertosVisibles']]
    .map(([nom, k, kv]) => ({ nom, valor: quienColoca(s, r[k] ?? 'sistema', r[kv]) }));
}

/** Quién pone las fichas, para el resumen de reglas del invitado. */
function quienColoca(s, v, visibles) {
  if (v === 'sistema' || v == null) return 'Sistema';
  const a = s.asientos[v];
  const q = a?.pid === s.yo ? 'Tú' : a?.tipo === 'abierto' || !a ? `Asiento ${Number(v) + 1}` : a.nombre;
  return `${q} · ${visibles ? 'a la vista' : 'a ciegas'}`;
}

function pintarInvitado() {
  const s = app.sala;
  if (!s || $('#invitado').hidden) return;
  const sentado = s.asientos.find((a) => a.pid === s.yo);
  const yo = sentado || s.espectadores.find((x) => x.pid === s.yo);
  const anf = s.asientos.find((a) => a.pid === s.anfitrion) || s.espectadores.find((x) => x.pid === s.anfitrion);
  $('#inv-codigo').textContent = s.codigo;
  $('#inv-anfitrion').closest('h1').firstChild.textContent = anf?.nombre && anf.nombre !== 'Anfitrión' ? 'Sala de ' : 'Sala del ';
  $('#inv-anfitrion').textContent = anf?.nombre && anf.nombre !== 'Anfitrión' ? anf.nombre : 'anfitrión';
  const inp = $('#inv-nombre');
  if (document.activeElement !== inp) inp.value = yo?.nombre || '';
  const otros = new Set(s.asientos.filter((a) => a.tipo === 'humano' && a.pid !== s.yo).map((a) => a.color));
  $('#inv-color').innerHTML = COLORES.map((c) => `<button type="button" class="color ${c === yo?.color ? 'sel' : ''}" data-color="${c}" style="background:${COLORES_JUGADOR[c][0]}" ${otros.has(c) ? 'disabled title="Ya lo tiene otro jugador"' : ''} aria-label="${NOMBRE_COLOR[c]}"></button>`).join('');
  $('#inv-asientos').innerHTML = s.asientos.map((a) => {
    if (a.tipo === 'abierto') return '<div class="bot-fila libre"><span class="punto" style="background:transparent"></span><span class="bot-nombre">Asiento libre</span><span class="tu-rol"></span></div>';
    if (a.tipo === 'bot') return `<div class="bot-fila"><span class="punto" style="background:${COLORES_JUGADOR[a.color][0]}"></span><span class="bot-nombre">${a.nombre}</span><span class="tu-rol">${DIFICULTADES[a.dificultad]}</span></div>`;
    const est = a.anfitrion ? ['', 'Anfitrión'] : !a.conectado ? ['sin-red', 'Sin conexión'] : a.acepto ? ['acepto', 'Aceptó ✓'] : ['leyendo', 'Leyendo'];
    return `<div class="bot-fila ${a.pid === s.yo ? 'yo-fila' : ''}"><span class="punto" style="background:${COLORES_JUGADOR[a.color][0]}"></span><span class="bot-nombre">${a.nombre}${a.pid === s.yo ? ' (tú)' : ''}</span><span class="tu-rol estado-inv ${est[0]}">${est[1]}</span></div>`;
  }).join('');
  $('#inv-mirando').hidden = !!sentado;
  $('#inv-sentarme').disabled = !s.asientos.some((a) => a.tipo === 'abierto');
  $('#inv-reglas').innerHTML = resumenReglas(s);
  const acepta = $('#inv-aceptar');
  acepta.hidden = !sentado;
  acepta.disabled = !!sentado?.acepto;
  acepta.textContent = sentado?.acepto ? 'Aceptaste ✓' : s.cambios.length && s.version > 1 ? 'Acepto los cambios' : 'Acepto las reglas';
  const reloj = $('#inv-reloj');
  reloj.hidden = !sentado || sentado.acepto || !sentado.vence;
  if (!reloj.hidden) reloj.dataset.vence = sentado.vence;
  pintarEstadoInvitado();
  relojesSala();
}

function pintarEstadoInvitado() {
  const el = $('#inv-estado');
  const s = app.sala;
  if (!el || !s || $('#invitado').hidden) return;
  const sentado = s.asientos.find((a) => a.pid === s.yo);
  const mirando = s.espectadores.filter((x) => x.pid !== s.yo).map((x) => x.nombre);
  let t = app.redEstado === 'reconectando' ? 'Se cortó la conexión; reconectando…'
    : !sentado ? 'Si se libera un asiento puedes sentarte.'
      : sentado.acepto ? 'Listo. Esperando a que el anfitrión empiece la partida.'
        : 'Lee las reglas y acéptalas antes de que se acabe el tiempo.';
  if (mirando.length) t += ` Mirando: ${mirando.join(', ')}.`;
  el.textContent = t;
}

/** Cuentas regresivas de la sala (90 s para aceptar). */
function relojesSala() {
  const ahora = Date.now() + app.desfase;
  for (const el of $$('#inicio [data-vence], #invitado [data-vence]')) {
    const seg = Math.max(0, Math.ceil((Number(el.dataset.vence) - ahora) / 1000));
    if (el.classList.contains('reloj-aceptar')) {
      el.querySelector('.barra').style.width = `${(seg / (TIEMPOS_SALA.aceptar / 1000)) * 100}%`;
      el.querySelector('span').textContent = `${seg} s para aceptar`;
    } else el.textContent = `Leyendo · ${seg} s`;
  }
}

function enlazarInvitado() {
  $('#inv-salir').addEventListener('click', () => salirDeLinea(true));
  $('#inv-aceptar').addEventListener('click', () => app.red?.mandar({ t: 'aceptar', version: app.sala?.version }));
  $('#inv-sentarme').addEventListener('click', () => app.red?.mandar({ t: 'sentarse' }));
  $('#invitado').addEventListener('click', (ev) => { const b = ev.target.closest('.ojo'); if (b) ayudaRegla(b.dataset.ayuda); });
  $('#inv-color').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    app.prefs.color = b.dataset.color;
    localStorage.setItem(PREFS, JSON.stringify(app.prefs));
    app.red?.mandar({ t: 'perfil', color: b.dataset.color });
  });
  const nombre = $('#inv-nombre');
  nombre.addEventListener('change', () => {
    const n = nombre.value.trim().slice(0, 14);
    if (!n) return;
    app.prefs.nombre = n;
    localStorage.setItem(PREFS, JSON.stringify(app.prefs));
    app.red?.mandar({ t: 'perfil', nombre: n });
  });
  nombre.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') nombre.blur(); });
}

function verUnirse(si, codigo = '') {
  $('#portada-elegir').hidden = si;
  $('#portada-unirse').hidden = !si;
  if (si) {
    $('#unirse-codigo').value = codigo;
    $('#unirse-msg').textContent = 'Pídele el código al anfitrión, o abre el enlace que te mandó.';
    $('#unirse-msg').classList.remove('error');
    if (!codigo) $('#unirse-codigo').focus();
  }
}

function enlazarPortada() {
  $('#ir-anfitrion').addEventListener('click', () => mostrarPantalla('inicio'));
  $('#ir-unirse').addEventListener('click', () => verUnirse(true));
  $('#ir-tutorial').addEventListener('click', tutorial);
  $('#ver-aviso').addEventListener('click', avisoLegal);
  $('#ver-derechos').addEventListener('click', avisoLegal);
  $('#anio').textContent = new Date().getFullYear(); // el año del aviso de derechos se pone solo
  $('#unirse-volver').addEventListener('click', () => verUnirse(false));
  $('#unirse-codigo').addEventListener('input', (ev) => { ev.target.value = limpiarCodigo(ev.target.value); });
  $('#portada-unirse').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = limpiarCodigo($('#unirse-codigo').value);
    const msg = $('#unirse-msg');
    msg.classList.toggle('error', !codigoValido(c));
    if (!codigoValido(c)) { msg.textContent = 'El código tiene 5 letras o números, como K7MQ2.'; return; }
    if (!urlServidor()) {
      msg.textContent = `Sala ${c}: el servidor en línea todavía no está publicado. Por ahora puedes jugar como anfitrión contra bots.`;
      return;
    }
    app.codigoUnirse = c;
    msg.textContent = `Entrando a la sala ${c}…`;
    conectar(c);
  });
  $('#volver-sala').addEventListener('click', () => {
    const u = ultimaSala();
    if (!u) return;
    app.codigoUnirse = u.codigo;
    verUnirse(true, u.codigo);
    $('#unirse-msg').textContent = `Volviendo a la sala ${u.codigo}…`;
    conectar(u.codigo);
  });
  $('#sala-volver').addEventListener('click', () => { leerPrefsDelFormulario(); cerrarRed(true); localStorage.removeItem(ULTIMA_SALA); mostrarPantalla('portada'); });
  $('#sala-cerrar').addEventListener('click', () => { const s = salaPropia(); if (s) app.red.mandar({ t: 'cerrar', si: !s.cerrada }); });
  $('#inicio-bots').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sacar]');
    if (!b) return;
    const a = salaPropia()?.asientos.find((x) => x.pid === b.dataset.sacar);
    if (!a) return;
    const caja = abrirModal(`<h2>¿Sacar a ${a.nombre}?</h2><p>Sale de la sala y ya no puede volver a entrar a esta sala.</p><div class="botones"><button class="sec" id="s-no">Cancelar</button><button class="oro" id="s-si">Sacar</button></div>`);
    $('#modal').dataset.tipo = 'sacar';
    $('#s-no', caja).onclick = cerrarModal;
    $('#s-si', caja).onclick = () => { cerrarModal(); app.red?.mandar({ t: 'sacar', pid: a.pid }); };
  });
  $('#sala-copiar-codigo').addEventListener('click', () => copiar(codigoSala(), `Código ${codigoSala()} copiado`));
  $('#sala-copiar-enlace').addEventListener('click', () => copiar(enlaceSala(), 'Enlace copiado'));
  if (navigator.share) {
    $('#sala-compartir').hidden = false;
    $('#sala-compartir').addEventListener('click', () => {
      navigator.share({ title: 'Saguaro Hexagonal', text: `Únete a mi sala de Saguaro Hexagonal. Código: ${codigoSala()}`, url: enlaceSala() }).catch(() => {});
    });
  }
}

function enlazarInicio() {
  $('#inicio').addEventListener('click', (ev) => { const b = ev.target.closest('.ojo'); if (b) ayudaRegla(b.dataset.ayuda); });
  $('#inicio').addEventListener('change', (ev) => { if (!ev.target.matches('input, select')) return; leerPrefsDelFormulario(); if (ev.target.matches('#inicio-bots select')) pintarAsientos(); });
  $('#inicio-armado').addEventListener('click', abrirArmado);
  $('#inicio-num').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; leerPrefsDelFormulario(); app.prefs.jugadores = Number(b.dataset.n); localStorage.setItem(PREFS, JSON.stringify(app.prefs)); sincronizarSala(); pintarInicio(); });
  $('#inicio-color').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; leerPrefsDelFormulario(); app.prefs.color = b.dataset.color; localStorage.setItem(PREFS, JSON.stringify(app.prefs)); sincronizarSala(); pintarInicio(); });
  $('#jugar').addEventListener('click', () => {
    leerPrefsDelFormulario();
    const amigos = amigosSentados();
    const faltan = amigos.filter((a) => !a.acepto).map((a) => a.nombre);
    if (faltan.length) return toast(`Falta que acepte${faltan.length > 1 ? 'n' : ''} las reglas: ${faltan.join(', ')}`, 3500);
    const arrancar = () => {
      pantallaCompleta();
      // con amigos sentados la partida la lleva el servidor; si no, se juega aquí contra bots
      if (amigos.length) return app.red.mandar({ t: 'iniciar' });
      cerrarRed(true);
      localStorage.removeItem(ULTIMA_SALA);
      nuevaPartida();
    };
    const p = app.prefs;
    // con piezas normales casi nadie pasa de 12 o 13 puntos: avisar antes de que la partida se atore
    if (p.puntos > META_SEGURA && !p.desarrolloLibre) {
      const caja = abrirModal(`<h2>Meta de ${p.puntos} puntos</h2><p>Con las piezas normales (5 poblados y 4 ciudades) y el mazo de siempre, casi nadie pasa de ${META_SEGURA} puntos: la partida se puede atorar sin que nadie gane.</p><p class="nota">Si nadie suma en ${CONFIG_DEFECTO.rondasEstancamiento} rondas, gana quien vaya arriba.</p><div class="botones"><button class="sec" id="m-asi">Jugar así</button><button class="oro" id="m-libre">Prender Sin límites</button></div>`);
      $('#modal').dataset.tipo = 'meta';
      $('#m-asi', caja).onclick = () => { cerrarModal(); arrancar(); };
      $('#m-libre', caja).onclick = () => { cerrarModal(); $('#inicio-libre').checked = true; leerPrefsDelFormulario(); arrancar(); };
      return;
    }
    arrancar();
  });
  $('#continuar').addEventListener('click', () => { const g = leerGuardado(); if (!g) return; pantallaCompleta(); app.e = g.e; app.yo = g.yo; app.prefs.velocidad = g.velocidad || app.prefs.velocidad; cronoNuevo(g.crono); empezarJuego(false); });
}

function pantallaCompleta() {
  // Android: pantalla completa y horizontal fijo. En iPhone no se puede: queda el aviso de girar.
  const el = document.documentElement;
  if (!matchMedia('(pointer: coarse)').matches || !el.requestFullscreen) return;
  el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

function nuevaPartida() {
  const p = app.prefs;
  const libres = COLORES.filter((c) => c !== p.color);
  const jugadores = [{ id: 'j1', nombre: p.nombre, color: p.color, tipo: 'humano' }];
  for (let i = 0; i < p.jugadores - 1; i++) jugadores.push({ id: `j${i + 2}`, nombre: `Bot ${NOMBRE_COLOR[libres[i]]}`, color: libres[i], tipo: 'bot', dificultad: NIVELES.includes(p.dificultades[i]) ? p.dificultades[i] : 'medio' });
  app.e = crearPartida({
    jugadores,
    semilla: Math.floor(Math.random() * 2 ** 31),
    config: { puntosParaGanar: p.puntos, mapacheAmistoso: p.mapacheAmistoso, bancoLimitado: p.bancoLimitado, seisYOchoJuntos: p.seisYOcho, construccionEspecial: p.especial, repartoDoble: p.repartoDoble !== false, desarrolloPorTurno: cartasPorTurno(p.desarrolloPorTurno), ...(p.desarrolloLibre ? DESARROLLO_LIBRE : {}),
      colocaRecursos: jugadorQueColoca(colocaValido(p.colocaRecursos)), recursosVisibles: !!p.recursosVisibles,
      colocaNumeros: jugadorQueColoca(colocaValido(p.colocaNumeros)), numerosVisibles: !!p.numerosVisibles,
      colocaPuertos: jugadorQueColoca(colocaValido(p.colocaPuertos)), puertosVisibles: !!p.puertosVisibles },
  });
  app.yo = 'j1';
  cronoNuevo();
  empezarJuego(true);
}

function empezarJuego(mostrarSorteo) {
  pararFestejo(); app.porFestejar = false;
  $('#inicio').hidden = true;
  $('#portada').hidden = true;
  $('#invitado').hidden = true;
  $('#juego').hidden = false;
  app.modo = null; app.elegido = null; app.ocupado = false; app.verTodo = false;
  // quien ya estaba a 1 punto al volver a una partida guardada no vuelve a sonar
  try { const v = vista(); app.casi = new Set(app.e.orden.filter((id) => puntos(v, id, { incluirOcultos: id === app.yo }) >= app.e.config.puntosParaGanar - 1)); } catch { app.casi = null; }
  if (!app.enLinea) app.auto = false;
  cerrarCajonChat();
  $('#tab-chat').hidden = !app.enLinea;
  verPestana('bitacora');
  cancelarProgramado();
  const f = dibujarFondo(app.e, { arte: 'arte' });
  app.base = f.viewBox.slice();
  app.vb = f.viewBox.slice();
  app.pos = posiciones(app.e);
  $('#capa-fondo').innerHTML = f.svg;
  app.fondoClave = claveFondo(app.e);
  app.inicioEspiral = null;
  aplicarViewBox();
  if (!app.dados) app.dados = crearDados($('#charola-dados'));
  app.dados.mostrar(app.e.dados || [3, 4]);
  pintar();
  tickCrono();
  if (mostrarSorteo) sorteo(); else avanzar();
}

// ---------------------------------------------------------------- guardado

function guardar() {
  if (app.enLinea) return; // en línea la partida la guarda el servidor
  try { localStorage.setItem(GUARDADO, JSON.stringify({ e: app.e, yo: app.yo, velocidad: app.prefs.velocidad, crono: app.crono && { fecha: app.crono.fecha, jugado: cronoMs() } })); } catch { /* sin espacio: se sigue jugando */ }
}
// ---------------------------------------------------------------- cronómetro y fecha de la partida (solo información)

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`; };
function duracion(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), dos = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`;
}
/** Contra bots cuenta solo el tiempo con la partida a la vista (si la dejas y la continúas otro día, no suma la espera). */
function cronoNuevo(g) { app.crono = { fecha: g?.fecha || Date.now(), jugado: g?.jugado || 0, desde: null }; }
/** En línea cuenta desde que el servidor empezó la partida hasta que termina. */
function cronoEnLinea(m) {
  const ahora = Date.now() + app.desfase, c = app.crono;
  const misma = c && c.n === m.n && c.empezo != null;
  app.crono = { n: m.n, empezo: m.empezo || (misma ? c.empezo : ahora), termino: m.termino || (misma ? c.termino : null) };
}
function cronoMs() {
  const c = app.crono;
  if (!c) return 0;
  if (c.empezo != null) return Math.max(0, (c.termino ?? Date.now() + app.desfase) - c.empezo);
  return c.jugado + (c.desde ? Date.now() - c.desde : 0);
}
function tickCrono() {
  const c = app.crono;
  if (!c || !app.e) return;
  if (c.empezo != null) { if (app.e.fase === 'fin' && !c.termino) c.termino = Date.now() + app.desfase; }
  else {
    const corre = !$('#juego').hidden && app.e.fase !== 'fin' && !document.hidden;
    if (corre && !c.desde) c.desde = Date.now();
    else if (!corre && c.desde) { c.jugado += Date.now() - c.desde; c.desde = null; }
  }
  const t = duracion(cronoMs()), f = fechaCorta(c.fecha ?? c.empezo);
  if ($('#crono-t').textContent !== t) $('#crono-t').textContent = t;
  if ($('#crono-f').textContent !== f) $('#crono-f').textContent = f;
  $('#crono').title = `${app.enLinea ? 'Tiempo desde que empezó la partida' : 'Tiempo jugado en esta partida'}: ${t} · fecha: ${f}`;
}

function leerGuardado() {
  try { const g = JSON.parse(localStorage.getItem(GUARDADO) || 'null'); return g?.e && g.e.fase !== 'fin' ? g : null; } catch { return null; }
}

// ---------------------------------------------------------------- ciclo de juego

const vista = () => vistaPara(app.e, app.yo);
// las jugadas legales se calculan una vez por estado (en el armado a la vista revisarlas cuesta)
let memoLegales = { e: null, yo: null, l: [] };
const legales = () => {
  if (!app.yo || !app.e) return [];
  if (memoLegales.e !== app.e || memoLegales.yo !== app.yo) memoLegales = { e: app.e, yo: app.yo, l: accionesLegales(app.e, app.yo) };
  return memoLegales.l;
};
const esBot = (id) => jugadorPorId(app.e, id)?.tipo === 'bot';
/** Quién juega solo: los bots y, en modo automático, también el humano. */
const juegaSolo = (id) => esBot(id) || (app.auto && id === app.yo);
const nombre = (id) => (id === app.yo ? 'Tú' : jugadorPorId(app.e, id)?.nombre || '');
const vel = () => VELOCIDAD[app.prefs.velocidad] || VELOCIDAD.normal;

function cancelarProgramado() { clearTimeout(app.programado); app.programado = null; }

/** Decide quién actúa ahora y, si es un bot, lo pone a pensar. */
function avanzar() {
  cancelarProgramado();
  guardar();
  pintar();
  const e = app.e;
  if (e.fase === 'fin') return victoria();
  if (app.enLinea) return; // en línea los bots y los relojes los lleva el servidor
  if (app.ocupado || $('#sorteo:not([hidden])')) return;
  relojArmadoLocal();
  if (modalAbierto('tutorial')) return; // contra bots la partida espera mientras lees; sigue al cerrarlo
  // la oferta la llevan sus propios relojes; si la hizo un bot, decide cuando ya contestaron todos
  if (e.fase === 'principal' && e.comercio && (!juegaSolo(e.comercio.de) || Object.values(e.comercio.respuestas).includes('pendiente'))) return;
  const quien = quienesActuan(e);
  const bots = quien.filter(juegaSolo);
  if (!bots.length) return; // le toca al humano
  const id = bots[0];
  const version = e.version;
  app.programado = setTimeout(async () => {
    const r = await pedirJugada(id);
    if (app.e.version !== version || !juegaSolo(id)) return; // el estado cambió mientras pensaba
    jugarBot(id, r.accion);
  }, e.fase === 'descartar' ? 250 : e.fase === 'robarCarta' ? Math.max(1000, vel().paso) : vel().paso);
}

/** Armado a mano contra bots: 20 s para empezar la espiral y 10 s por ficha; si no, el sistema pone una al azar. */
function relojArmadoLocal() {
  const e = app.e;
  if (app.enLinea || e?.fase !== 'armado' || juegaSolo(e.armado.coloca)) {
    if (app.relojArmado) { clearTimeout(app.relojArmado.t); app.relojArmado = null; }
    return;
  }
  if (app.relojArmado?.version === e.version) return;
  clearTimeout(app.relojArmado?.t);
  const version = e.version;
  const ms = e.armado.orden ? TIEMPOS_SALA.armadoFicha : TIEMPOS_SALA.armadoInicio;
  app.relojArmado = {
    version, vence: Date.now() + ms,
    t: setTimeout(() => {
      app.relojArmado = null;
      if (!app.e || app.e.version !== version || app.e.fase !== 'armado' || $('#juego').hidden) return;
      app.inicioEspiral = null;
      ejecutar(app.e.armado.coloca, { tipo: 'colocarAuto' });
    }, ms),
  };
}

function jugarBot(id, accion) {
  const e = app.e;
  if (app.jugadasBot.turno !== e.turno) app.jugadasBot = { turno: e.turno, n: 0 };
  // seguro: un bot que da vueltas en su turno termina
  if (++app.jugadasBot.n > MAX_JUGADAS_BOT_POR_TURNO && id === jugadorEnTurno(e) && e.fase === 'principal') accion = { tipo: 'terminarTurno' };
  if (!accion) {
    const l = accionesLegales(e, id);
    accion = l.find((a) => ['terminarTurno', 'pasar', 'tirarDados'].includes(a.tipo)) || l[0];
  }
  if (!accion) return;
  ejecutar(id, accion);
}

/** Aplica una jugada de cualquiera y anima lo que pasó. */
async function ejecutar(id, accion) {
  let r;
  try {
    r = aplicar(app.e, id, accion);
  } catch (err) {
    if (err instanceof ErrorDeJugada) {
      if (id === app.yo && !app.auto) aviso(err.message, 'error');
      else { // un bot eligió mal: que juegue cualquier cosa legal para no trabar la partida
        const l = accionesLegales(app.e, id);
        const otra = l.find((a) => ['terminarTurno', 'pasar'].includes(a.tipo)) || l[0];
        if (otra && JSON.stringify(otra) !== JSON.stringify(accion)) return ejecutar(id, otra);
      }
      return avanzar();
    }
    throw err;
  }
  const antes = app.e;
  app.e = r.estado;
  const vistos = vistaPara(app.e, app.yo).bitacora;
  // ojo: slice(-0) daría toda la bitácora (apuntar o acomodar cartas no deja eventos)
  await mostrarEventos(vistos.slice(vistos.length - r.eventos.length), accion, antes);
  avanzar();
}

/** El sonido de cada cosa que pasa: construir y las cartas suenan para todos; lo demás, solo si te toca a ti. */
function sonidoEvento(ev) {
  const yo = app.yo, d = ev.datos || {};
  switch (ev.tipo) {
    case 'construir': return sonar(d.tipo === 'camino' ? 'camino' : d.tipo === 'ciudad' ? 'ciudad' : 'poblado');
    case 'colocacionInicial':
      sonar('poblado');
      if (ev.jugador === yo && d.recibe) setTimeout(() => sonar('recibir', Object.values(d.recibe).reduce((x, y) => x + y, 0)), 450);
      return;
    case 'compraDesarrollo': return sonar('carta');
    case 'jugarDesarrollo':
      if (d.carta === 'embargo') return; // suena con su propio evento
      if (d.carta === 'perroGuardian') { sello(ev.jugador, '🐕', 'Perro guardián'); return sonar('ladrido'); }
      if (d.carta === 'obraPublica') { sello(ev.jugador, '🔨', 'Obra pública'); return sonar('obra'); }
      if (d.carta === 'tesoro') {
        sello(ev.jugador, '💰', 'Tesoro');
        sonar('cofre');
        if (ev.jugador === yo) setTimeout(() => sonar('recibir', 2), 900);
        return;
      }
      return sonar('carta');
    case 'embargo':
      sello(ev.jugador, '⚖️', `Embargo de ${NOMBRE_RECURSO[d.recurso].toLowerCase()}`);
      for (const id of app.e.orden) if (id !== ev.jugador) destellar(id, null);
      destellar(null, ev.jugador);
      return sonar('embargo', ev.jugador === yo);
    case 'produccion': {
      const mio = d.recibido?.[yo];
      const n = mio ? Object.values(mio).reduce((a, b) => a + b, 0) : 0;
      return n && sonar('recibir', n);
    }
    case 'robo': return ev.datos.victima === yo ? sonar('pierdes') : ev.jugador === yo ? sonar('ganas') : null;
    case 'descarte':
      sello(ev.jugador, `−${d.cantidad}`, 'Descartó', 'menos');
      return sonar('descarte', d.cantidad, ev.jugador === yo);
    case 'oferta': return ev.jugador !== yo && (d.para || []).includes(yo) && sonar('oferta');
    case 'contraoferta': return d.para === yo && sonar('oferta');
    case 'trato': return (ev.jugador === yo || d.con === yo) && sonar('trato');
    case 'jauria': case 'granCamino': {
      const premio = ev.tipo === 'jauria' ? 'La jauría' : 'Gran camino';
      if (d.a) sello(d.a, '🏆', premio);
      if (d.de && d.de !== d.a) sello(d.de, '🐺', `Perdió ${premio}`, 'menos');
      if (d.a === yo) return sonar('premio');
      if (d.de === yo) return sonar('aullido');
      return;
    }
    case 'victoria':
      app.porFestejar = true; // el letrero y los fuegos salen al abrir los resultados
      return sonar(ev.jugador === yo ? 'victoria' : 'derrota');
  }
}

/** Anima lo que pasó (dados, producción, robos, avisos). Los eventos ya vienen filtrados con la vista del humano. */
async function mostrarEventos(vistos, accion = null, antes = null) {
  const yo = app.yo;
  // ¿la oferta que se cerró o se retiró también era para mí? (para avisarme qué pasó)
  const eraParaMi = antes?.comercio?.respuestas[yo] != null;
  for (const ev of vistos) {
    if (ev.tipo === 'dados') {
      app.ocupado = true;
      pintar();
      sonar('dados', vel().dados);
      await app.dados.tirar(ev.datos.dados, vel().dados);
      app.ocupado = false;
      if (ev.datos.suma === 7) { brincaMapache(); sonar('mapache'); }
      else brillarNumero(ev.datos.suma);
    }
    if (ev.tipo === 'produccion') for (const [jid, c] of Object.entries(ev.datos.recibido || {})) ganancia(jid, c);
    if (ev.tipo === 'colocacionInicial' && ev.datos.recibe) ganancia(ev.jugador, ev.datos.recibe);
    sonidoEvento(ev);
    if (ev.tipo === 'robo') {
      const r = ev.datos.recurso; // solo lo ve quien roba y a quien le roban
      destellar(ev.datos.victima, ev.jugador);
      const enVentana = ev.datos.posicion != null && app.roboUltimo && modalAbierto('roboCartas') && !app.auto && (ev.jugador === yo || ev.datos.victima === yo);
      if (enVentana) revelarRobo(ev);
      else if (ev.datos.victima === yo) avisoRobo(`${nombre(ev.jugador)} te robó 1 ${NOMBRE_RECURSO[r].toLowerCase()}`, r, 'pierdes');
      else if (ev.jugador === yo) avisoRobo(`Le robaste 1 ${NOMBRE_RECURSO[r].toLowerCase()} a ${nombre(ev.datos.victima)}`, r, 'ganas');
      else aviso(`${nombre(ev.jugador)} le robó una carta a ${nombre(ev.datos.victima)}`);
    }
    if (ev.tipo === 'descarte') destellar(ev.jugador, null);
    if (ev.tipo === 'fichaColocada' && ev.datos.auto && ev.jugador === yo) aviso('Se acabó el tiempo: el sistema puso la ficha');
    if (ev.tipo === 'respuestaOferta' && ev.jugador !== yo) frase(ev.jugador, ev.datos.acepta ? FRASES.trato : ev.datos.noTengo ? FRASES.noTengo : FRASES.niLoco);
    if (ev.tipo === 'contraoferta' && ev.jugador !== yo) frase(ev.jugador, FRASES.contra);
    if (ev.tipo === 'tratoDeclinado' && ev.jugador !== yo) frase(ev.jugador, FRASES.noTengo);
    if (ev.tipo === 'trato' && esBot(ev.datos.con)) frase(ev.datos.con, FRASES.gracias);
    if (ev.tipo === 'trato' && ev.datos.con === yo) aviso(`Cerraste trato con ${nombre(ev.jugador)}`);
    else if (ev.tipo === 'trato' && ev.jugador !== yo && eraParaMi && !app.auto) aviso(`${nombre(ev.jugador)} cerró trato con ${nombre(ev.datos.con)}`);
    if (ev.tipo === 'ofertaCancelada' && ev.jugador !== yo && eraParaMi && !app.auto) aviso(`${nombre(ev.jugador)} retiró su oferta`);
    if (ev.tipo === 'oferta' && ev.jugador !== yo && esBot(ev.jugador)) {
      const pide = RECURSOS.filter((r) => ev.datos.pide[r]);
      frase(ev.jugador, `¿Tienen ${pide.map((r) => NOMBRE_RECURSO[r].toLowerCase()).join(' y ')}?`);
    }
    if (ev.tipo === 'embargo' && ev.jugador !== yo) aviso(`${nombre(ev.jugador)} jugó Embargo de ${NOMBRE_RECURSO[ev.datos.recurso].toLowerCase()}`);
    if (ev.tipo === 'granCamino' && ev.datos.a) aviso(`${nombre(ev.datos.a)} ${ev.datos.a === yo ? 'ganaste' : 'ganó'} el Gran camino`);
    if (ev.tipo === 'avisoEstancamiento') avisoRobo(`${ev.datos.rondas} rondas sin que nadie sume. Si siguen así ${ev.datos.faltan} más, gana quien vaya arriba.`, null, 'alerta');
    if (ev.tipo === 'jauria') aviso(`${nombre(ev.datos.a)} ${ev.datos.a === yo ? 'ganaste' : 'ganó'} La jauría`);
  }
  revisarCasi();
  // te toca: aviso con sonido cuando el turno llega a ti
  if (vistos.some((ev) => ev.tipo === 'finTurno') && app.e.fase === 'tirar' && jugadorEnTurno(app.e) === yo && !app.auto) sonar('turno');
  // el modo de construir sigue mientras se pueda; se limpia si ya no aplica
  if (app.modo && !resaltado().total) app.modo = null;
  if (app.e.fase !== 'colocacion' || accion?.tipo === 'colocarInicial' || vistos.some((ev) => ev.tipo === 'colocacionInicial' && ev.jugador === yo)) app.elegido = null;
  if (app.enLinea) relojOfertaEnLinea();
  else if (app.e.fase === 'principal' && app.e.comercio && !app.oferta) iniciarRelojOferta();
  else if (app.oferta && (app.e.comercio?.contraofertas || 0) > app.oferta.contras) {
    // cada contraoferta le suma 15 s a la oferta (sin quedar más de 60 s)
    app.oferta.contras = app.e.comercio.contraofertas;
    app.oferta.vence = venceTrasContra(app.oferta.vence, Date.now());
  }
  if (!app.e.comercio) detenerRelojOferta();
}

const jugar = (accion) => {
  if (app.ocupado || app.auto) return;
  if (app.enLinea) return app.red?.jugada(accion);
  ejecutar(app.yo, accion);
};

// ---------------------------------------------------------------- partida en línea

/** Llega la vista de la partida desde el servidor (completa al entrar o volver; si no, lo nuevo). */
async function recibirPartida(m) {
  // revancha: llega otra partida (otro número) mientras se ve la anterior
  const otra = app.partidaN != null && m.n != null && m.n !== app.partidaN;
  const enJuego = app.enLinea && !$('#juego').hidden && app.e && !otra;
  if (otra && !m.completa) { app.red?.mandar({ t: 'refrescar' }); return; }
  app.partidaN = m.n;
  const nuevo = unirVista(enJuego ? app.e : null, m);
  if (!nuevo) { app.red?.mandar({ t: 'refrescar' }); return; }
  app.relojes = m.relojes;
  app.desfase = m.ahora - Date.now();
  cronoEnLinea(m);
  app.autoServ = m.auto || {};
  app.niveles = m.niveles || {};
  app.cambiosNivel = m.cambiosNivel || {};
  app.cambiadosRonda = m.cambiadosRonda || [];
  app.conectados = m.conectados || {};
  app.soyAnfitrion = !!m.soyAnfitrion;
  app.yo = m.yo;
  app.auto = !!(m.yo && app.autoServ[m.yo]);
  if (!enJuego) {
    // empieza la partida (o se vuelve a ella): se dibuja el tablero
    app.enLinea = true;
    app.e = nuevo;
    cerrarModal();
    const clave = `${app.sala?.codigo}:${m.n || 1}`;
    const recien = (nuevo.fase === 'armado' || (nuevo.fase === 'colocacion' && !Object.keys(nuevo.edificios).length)) && m.completa && !app.vioSorteo?.[clave];
    if (recien) (app.vioSorteo ||= {})[clave] = true;
    empezarJuego(recien);
    relojOfertaEnLinea();
    return;
  }
  if (m.completa) { app.e = nuevo; relojOfertaEnLinea(); avanzar(); return; }
  app.e = nuevo;
  await mostrarEventos(m.nuevos);
  if (app.modo && !resaltado().total) app.modo = null;
  avanzar();
}

/** El reloj de la oferta en línea lo lleva el servidor; aquí solo se muestra. */
function relojOfertaEnLinea() {
  const e = app.e;
  if (!e?.comercio || !app.relojes?.oferta) { app.oferta = null; return; }
  app.oferta = { vence: app.relojes.oferta - app.desfase, reloj: null, respuestas: [] };
  if (e.comercio.de === app.yo && !app.auto) {
    pestanaComercio = 'jug';
    if (!modalAbierto('comercio')) abrirComercio(); else pintarComercio();
  }
}

/** Segundos que le quedan a un jugador para actuar (reloj de turno en línea). */
function segundosDe(id) {
  const v = app.enLinea && app.relojes?.plazos?.[id];
  return v ? Math.max(0, Math.ceil((v - app.desfase - Date.now()) / 1000)) : null;
}
/** Segundos que le quedan a quien arma la isla para poner la ficha. */
function segundosArmado() {
  const v = app.enLinea ? app.relojes?.armado && app.relojes.armado - app.desfase : app.relojArmado?.vence;
  return v ? Math.max(0, Math.ceil((v - Date.now()) / 1000)) : null;
}
const formatoReloj = (seg) => `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;

/** ¿Quien ofreció me dijo "No tengo" en la oferta abierta? */
function declinoConmigo(e) {
  for (let i = e.bitacora.length - 1; i >= 0; i--) {
    const ev = e.bitacora[i];
    if (ev.tipo === 'oferta') return false;
    if (ev.tipo === 'tratoDeclinado' && ev.datos.con === app.yo) return true;
  }
  return false;
}

/** Oferta que te hicieron (en línea o un bot): Trato hecho, Ni loco o Contraoferta. */
function ofertaRecibida() {
  const e = app.e, c = e.comercio;
  const mia = c && c.respuestas[app.yo] != null && !app.auto;
  if (!mia) { app.contra = null; app.ofertaOculta = null; pintarBotonOferta(); if (modalAbierto('ofertaRecibida')) cerrarModal(); return; }
  const j = jugadorPorId(e, app.yo);
  const alcanza = RECURSOS.every((r) => j.recursos[r] >= (c.pide[r] || 0));
  const resp = c.respuestas[app.yo];
  const idOferta = `${e.turno}:${e.ofertasTurno}`;
  if (app.contra && (app.contra.id !== idOferta || resp !== 'pendiente')) app.contra = null;
  // la cerraste con la ✕: sigue vigente en el botón del panel hasta que cambie tu respuesta
  if (app.ofertaOculta && app.ofertaOculta !== claveOculta()) app.ofertaOculta = null;
  pintarBotonOferta();
  if (app.ofertaOculta) return;
  const ct = app.contra;
  const clave = JSON.stringify([c, alcanza, ct]);
  if (modalAbierto('ofertaRecibida') && $('#modal-caja').dataset.clave === clave) return pintarRelojRecibida();
  if (!$('#modal').hidden && !modalAbierto('ofertaRecibida')) return; // no tapar otra ventana (p. ej. descartar)
  const reloj = '<div class="reloj"><div class="barra"></div><span></span></div>';
  let html;
  if (ct) {
    // armar la contraoferta: empieza con la oferta volteada (lo que te piden lo das, lo que te dan lo pides)
    const totalDa = RECURSOS.reduce((s2, r) => s2 + ct.da[r], 0), totalPide = RECURSOS.reduce((s2, r) => s2 + ct.pide[r], 0);
    const igual = RECURSOS.every((r) => ct.da[r] === c.pide[r] && ct.pide[r] === c.da[r]);
    const ok = totalDa && totalPide && !igual && RECURSOS.every((r) => ct.da[r] <= j.recursos[r]);
    html = `<h2>Contraoferta a ${nombre(c.de)}</h2>
      <div class="oferta-res su-oferta"><span>Su oferta: te da</span>${costo(c.da)}<span>te pide</span>${costo(c.pide)}</div>
      <div class="trato dos"><div class="col"><div class="sub">Doy</div>${selectorCantidades('cda', ct.da, j.recursos, Object.fromEntries(RECURSOS.map((r) => [r, `tienes ${j.recursos[r]}`])))}</div>
      <div class="col"><div class="sub">Pido</div>${selectorCantidades('cpide', ct.pide, Object.fromEntries(RECURSOS.map((r) => [r, 9])))}</div></div>
      ${reloj}
      <div class="botones"><button class="sec" id="or-volver">Volver</button><button class="sec" id="or-nt">${FRASES.noTengo}</button><button class="oro" id="or-mandar" ${ok ? '' : 'disabled'}>${igual ? 'Es la misma oferta' : 'Mandar contraoferta'}</button></div>`;
  } else {
    const tuya = resp === 'contra' ? c.contras[app.yo] : null;
    const nota = resp === 'acepta' ? `Aceptaste. Espera a que ${nombre(c.de)} cierre el trato.`
      : tuya ? `<span class="oferta-res su-oferta"><span>Tu contraoferta: das</span>${costo(tuya.pide)}<span>por</span>${costo(tuya.da)}</span>Espera a ver si ${nombre(c.de)} la cierra.`
      : declinoConmigo(e) ? `${nombre(c.de)} te dijo: ${FRASES.noTengo}.` : 'Le dijiste que no.';
    html = `<h2>${nombre(c.de)} te ofrece un trato</h2>
      <div class="oferta"><div class="oferta-res"><span>Te da</span>${costo(c.da)}<span>Te pide</span>${costo(c.pide)}</div>
      ${reloj}
      ${resp === 'pendiente' ? `<div class="botones"><button class="sec" id="or-no">${FRASES.niLoco}</button><button class="sec" id="or-nt">${FRASES.noTengo}</button><button class="sec" id="or-contra">${FRASES.contra}</button><button class="oro" id="or-si" ${alcanza ? '' : 'disabled'}>${FRASES.trato}</button></div>`
        : `<p class="nota">${nota}</p>`}</div>`;
  }
  const caja = abrirModal(html, { cerrable: true, clase: ct ? 'ancho' : '' });
  $('#modal').dataset.tipo = 'ofertaRecibida';
  caja.dataset.clave = clave;
  const si = $('#or-si', caja), no = $('#or-no', caja), nt = $('#or-nt', caja), contra = $('#or-contra', caja);
  // "No tengo" sale siempre (Rizo): es un no, tengas o no las cartas
  if (si) si.onclick = () => jugar({ tipo: 'responderOferta', acepta: true });
  if (nt) nt.onclick = () => jugar({ tipo: 'responderOferta', acepta: false, noTengo: true });
  if (no) no.onclick = () => jugar({ tipo: 'responderOferta', acepta: false });
  if (contra) contra.onclick = () => { app.contra = { id: idOferta, da: { ...vacio(), ...c.pide }, pide: { ...vacio(), ...c.da } }; ofertaRecibida(); };
  if (ct) {
    const cambiar = (lado, r, d) => {
      const otro = lado === 'da' ? 'pide' : 'da';
      app.contra = { ...ct, [lado]: { ...ct[lado], [r]: ct[lado][r] + d }, [otro]: d > 0 ? { ...ct[otro], [r]: 0 } : ct[otro] };
      ofertaRecibida();
    };
    for (const [sel, lado] of [['cda', 'da'], ['cpide', 'pide']]) {
      $$(`[data-sel="${sel}"] .fila-sel`, caja).forEach((f) => {
        f.querySelector('.menos').onclick = () => cambiar(lado, f.dataset.r, -1);
        f.querySelector('.mas').onclick = () => cambiar(lado, f.dataset.r, 1);
      });
    }
    $('#or-volver', caja).onclick = () => { app.contra = null; ofertaRecibida(); };
    $('#or-mandar', caja).onclick = () => jugar({ tipo: 'responderOferta', contra: { da: { ...ct.da }, pide: { ...ct.pide } } });
  }
  pintarRelojRecibida();
}
/** Identifica la oferta recibida y tu respuesta: si cualquiera cambia, la ventana vuelve a salir. */
const claveOculta = () => `${app.e.turno}:${app.e.ofertasTurno}:${app.e.comercio.respuestas[app.yo]}`;
/** Botón en el panel (en lugar de la indicación) para volver a ver la oferta que cerraste, con lo que le queda de tiempo. */
function pintarBotonOferta() {
  const b = $('#ver-oferta'), c = app.e.comercio;
  b.hidden = !app.ofertaOculta || c.respuestas[app.yo] === 'rechaza';
  if (b.hidden) return;
  const seg = app.oferta ? Math.max(0, Math.ceil((app.oferta.vence - Date.now()) / 1000)) : null;
  const t = seg == null ? '' : `${seg} s`;
  b.title = `Ver la oferta de ${nombre(c.de)}`;
  if ($('b', b).textContent !== t) $('b', b).textContent = t;
}
function pintarRelojRecibida() {
  if (!modalAbierto('ofertaRecibida') || !app.oferta) return;
  const seg = Math.max(0, Math.ceil((app.oferta.vence - Date.now()) / 1000));
  const caja = $('#modal-caja');
  const b = $('.reloj .barra', caja), t = $('.reloj span', caja);
  if (b) b.style.width = `${Math.min(1, seg / RELOJ_OFERTA) * 100}%`;
  if (t && t.textContent !== `${seg} s`) t.textContent = `${seg} s`;
}

/** Cada cuarto de segundo: relojes de la sala, de la oferta y del turno. */
function tickPantalla() {
  if (!$('#inicio').hidden || !$('#invitado').hidden) relojesSala();
  if (!app.e || $('#juego').hidden) return;
  if (!app.enLinea && app.e.fase !== 'armado') return;
  // la oferta recibida sale en cuanto se cierra otra ventana que la tapaba
  if (app.oferta) { pintarOferta(); if (app.yo) ofertaRecibida(); }
  // tic-tac los últimos 10 s de tu reloj de turno (en línea)
  const quedan = app.enLinea && app.yo && !app.auto ? segundosDe(app.yo) : null;
  if (quedan != null && quedan > 0 && quedan <= 10 && quedan !== app.ultimoTic) sonar('tic');
  app.ultimoTic = quedan;
  const ind = $('#indicacion');
  const txt = textoIndicacion();
  if (ind.textContent !== txt) ind.textContent = txt;
}

/** Enciende o apaga el modo automático (el bot Medio juega por ti). */
function ponerAuto(si) {
  if (app.enLinea) { // el bot que juega por ti corre en el servidor
    if (!app.yo) return;
    app.modo = null; app.elegido = null;
    if (si && ['descarte', 'robo', 'roboCartas', 'carta', 'comercio', 'nombre', 'ofertaRecibida'].includes($('#modal').dataset.tipo) && !$('#modal').hidden) cerrarModal();
    app.red?.mandar({ t: 'auto', si });
    aviso(si ? 'Modo automático: el bot Medio juega por ti' : 'Retomaste el control');
    return;
  }
  app.auto = si;
  app.modo = null; app.elegido = null;
  if (si && ['descarte', 'robo', 'roboCartas', 'carta', 'comercio', 'nombre'].includes($('#modal').dataset.tipo) && !$('#modal').hidden) cerrarModal();
  aviso(si ? 'Modo automático: el bot Medio juega por ti' : 'Retomaste el control');
  avanzar();
}

// ---------------------------------------------------------------- qué puede tocar el humano

/** Lugares del tablero que el humano puede tocar ahora. */
function resaltado() {
  const e = app.e;
  const out = { vertices: [], aristas: [], hexes: [], puertos: [], total: 0 };
  if (app.ocupado || app.auto || e.fase === 'fin') return out;
  const l = legales();
  if (e.fase === 'armado' && l.length) {
    // espiral: cualquier ficha de la orilla (puertos: cualquier muelle); a ciegas, el lugar que sigue
    // (a la vista se elige la ficha abajo)
    const lista = e.armado.etapa === 'puertos' ? out.puertos : out.hexes;
    if (!e.armado.orden) lista.push(...new Set(l.map((a) => a.hex || a.puerto)));
    else if (!e.armado.visibles) lista.push(e.armado.orden[e.armado.paso]);
  } else if (e.fase === 'colocacion' && l.length) {
    if (app.elegido && !l.some((a) => a.vertice === app.elegido)) app.elegido = null;
    if (!app.elegido) out.vertices = [...new Set(l.map((a) => a.vertice))];
    else out.aristas = l.filter((a) => a.vertice === app.elegido).map((a) => a.arista);
  } else if (e.fase === 'mapache' && l.length) out.hexes = l.map((a) => a.hex);
  else if (e.fase === 'caminosGratis' && l.length) out.aristas = l.map((a) => a.id);
  else if (app.modo) {
    const c = l.filter((a) => a.tipo === 'construir' && a.que === app.modo.tipo);
    if (app.modo.tipo === 'camino') out.aristas = c.map((a) => a.id);
    else out.vertices = c.map((a) => a.id);
  }
  out.total = out.vertices.length + out.aristas.length + out.hexes.length + out.puertos.length;
  return out;
}

function tocarTablero(x, y) {
  const r = resaltado();
  if (!r.total) return;
  const cerca = (lista, mapa, max) => {
    let mejor = null, d = max;
    for (const id of lista) { const p = mapa[id]; const dd = Math.hypot(p.x - x, p.y - y); if (dd < d) { d = dd; mejor = id; } }
    return mejor;
  };
  // distancia máxima: generosa para dedos en el celular
  const max = Math.max(38, 22 * unidadesPorPx());
  const e = app.e;
  if (r.puertos.length) {
    const pu = cerca(r.puertos, app.pos.puertos, 70);
    if (!pu) return;
    if (!e.armado.orden) { app.inicioEspiral = pu; pintar(); return; } // falta el sentido (abajo)
    return jugar({ tipo: 'colocarFicha' });
  }
  if (r.hexes.length) {
    const h = cerca(r.hexes, app.pos.hexes, 95);
    if (!h) return;
    if (e.fase === 'armado') {
      if (!e.armado.orden) { app.inicioEspiral = h; pintar(); return; } // falta el sentido (abajo)
      return jugar({ tipo: 'colocarFicha' });
    }
    jugar({ tipo: 'moverMapache', hex: h });
    return;
  }
  if (r.vertices.length) {
    const v = cerca(r.vertices, app.pos.vertices, max);
    if (!v) return;
    if (e.fase === 'colocacion') { app.elegido = v; pintar(); return; }
    if (app.modo?.tipo === 'poblado') return pedirNombre((n) => jugar({ tipo: 'construir', que: 'poblado', id: v, nombre: n }));
    if (app.modo?.tipo === 'ciudad') return jugar({ tipo: 'construir', que: 'ciudad', id: v });
  }
  if (r.aristas.length) {
    const a = cerca(r.aristas, app.pos.aristas, max);
    if (!a) {
      // en la colocación, tocar otro vértice cambia la elección
      if (e.fase === 'colocacion') {
        const v = cerca([...new Set(legales().map((x) => x.vertice))], app.pos.vertices, max);
        if (v) { app.elegido = v; pintar(); }
      }
      return;
    }
    if (e.fase === 'colocacion') {
      const v = app.elegido;
      return pedirNombre((n) => jugar({ tipo: 'colocarInicial', vertice: v, arista: a, nombre: n }), () => { app.elegido = null; pintar(); });
    }
    if (e.fase === 'caminosGratis') return jugar({ tipo: 'caminoGratis', id: a });
    if (app.modo?.tipo === 'camino') return jugar({ tipo: 'construir', que: 'camino', id: a });
  }
}

// ---------------------------------------------------------------- dibujo

function indicacion() {
  const e = app.e, yo = app.yo;
  if (e.fase === 'fin') return `¡${nombre(e.ganador)} ${e.ganador === yo ? 'ganaste' : 'ganó'}!`;
  if (app.ocupado) return 'Rodando los dados…';
  const quien = quienesActuan(e);
  const mio = quien.includes(yo);
  const enTurno = jugadorEnTurno(e) === yo;
  switch (e.fase) {
    case 'armado': {
      const a = e.armado, que = ETAPA_ARMADO[a.etapa], puertos = a.etapa === 'puertos';
      if (!mio) return `${nombre(a.coloca)} está poniendo los ${que}…`;
      if (!a.orden) {
        if (app.inicioEspiral) return puertos ? 'Elige hacia dónde sigues por la costa' : 'Elige hacia dónde sigue la espiral';
        return puertos ? 'Toca un muelle: ahí empiezan los puertos' : `Toca una ficha de la orilla: ahí empiezan los ${que}`;
      }
      if (a.visibles) return `Elige abajo ${{ terrenos: 'qué recurso', numeros: 'qué número', puertos: 'qué puerto' }[a.etapa]} va en el lugar marcado`;
      return puertos ? 'Toca el muelle marcado: sale un puerto de la bolsa' : 'Toca el lugar marcado: sale una ficha de la bolsa';
    }
    case 'colocacion':
      if (!mio) return `${nombre(quien[0])} está colocando…`;
      return app.elegido ? 'Ahora toca dónde va tu camino' : `Toca dónde va tu ${e.colocacion.paso >= e.orden.length ? 'segundo' : 'primer'} poblado`;
    case 'tirar': return enTurno ? 'Te toca: tira los dados' : `Turno de ${nombre(jugadorEnTurno(e))}`;
    case 'descartar': return e.descartes[yo] != null ? `Salió 7: descarta ${e.descartes[yo]} cartas` : 'Salió 7: los demás descartan…';
    case 'mapache': return enTurno ? 'Toca la ficha a donde corres al mapache' : `${nombre(jugadorEnTurno(e))} mueve al mapache…`;
    case 'robar': return enTurno ? 'Elige a quién robarle' : `${nombre(jugadorEnTurno(e))} está robando…`;
    case 'robarCarta': {
      const { ladron, victima, etapa } = e.robo;
      if (victima === yo) return etapa === 'acomodar' ? `Acomoda tus cartas: ${nombre(ladron)} te va a robar` : `${nombre(ladron)} está eligiendo una de tus cartas…`;
      if (ladron === yo) return etapa === 'acomodar' ? `${nombre(victima)} está acomodando sus cartas…` : `Elige una carta de ${nombre(victima)}`;
      return `${nombre(ladron)} le está robando una carta a ${nombre(victima)}…`;
    }
    case 'caminosGratis': return `Obra pública: toca dónde va el camino (${e.caminosGratis} más)`;
    case 'construccionEspecial': return quien[0] === yo ? 'Construcción especial: construye o pasa' : `Construcción especial de ${nombre(quien[0])}`;
    case 'principal':
      if (!enTurno) return e.comercio ? `${nombre(e.comercio.de)} ofrece un trato` : `Turno de ${nombre(jugadorEnTurno(e))}`;
      if (app.modo) return { camino: 'Toca dónde va tu camino', poblado: 'Toca dónde fundas tu poblado', ciudad: 'Toca el poblado que mejoras' }[app.modo.tipo];
      return 'Construye, comercia o termina tu turno';
    default: return '';
  }
}

/** Indicación del panel; en línea, con el reloj de quien tiene que actuar. */
function textoIndicacion() {
  const e = app.e;
  if (app.enLinea && app.redEstado === 'reconectando') return 'Se cortó la conexión; reconectando…';
  if (!app.yo && e.fase !== 'fin') return `Estás mirando · ${indicacion()}`;
  if (app.auto) return app.enLinea && app.autoServ[app.yo] === 'reloj' ? 'Se acabó tu tiempo: juega el bot. Toca el robot para retomar' : 'Automático: juega el bot Medio';
  let t = indicacion();
  if (e.fase === 'armado') {
    const seg = segundosArmado();
    return seg != null && !app.ocupado ? `${t} · ${formatoReloj(seg)}` : t;
  }
  if (app.enLinea && e.fase !== 'fin') {
    const quien = quienesActuan(e);
    const id = quien.includes(app.yo) ? app.yo : quien[0];
    const seg = e.fase === 'robarCarta' ? segundosRobo() : segundosDe(id);
    if (seg != null) t += ` · ${formatoReloj(seg)}`;
  }
  return t;
}

const claveFondo = (e) => JSON.stringify([e.terrenos, e.numeros, e.puertos || {}]);

/** Mientras se arma la isla el fondo cambia: se vuelve a dibujar y las fichas nuevas aparecen suavemente. */
function redibujarFondo() {
  const e = app.e;
  const [t0, n0, p0] = app.fondoClave ? JSON.parse(app.fondoClave) : [{}, {}, {}];
  const cambio = (o, antes) => Object.keys(o || {}).filter((k) => o[k] !== antes[k]);
  const nuevas = { terrenos: cambio(e.terrenos, t0), numeros: cambio(e.numeros, n0), puertos: cambio(e.puertos, p0) };
  $('#capa-fondo').innerHTML = dibujarFondo(e, { arte: 'arte', nuevas }).svg;
  app.fondoClave = claveFondo(e);
}

function pintar() {
  if (!app.e) return;
  const e = app.e, yo = app.yo, v = vista();
  if (claveFondo(e) !== app.fondoClave) redibujarFondo();
  if (e.fase !== 'armado' || e.armado.orden || e.armado.coloca !== yo || app.auto) app.inicioEspiral = null;
  const r = resaltado();
  const marca = e.fase === 'armado' && e.armado.orden ? e.armado.orden[e.armado.paso] : null;
  const dePuertos = e.fase === 'armado' && e.armado.etapa === 'puertos';
  $('#capa-piezas').innerHTML = dibujarPiezas(v, {
    resaltar: r, elegido: app.elegido, escala: unidadesPorPx(),
    marcaHex: dePuertos ? null : marca, elegidoHex: dePuertos ? null : app.inicioEspiral,
    marcaPuerto: dePuertos ? marca : null, elegidoPuerto: dePuertos ? app.inicioEspiral : null,
  });
  $('#tablero').classList.toggle('con-toque', r.total > 0);
  pintarJugadores(v);
  pintarMano(v);
  pintarPremios(v);
  pintarPanel(v);
  pintarBitacora(v);
  if (app.auto) { /* el bot decide descartes y robos */ }
  else if (e.fase === 'descartar' && e.descartes[yo] != null && !app.ocupado) abrirDescarte();
  else if (e.fase === 'robar' && jugadorEnTurno(e) === yo && !app.ocupado) elegirVictima();
  const roboMio = e.fase === 'robarCarta' && [e.robo.ladron, e.robo.victima].includes(yo);
  musicaRobo(e.fase === 'robarCarta' && e.robo?.victima === yo); // el tema del mapache, solo para quien es robado
  // empezó otro robo mientras se veía la carta del anterior: manda el nuevo (su reloj ya corre)
  if (roboMio && app.roboRev) { clearTimeout(app.roboCierre); app.roboRev = null; }
  if (!app.auto && (app.roboRev || roboMio)) ventanaRobo(v);
  else if (modalAbierto('roboCartas')) cerrarRobo();
  if (app.oferta) pintarOferta();
  if (app.yo) ofertaRecibida();
}

function pintarJugadores(v) {
  const e = app.e, yo = app.yo;
  const enTurno = e.fase === 'colocacion' || e.fase === 'armado' ? quienesActuan(e)[0] : e.fase === 'construccionEspecial' ? e.especial.pendientes[0] : jugadorEnTurno(e);
  // de mayor a menor por los puntos que se muestran; empates, en orden de turno
  // al terminar se ve todo: cuentan los monumentos de todos (si no, el ganador sale con menos puntos)
  const fin = e.fase === 'fin';
  const ptsDe = (id) => (fin ? puntos(e, id) : puntos(v, id, { incluirOcultos: id === yo }));
  const porPuntos = app.prefs.ordenPuntos !== false;
  const orden = e.orden.map((id, i) => ({ id, i, p: porPuntos ? ptsDe(id) : 0 })).sort((a, b) => b.p - a.p || a.i - b.i).map((x) => x.id);
  const html = orden.map((id) => {
    const j = v.jugadores.find((x) => x.id === id);
    const mio = id === yo;
    const cartas = mio ? RECURSOS.reduce((s, r) => s + j.recursos[r], 0) : j.recursos.total;
    const des = mio ? j.desarrollo.length : j.desarrollo.total;
    const pts = ptsDe(id);
    const desTodas = jugadorPorId(e, id).desarrollo;
    const ocultos = (mio || fin) && Array.isArray(desTodas) ? desTodas.filter((c) => c.tipo === 'monumento').length : 0;
    const premios = [e.granCamino?.jugador === id ? `<span class="premio" title="Gran camino (${e.granCamino.largo})">GC</span>` : '', e.jauria?.jugador === id ? '<span class="premio" title="La jauría">LJ</span>' : ''].join('');
    const descarta = e.fase === 'descartar' && e.descartes[id] != null ? 'descarta' : '';
    const casi = !fin && e.fase !== 'colocacion' && e.fase !== 'armado' && pts >= e.config.puntosParaGanar - 1 ? 'casi' : '';
    const obras = { camino: Object.values(e.caminos).filter((c) => c === id).length, poblado: 0, ciudad: 0 };
    for (const ed of Object.values(e.edificios)) if (ed.jugador === id) obras[ed.tipo]++;
    const seguidos = largoCamino(e, id); // lo que cuenta para el Gran camino
    const sinRed = app.enLinea && j.tipo === 'humano' && app.conectados[id] === false;
    const nivel = app.enLinea ? app.niveles[id] : j.dificultad;
    const pendiente = app.enLinea && app.cambiosNivel[id];
    let etiqueta = '';
    if (j.tipo === 'bot') etiqueta = `${DIFICULTADES[nivel] || ''}${pendiente ? ` → ${DIFICULTADES[pendiente]}` : ''}`;
    else if (app.enLinea && app.autoServ[id] && !mio) etiqueta = 'Con bot';
    else if (sinRed) etiqueta = 'Sin red';
    const puedeCambiar = app.enLinea && app.soyAnfitrion && j.tipo === 'bot';
    const htmlNivel = !etiqueta ? '' : puedeCambiar ? `<button type="button" class="jug-nivel cambiar" data-nivel="${id}" title="Cambiar la dificultad de ${j.nombre}">${etiqueta}</button>` : `<span class="jug-nivel ${sinRed ? 'sin-red' : ''}" title="${sinRed ? 'Sin conexión: si no vuelve a tiempo, juega por él un bot Medio' : etiqueta === 'Con bot' ? 'Un bot Medio juega por este jugador' : ''}">${etiqueta}</span>`;
    return `<div class="jug ${id === enTurno ? 'turno' : ''} ${mio ? 'yo' : ''} ${descarta} ${casi} ${sinRed ? 'desconectado' : ''}" title="${descarta ? 'Tiene que descartar' : casi ? (mio ? 'Te falta 1 punto para ganar' : 'Está a 1 punto de ganar (de lo que se ve)') : ''}" data-jug="${id}" style="--color:${COLORES_JUGADOR[j.color][0]};--borde:${COLORES_JUGADOR[j.color][2]}">
      <div class="jug-cab">${pieza('poblado', j.color)}<span class="jug-nombre">${mio ? `${j.nombre}` : j.nombre}</span><span class="jug-pts" title="${fin ? 'Puntos' : mio ? `Tus puntos${ocultos ? ' (incluye tus monumentos ocultos)' : ''}` : 'Puntos a la vista (los monumentos están ocultos)'}">${pts}</span></div>
      <div class="jug-det"><span title="Cartas de recurso">${cartas} <i class="ic-carta"></i></span><span title="Cartas de desarrollo">${des} <i class="ic-des"></i></span>${j.perrosJugados ? `<span title="Perros guardianes jugados">${j.perrosJugados} <i class="ic-perro"></i></span>` : ''}${premios}</div>
      <div class="jug-obras"><span title="Camino más largo: ${seguidos} seguido${seguidos === 1 ? '' : 's'} (Gran camino desde 5) · ${obras.camino} construidos">${pieza('camino', j.color)}<b>${seguidos}</b></span><span title="Poblados">${pieza('poblado', j.color)}<b>${obras.poblado}</b></span><span title="Ciudades">${pieza('ciudad', j.color)}<b>${obras.ciudad}</b></span>${htmlNivel}</div>
      <div class="globo" hidden></div><div class="ganancia" hidden></div>
    </div>`;
  }).join('');
  const cont = $('#jugadores');
  // conservar globos y ganancias que se están mostrando
  const vivos = {}, antes = {};
  $$('.jug', cont).forEach((el) => { vivos[el.dataset.jug] = { g: el.querySelector('.globo'), m: el.querySelector('.ganancia'), s: el.querySelector('.sello-jug') }; antes[el.dataset.jug] = el.getBoundingClientRect().top; });
  cont.innerHTML = html;
  // si alguien sube o baja de lugar, se desliza a su nuevo lugar
  $$('.jug', cont).forEach((el) => {
    const y0 = antes[el.dataset.jug];
    if (y0 == null) return;
    const dy = y0 - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 1 && el.animate) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
  });
  for (const [id, x] of Object.entries(vivos)) {
    const el = $(`.jug[data-jug="${id}"]`, cont);
    if (!el) continue;
    if (!x.g.hidden) el.querySelector('.globo').replaceWith(x.g);
    if (!x.m.hidden) el.querySelector('.ganancia').replaceWith(x.m);
    if (x.s) el.appendChild(x.s);
  }
}

/** La jauría y Gran camino en la esquina libre junto a la isla: en gris con lo que te falta, a color si son tuyas. */
function pintarPremios(v) {
  const cont = $('#premios');
  cont.hidden = v.fase === 'armado' || !v.jugadores.some((x) => x.id === app.yo);
  if (cont.hidden) return;
  const html = ['jauria', 'granCamino'].map((t) => cartaPremio(t, faltaPremio(app.e, app.yo, t).falta)).join('');
  if (app.htmlPremios !== html) cont.innerHTML = app.htmlPremios = html;
  acomodarPremios();
}

function pintarMano(v) {
  const j = v.jugadores.find((x) => x.id === app.yo);
  const armado = v.fase === 'armado';
  $('#mano').classList.toggle('armado', armado);
  $('#mano').classList.toggle('mirando', !j && !armado);
  if (armado) return pintarBolsa(v);
  if (!j) { $('#mano-recursos').innerHTML = ''; $('#mano-total').innerHTML = ''; $('#mano-desarrollo').innerHTML = '<span class="sin-cartas">Estás mirando la partida</span>'; $('#mano-piezas').innerHTML = ''; return; }
  $('#mano-recursos').innerHTML = RECURSOS.map((r) => cartaRecurso(r, j.recursos[r])).join('');
  // total de cartas: en rojo si con un 7 tendrías que descartar (más de 7)
  const total = RECURSOS.reduce((s, r) => s + j.recursos[r], 0);
  const tot = $('#mano-total');
  tot.classList.toggle('peligro', total > 7);
  tot.title = total > 7 ? `Tienes ${total} cartas: si sale un 7, descartas ${Math.floor(total / 2)}` : `Tienes ${total} cartas de recurso`;
  tot.innerHTML = `<span class="et">Total</span><b>${total}</b><span class="aviso7">${total > 7 ? '¡Ojo 7!' : 'a salvo'}</span>`;
  const grupos = {};
  for (const c of j.desarrollo) {
    const g = (grupos[c.tipo] ||= { n: 0, nueva: 0 });
    g.n++;
    if (c.compradaEnTurno >= app.e.turno) g.nueva++;
  }
  const orden = ['perroGuardian', 'obraPublica', 'tesoro', 'embargo', 'monumento'];
  const des = orden.filter((t) => grupos[t]).map((t) => cartaMini(t, grupos[t].n, { nueva: grupos[t].nueva === grupos[t].n })).join('');
  const cont = $('#mano-desarrollo');
  cont.innerHTML = des || '<span class="sin-cartas">Sin cartas de desarrollo</span>';
  ajustarCartasMini();
  const q = (t) => (app.e.config.piezasIlimitadas ? '∞' : j.piezas[t]);
  $('#mano-piezas').innerHTML = `<span title="Caminos que te quedan">${pieza('camino', j.color)}<b>${q('camino')}</b></span><span title="Poblados que te quedan">${pieza('poblado', j.color)}<b>${q('poblado')}</b></span><span title="Ciudades que te quedan">${pieza('ciudad', j.color)}<b>${q('ciudad')}</b></span>`;
}

const FLECHA_HORARIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M18.5 3.5v4h-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FLECHA_ANTIHORARIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M5.5 3.5v4h4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ORDEN_BOLSA = { terrenos: ['madera', 'arcilla', 'lana', 'heno', 'mineral', 'desierto'], numeros: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12], puertos: ['3:1', 'madera', 'arcilla', 'lana', 'heno', 'mineral'] };
/** Nombre de una ficha de la bolsa del armado. */
const nombreFicha = (etapa, f) => (etapa === 'numeros' ? `El ${f}` : etapa === 'puertos' ? (f === '3:1' ? 'Puerto 3:1' : `Puerto 2:1 de ${NOMBRE_RECURSO[f].toLowerCase()}`) : f === 'desierto' ? 'Desierto' : NOMBRE_RECURSO[f]);

/** En lugar de la mano, mientras se arma la isla: las fichas que quedan en la bolsa (o el sentido de la espiral). */
function pintarBolsa(v) {
  const a = v.armado, yo = app.yo;
  const mio = a.coloca === yo && !app.auto && !app.ocupado;
  const que = { terrenos: 'Recursos', numeros: 'Números', puertos: 'Puertos' }[a.etapa];
  let html;
  if (mio && !a.orden && app.inicioEspiral) {
    html = `<div class="bolsa-t">¿Hacia dónde sigue?<small>${a.etapa === 'puertos' ? 'Del muelle marcado, alrededor de la costa' : 'De la ficha marcada, en espiral hacia el centro'}</small></div>`
      + `<div class="bolsa-btns"><button type="button" class="oro" data-sentido="horario">${FLECHA_HORARIO}Horario</button><button type="button" class="oro" data-sentido="antihorario">${FLECHA_ANTIHORARIO}Antihorario</button></div>`;
  } else if (Array.isArray(a.bolsa)) {
    // a la vista: quien coloca toca la ficha que va en el lugar marcado; las que romperían una regla, apagadas
    const elige = mio && a.orden;
    const permitidas = elige ? new Set(legales().filter((x) => x.tipo === 'colocarFicha').map((x) => String(x.ficha))) : null;
    const cuenta = {};
    for (const f of a.bolsa) cuenta[f] = (cuenta[f] || 0) + 1;
    // las que ya se acabaron se quedan en su lugar, apagadas y en 0 (así nada brinca de lugar)
    const fichas = ORDEN_BOLSA[a.etapa].map((f) => {
      cuenta[f] ||= 0;
      const nom = nombreFicha(a.etapa, f);
      if (!elige) return `<div class="ficha-bolsa ${cuenta[f] ? '' : 'agotada'}" title="${nom}: ${cuenta[f]}">${fichaBolsa(a.etapa, f)}<span class="cuenta">${cuenta[f]}</span></div>`;
      const ok = cuenta[f] > 0 && permitidas.has(String(f));
      return `<button type="button" class="ficha-bolsa" data-ficha="${f}" ${ok ? '' : 'disabled'} title="${ok ? `Poner ${nom.toLowerCase()}` : cuenta[f] ? `${nom}: aquí rompe una regla` : `${nom}: ya no quedan`}" aria-label="${nom}, quedan ${cuenta[f]}">${fichaBolsa(a.etapa, f)}<span class="cuenta">${cuenta[f]}</span></button>`;
    }).join('');
    const nota = elige ? 'Toca la que va en el lugar marcado' : mio ? 'Primero toca dónde empieza' : `Quedan ${a.bolsa.length}`;
    html = `<div class="bolsa-t">${que} a la vista<small>${nota}</small></div><div class="bolsa-fichas">${fichas}</div>`;
  } else {
    const n = a.bolsa.quedan;
    html = `<div class="bolsa-t">${que} a ciegas<small>Quedan ${n} en la bolsa</small></div><div class="bolsa-fichas"><div class="ficha-bolsa" title="Fichas boca abajo: sale una al azar">${fichaBolsa(a.etapa, null)}<span class="cuenta">${n}</span></div></div>`;
  }
  const cont = $('#mano-bolsa');
  if (cont.innerHTML !== html) cont.innerHTML = html;
  ajustarBolsa();
}

/** Que las fichas de la bolsa quepan sin deslizar: si no caben con el título, el título se esconde (la indicación ya lo dice). */
function ajustarBolsa() {
  const cont = $('#mano-bolsa'), fila = $('.bolsa-fichas', cont);
  if (!fila) return;
  const fichas = $$('.ficha-bolsa', fila);
  if (!fichas.length) return;
  const HUECO = 6, MAX = 64;
  const medir = () => Math.min(fila.clientHeight - 4, MAX, Math.floor((fila.clientWidth - 4 - HUECO * (fichas.length - 1)) / fichas.length));
  cont.classList.toggle('sin-titulo', false);
  let t = medir();
  if (fichas.length > 1 && t < Math.min(fila.clientHeight - 4, MAX) * 0.85) { cont.classList.toggle('sin-titulo', true); t = medir(); }
  for (const f of fichas) f.style.width = f.style.height = `${Math.max(20, t)}px`;
}

/** Que las cartas de desarrollo quepan a lo ancho sin encimarse: si no caben, se hacen más chicas. */
function ajustarCartasMini() {
  const cont = $('#mano-desarrollo');
  const cartas = $$('.carta-mini', cont);
  if (!cartas.length) return;
  const cs = getComputedStyle(cont);
  const ancho = cont.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const alto = cont.clientHeight;
  const porCarta = (ancho - 4 * (cartas.length - 1)) / cartas.length;
  const h = Math.max(20, Math.min(alto, Math.floor((porCarta * 7.4) / 5)));
  for (const c of cartas) c.style.height = `${h}px`;
}

function pintarPanel(v) {
  const e = app.e, yo = app.yo;
  $('#indicacion').textContent = textoIndicacion();
  const ba = $('#btn-auto');
  ba.hidden = app.enLinea && !app.yo; // quien solo mira no juega
  ba.classList.toggle('activo', app.auto);
  ba.setAttribute('aria-pressed', String(app.auto));
  ba.title = app.auto ? 'Tomar el control' : 'Modo automático (el bot Medio juega por ti)';
  const l = app.ocupado || app.auto ? [] : legales();
  const puede = (t, f = () => true) => l.some((a) => a.tipo === t && f(a));
  const btnTirar = $('#btn-tirar'), btnFin = $('#btn-fin');
  btnTirar.disabled = !puede('tirarDados');
  btnTirar.hidden = e.fase === 'construccionEspecial' && quienesActuan(e)[0] === yo;
  const especial = e.fase === 'construccionEspecial' && quienesActuan(e)[0] === yo;
  const fin = e.fase === 'fin';
  const html = fin ? 'Resultados<span class="largo"> y revancha</span>' : especial ? 'Pasar<kbd>Enter</kbd>' : 'Terminar<span class="largo"> turno</span><kbd>Enter</kbd>';
  if (btnFin.innerHTML !== html) btnFin.innerHTML = html;
  btnFin.classList.toggle('resultados', fin);
  btnFin.disabled = fin ? false : !(puede('terminarTurno') || puede('pasar')) || !!e.comercio;
  for (const que of ['camino', 'poblado', 'ciudad']) {
    const b = $(`#btn-${que}`);
    b.disabled = !puede('construir', (a) => a.que === que);
    b.classList.toggle('activo', app.modo?.tipo === que);
  }
  $('#btn-carta').disabled = !puede('comprarDesarrollo');
  const enTurnoPrincipal = e.fase === 'principal' && jugadorEnTurno(e) === yo;
  $('#btn-comerciar').disabled = !enTurnoPrincipal || app.auto;
  $('#mazo').textContent = e.config.mazoIlimitado ? 'Sin fin' : `Quedan ${v.mazo.quedan}`;
}

const DADO_BIT = '<svg viewBox="0 0 16 16" class="bit-dado"><rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="#FFE11A" stroke="#8A6A12"/><circle cx="5.2" cy="5.2" r="1.4" fill="#B3261E"/><circle cx="8" cy="8" r="1.4" fill="#B3261E"/><circle cx="10.8" cy="10.8" r="1.4" fill="#B3261E"/></svg>';

/** Icono al inicio de cada línea: la pieza construida, un dado, o el punto del color de quien jugó. */
function iconoBitacora(v, ev) {
  const color = v.jugadores.find((j) => j.id === ev.jugador)?.color;
  if (ev.tipo === 'dados') return DADO_BIT;
  if (color && ev.tipo === 'construir') return pieza(ev.datos?.tipo, color);
  if (color && ev.tipo === 'colocacionInicial') return pieza('poblado', color);
  if (color) return `<i class="bit-punto" style="background:${COLORES_JUGADOR[color][0]}"></i>`;
  return '<i class="bit-punto neutro"></i>';
}

function pintarBitacora(v) {
  const e = app.e;
  const desde = app.verTodo ? 0 : Math.max(0, e.turno - 2); // los últimos 3 turnos
  const grupos = new Map();
  for (const ev of v.bitacora) {
    if (ev.turno < desde) continue;
    const t = textoEvento(v, ev, app.yo);
    if (!t) continue;
    if (!grupos.has(ev.turno)) grupos.set(ev.turno, { de: null, lineas: [] });
    const g = grupos.get(ev.turno);
    if (ev.jugador && (ev.tipo === 'dados' || !g.de)) g.de = ev.jugador; // el turno es de quien tira
    g.lineas.push({ t, ev });
  }
  const html = [...grupos.entries()].reverse().map(([turno, { de, lineas }]) => {
    const j = turno > 0 && v.jugadores.find((x) => x.id === de);
    const quien = turno === 0 ? 'Inicio' : `Turno ${turno}${j ? ` · <b style="color:${j.color === 'negro' ? '#9A9AA6' : COLORES_JUGADOR[j.color][0]}">${j.id === app.yo ? 'Tú' : j.nombre}</b>` : ''}`;
    return `<li class="turno-bit"><div class="t">${quien}</div><ul>${lineas.reverse().map(({ t, ev }) => `<li class="ev-${ev.tipo}"><span class="bit-ico">${iconoBitacora(v, ev)}</span><span>${t}</span></li>`).join('')}</ul></li>`;
  }).join('');
  $('#bitacora').innerHTML = html;
  $('#ver-todo').textContent = app.verTodo ? 'Últimos 3 turnos' : 'Ver todo';
}

// ---------------------------------------------------------------- efectos

function brillarNumero(suma) {
  const e = app.e;
  for (const h of e.tablero.ordenHexes) {
    if (e.numeros[h] !== suma) continue;
    const g = $(`#capa-fondo [data-hex="${h}"]`);
    if (!g) continue;
    g.classList.remove('brilla'); void g.getBoundingClientRect(); g.classList.add('brilla');
    setTimeout(() => g.classList.remove('brilla'), 1600);
  }
}
function brincaMapache() {
  pintar();
  const m = $('#capa-piezas .mapache');
  if (m) { m.classList.add('brinca'); setTimeout(() => m.classList.remove('brinca'), 1400); }
}
function ganancia(jid, cartas) {
  const el = $(`.jug[data-jug="${jid}"] .ganancia`);
  if (!el) return;
  const items = RECURSOS.filter((r) => cartas[r]).map((r) => `<span>+${cartas[r]}${icono(r, 'chico')}</span>`).join('');
  if (!items) return;
  el.innerHTML = items;
  el.hidden = false;
  el.classList.remove('sale'); void el.offsetWidth; el.classList.add('sale');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, 2200);
}
function frase(jid, texto, ms = 2200) {
  const el = $(`.jug[data-jug="${jid}"] .globo`);
  if (!el) return;
  el.textContent = texto;
  el.title = texto;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, ms);
}
/** Parpadeo de los recuadros: rojo para quien pierde una carta, verde para quien la recibe. */
function destellar(pierde, recibe) {
  const a = pierde ? $(`#jugadores .jug[data-jug="${pierde}"]`) : null, b = recibe ? $(`#jugadores .jug[data-jug="${recibe}"]`) : null;
  if (a) { a.classList.add('pierde'); setTimeout(() => a.classList.remove('pierde'), 900); }
  if (b) { b.classList.add('recibe'); setTimeout(() => b.classList.remove('recibe'), 900); }
}

/** Sello sobre el recuadro de un jugador (lo que acaba de jugar o le pasó): icono y palabra, entra y se va solo.
 *  No vuela nada sobre el tablero. */
function sello(jid, icono, texto, clase = '') {
  const el = $(`#jugadores .jug[data-jug="${jid}"]`);
  if (!el) return;
  const viejo = el.querySelector('.sello-jug');
  if (viejo) viejo.remove();
  const s = document.createElement('div');
  s.className = `sello-jug ${clase}`;
  s.innerHTML = '<span class="si"></span><span class="st"></span>';
  s.firstChild.textContent = icono; s.lastChild.textContent = texto;
  el.appendChild(s);
  setTimeout(() => s.remove(), 2200);
}

/** ¿Alguien quedó a 1 punto de ganar? Suena una vez por jugador y partida (con los puntos que se ven). */
function revisarCasi() {
  const e = app.e;
  if (!e || e.fase === 'fin' || e.fase === 'colocacion' || e.fase === 'armado') return;
  const v = vista(), meta = e.config.puntosParaGanar;
  app.casi ||= new Set();
  for (const id of e.orden) {
    const p = puntos(v, id, { incluirOcultos: id === app.yo });
    if (p >= meta - 1 && !app.casi.has(id)) {
      app.casi.add(id);
      sello(id, '⚠️', id === app.yo ? '¡Te falta 1!' : '¡A 1 punto!', 'alerta');
      sonar('redoble', id === app.yo);
    }
  }
}

/** Aviso grande cuando te roban o robas: se queda unos segundos y se cierra con un toque. */
function avisoRobo(texto, recurso, clase) {
  const el = $('#aviso-robo');
  clearTimeout(el._t);
  el.className = clase;
  el.innerHTML = `${recurso ? `<span class="carta-robo" style="background-image:url(arte/terrenos/${recurso}.webp)"></span>` : ''}<span class="txt">${texto}</span>`;
  el.hidden = false;
  el.onclick = () => { el.hidden = true; };
  el._t = setTimeout(() => { el.hidden = true; }, clase === 'ganas' ? 3500 : clase === 'alerta' ? 7000 : 5000);
}

function aviso(texto, tipo = '') {
  const el = document.createElement('div');
  el.className = `aviso ${tipo}`;
  el.textContent = texto;
  $('#avisos').appendChild(el);
  while ($('#avisos').children.length > 3) $('#avisos').firstChild.remove();
  setTimeout(() => el.classList.add('fuera'), 2600);
  setTimeout(() => el.remove(), 3100);
}

// ---------------------------------------------------------------- ventanas (modales)

function abrirModal(html, { cerrable = true, clase = '' } = {}) {
  const m = $('#modal');
  m.className = `modal ${clase}`;
  $('#modal-caja').innerHTML = html;
  m.hidden = false;
  m.dataset.cerrable = cerrable ? '1' : '';
  const x = $('#modal-cerrar');
  x.hidden = !cerrable;
  return $('#modal-caja');
}
function cerrarModal() { if (['victoria', 'opinion'].includes($('#modal').dataset.tipo)) pararFestejo(); const leia = modalAbierto('tutorial'); $('#modal').hidden = true; $('#modal-caja').innerHTML = ''; $('#modal').dataset.tipo = ''; if (leia) seguirTrasTutorial(); }
const modalAbierto = (tipo) => !$('#modal').hidden && $('#modal').dataset.tipo === tipo;

function sorteo() {
  const e = app.e;
  const filas = e.tiradasSorteo.map((ronda, i) => `<div class="ronda"><div class="ronda-t">${i ? 'Desempate' : 'Tiradas'}</div>${ronda.map((t) => `<div class="tirada"><span class="punto" style="background:${COLORES_JUGADOR[jugadorPorId(e, t.jugador).color][0]}"></span><span class="tn">${nombre(t.jugador)}</span><span class="tv">${t.dados[0]} + ${t.dados[1]} = <b>${t.suma}</b></span></div>`).join('')}</div>`).join('');
  const s = $('#sorteo');
  $('#sorteo-caja').innerHTML = `<h2>¿Quién empieza?</h2><div class="rondas">${filas}</div><p class="empieza">Empieza <b>${nombre(e.orden[0])}</b> y el turno sigue en sentido horario.</p><button class="oro grande" id="sorteo-ok">¡A jugar!</button>`;
  s.hidden = false;
  $('#sorteo-ok').onclick = () => { s.hidden = true; avanzar(); };
}

/** Letrero grande con fuegos artificiales; al acabar (o con un toque) se abren los resultados. */
function festejoFinal() {
  const e = app.e, mio = e.ganador === app.yo, j = jugadorPorId(e, e.ganador);
  const tonos = COLORES_JUGADOR[j.color], color = j.color === 'negro' ? tonos[2] : tonos[0];
  const p = puntos(e, e.ganador);
  cerrarModal();
  festejar({
    mio, color, alSeguir: victoria,
    html: `<div class="fe-pieza">${pieza('ciudad', j.color)}</div>
      <div class="fe-titulo">${mio ? '¡Ganaste!' : `Ganó ${nombre(e.ganador)}`}</div>
      <div class="fe-sub">${mio ? '¡La isla es tuya!' : 'Se quedó con la isla'} · ${p} puntos</div>
      <div class="fe-toca">Toca para ver los resultados</div>`,
  });
}

function victoria() {
  if (modalAbierto('victoria') || modalAbierto('opinion') || letreroVisible()) return;
  const e = app.e;
  if (app.porFestejar) { app.porFestejar = false; return festejoFinal(); }
  const filas = e.orden.map((id) => ({ id, p: puntos(e, id), mon: jugadorPorId(e, id).desarrollo.filter((c) => c.tipo === 'monumento').length }))
    .sort((a, b) => b.p - a.p)
    .map((x) => `<div class="tirada ${x.id === e.ganador ? 'gana' : ''}"><span class="punto" style="background:${COLORES_JUGADOR[jugadorPorId(e, x.id).color][0]}"></span><span class="tn">${nombre(x.id)}</span><span class="tv"><b>${x.p}</b> puntos${x.mon ? ` · ${x.mon} monumento${x.mon > 1 ? 's' : ''}` : ''}</span></div>`).join('');
  const fin = e.bitacora.findLast?.((b) => b.tipo === 'victoria');
  const durac = app.crono ? `<p class="nota duracion">Partida del ${fechaCorta(app.crono.fecha ?? app.crono.empezo)} · duró ${duracion(cronoMs())}</p>` : '';
  const porEst = fin?.datos?.estancamiento ? `<p class="nota">Nadie sumó puntos en ${fin.datos.rondas} rondas: gana quien iba arriba.</p>` : '';
  // revancha: misma sala, mismas reglas. Contra bots la decides tú; en línea, el anfitrión.
  const decide = !app.enLinea || app.soyAnfitrion;
  const nota = decide ? '' : `<p class="nota">${app.yo ? 'El anfitrión decide si hay revancha: si la pide, empieza sola aquí mismo.' : 'Estás mirando: si hay revancha, la ves aquí mismo.'}</p>`;
  const salir = `<button class="sec" id="v-salir">${app.enLinea ? 'Salir de la sala' : 'Salir al inicio'}</button>`;
  const botones = decide
    ? `<div class="botones"><button class="sec" id="v-reglas" title="Vuelves a la sala para cambiar reglas o asientos${app.enLinea ? '; los demás aceptan los cambios' : ''}">Cambiar reglas</button><button class="oro" id="v-revancha" title="Otra partida con las mismas reglas y los mismos jugadores">Revancha</button></div>
       <div class="botones"><button class="sec" id="v-tablero">Ver el tablero</button>${salir}</div>`
    : `<div class="botones"><button class="sec" id="v-tablero">Ver el tablero</button>${salir}</div>`;
  // opinión de la partida (solo quien jugó): un toque en las estrellas abre la ventana para contar más
  const opinion = !app.yo ? '' : app.opinionDada === claveOpinion()
    ? '<p class="nota opinion-lista">¡Gracias por tu opinión!</p>'
    : `<div class="opinion"><span>¿Qué tal la partida?</span>${estrellasHtml()}</div>`;
  const caja = abrirModal(`<h2>${e.ganador === app.yo ? '¡Ganaste!' : `Ganó ${nombre(e.ganador)}`}</h2>${durac}${porEst}<div class="rondas">${filas}</div>${opinion}${nota}${botones}`, { cerrable: true, clase: e.ganador === app.yo ? 'gane' : '' });
  $('#modal').dataset.tipo = 'victoria';
  $$('.opinion .estrella', caja).forEach((b) => (b.onclick = () => opinionFinal(Number(b.dataset.e))));
  $('#v-tablero').onclick = cerrarModal;
  $('#v-salir').onclick = () => { cerrarModal(); if (app.enLinea) return salirDeLinea(true); localStorage.removeItem(GUARDADO); salirAlInicio(); };
  if (!decide) return;
  $('#v-revancha').onclick = () => { cerrarModal(); if (app.enLinea) return app.red?.mandar({ t: 'revancha', directo: true }); revanchaLocal(); };
  $('#v-reglas').onclick = () => {
    cerrarModal();
    if (app.enLinea) return app.red?.mandar({ t: 'revancha', directo: false });
    localStorage.removeItem(GUARDADO);
    salirAlInicio('inicio');
  };
}

/** Revancha contra bots: los mismos jugadores (nombres, colores y niveles) y las mismas reglas, isla nueva. */
function revanchaLocal() {
  const e = app.e;
  localStorage.removeItem(GUARDADO);
  const jugadores = [...e.jugadores].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))).map((j) => ({ id: j.id, nombre: j.nombre, color: j.color, tipo: j.tipo, dificultad: j.dificultad }));
  app.e = crearPartida({ jugadores, semilla: Math.floor(Math.random() * 2 ** 31), config: structuredClone(e.config) });
  cronoNuevo();
  pantallaCompleta();
  empezarJuego(true);
}

function pedirNombre(listo, cancelado = () => {}) {
  if (!app.prefs.nombrar) return listo('');
  const caja = abrirModal(`<h2>Nombre del poblado</h2><p class="nota">Opcional. Si lo dejas vacío, le toca un pueblo de Cajeme.</p><input id="nombre-pob" maxlength="20" placeholder="Por ejemplo: Cócorit" autocomplete="off"><div class="botones"><button class="sec" id="np-no">Cancelar</button><button class="oro" id="np-si">Fundar</button></div>`);
  $('#modal').dataset.tipo = 'nombre';
  const input = $('#nombre-pob', caja);
  const ok = () => { const n = input.value.trim(); cerrarModal(); listo(n); };
  $('#np-si').onclick = ok;
  $('#np-no').onclick = () => { cerrarModal(); cancelado(); };
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ok(); });
  $('#modal')._alCerrar = cancelado;
  if (matchMedia('(pointer: fine)').matches) input.focus();
}

function abrirDescarte() {
  if (modalAbierto('descarte')) return;
  const j = jugadorPorId(app.e, app.yo);
  const debe = app.e.descartes[app.yo];
  const sel = vacio();
  const dibujar = () => {
    const total = RECURSOS.reduce((s, r) => s + sel[r], 0);
    const caja = $('#modal-caja');
    caja.innerHTML = `<h2>Salió 7: descarta ${debe}</h2><p class="nota">Tienes más de 7 cartas. Elige ${debe}; ${total === debe ? 'listo.' : `te faltan ${debe - total}.`}</p>${selectorCantidades('desc', sel, Object.fromEntries(RECURSOS.map((r) => [r, total >= debe ? sel[r] : j.recursos[r]])), Object.fromEntries(RECURSOS.map((r) => [r, `tienes ${j.recursos[r]}`])))}<div class="botones"><button class="oro" id="d-ok" ${total === debe ? '' : 'disabled'}>Descartar ${debe}</button></div>`;
    enlazarSelector(caja, sel, dibujar);
    $('#d-ok').onclick = () => { cerrarModal(); jugar({ tipo: 'descartar', cartas: { ...sel } }); };
  };
  abrirModal('', { cerrable: false });
  $('#modal').dataset.tipo = 'descarte';
  dibujar();
}

function enlazarSelector(caja, sel, redibujar) {
  $$('.fila-sel', caja).forEach((f) => {
    const r = f.dataset.r;
    f.querySelector('.menos').onclick = () => { sel[r]--; redibujar(); };
    f.querySelector('.mas').onclick = () => { sel[r]++; redibujar(); };
  });
}

function elegirVictima() {
  if (modalAbierto('robo')) return;
  const opciones = legales().filter((a) => a.tipo === 'robar');
  if (opciones.length === 1) return jugar(opciones[0]);
  const v = vista();
  const caja = abrirModal(`<h2>¿A quién le robas?</h2><p class="nota">Te quedas con 1 carta al azar.</p><div class="victimas">${opciones.map((a) => {
    const j = v.jugadores.find((x) => x.id === a.victima);
    return `<button class="victima" data-v="${a.victima}"><span class="punto" style="background:${COLORES_JUGADOR[j.color][0]}"></span><span>${j.nombre}</span><small>${j.recursos.total} cartas</small></button>`;
  }).join('')}</div>`, { cerrable: false });
  $('#modal').dataset.tipo = 'robo';
  $$('.victima', caja).forEach((b) => (b.onclick = () => { cerrarModal(); jugar({ tipo: 'robar', victima: b.dataset.v }); }));
}

// ---------------------------------------------------------------- robo boca abajo

/** Segundos que quedan del robo boca abajo: en línea los lleva el servidor; contra bots, este aparato. */
function segundosRobo() {
  const vence = app.enLinea ? (app.relojes?.robo ? app.relojes.robo - app.desfase : null) : app.roboVence;
  return vence ? Math.max(0, Math.ceil((vence - Date.now()) / 1000)) : null;
}

/**
 * Ventana del robo para quien roba y para la víctima. Quien roba ve las cartas boca abajo: un toque levanta
 * una (la víctima la ve levantada) y otro toque la roba. La víctima, si quien roba es persona, primero tiene
 * unos segundos para acomodarlas tocando dos para cambiarlas de lugar.
 */
function ventanaRobo(v) {
  const e = app.e, yo = app.yo;
  if (!$('#modal').hidden && !modalAbierto('roboCartas') && $('#modal').dataset.tipo !== 'victoria') cerrarModal();
  else if (modalAbierto('victoria')) return;
  const rev = app.roboRev;
  let d;
  if (rev) d = rev;
  else {
    const r = v.robo;
    const clave = `${e.turno}:${e.bitacora.length}:${r.etapa}`;
    if (app.roboClave !== clave) {
      app.roboClave = clave; app.roboSel = null; app.roboApunta = null;
      // contra bots los relojes los lleva este aparato: 15 s para elegir o 10 s para acomodar si te roba un bot
      app.roboVence = app.enLinea ? null
        : r.etapa === 'elegir' && r.ladron === yo ? Date.now() + TIEMPOS_SALA.roboElegir
        : r.etapa === 'acomodar' && r.victima === yo ? Date.now() + TIEMPOS_SALA.roboAcomodar : null;
    }
    d = { ladron: r.ladron, victima: r.victima, etapa: r.etapa, n: cartasEnRobo(v), orden: Array.isArray(r.orden) ? r.orden.slice() : null, apunta: r.ladron === yo && app.roboApunta != null ? app.roboApunta : r.apunta };
    app.roboUltimo = d;
  }
  const soyLadron = d.ladron === yo;
  const caras = !soyLadron;
  let titulo, nota, botones = '', ayuda = '';
  if (rev) {
    titulo = soyLadron ? '¡Robaste!' : 'Te robaron';
    nota = soyLadron ? `Los demás solo ven que le robaste una carta a ${nombre(d.victima)}.` : `Los demás solo ven que ${nombre(d.ladron)} te robó una carta.`;
    botones = `<button class="oro" id="rb-ok">${soyLadron ? 'Listo' : 'Entendido'}</button>`;
  } else if (soyLadron) {
    titulo = d.etapa === 'acomodar' ? `${nombre(d.victima)} está acomodando sus cartas…` : `Elige una carta de ${nombre(d.victima)}`;
    nota = d.etapa === 'acomodar' ? 'En cuanto termine podrás elegir una. No ves cuáles son ni cómo las mueve.' : `Tiene ${d.n} carta${d.n > 1 ? 's' : ''}. Solo ustedes dos verán la que te lleves.`;
    if (d.etapa === 'elegir') { ayuda = 'Toca una carta para subirla; tócala otra vez o usa el botón.'; botones = `<button class="oro" id="rb-robar" ${d.apunta == null ? 'disabled' : ''}>Robar esta carta</button>`; }
  } else {
    titulo = d.etapa === 'acomodar' ? `${nombre(d.ladron)} te va a robar una carta` : `${nombre(d.ladron)} está eligiendo…`;
    nota = d.etapa === 'acomodar' ? `Acomódalas como quieras: ${nombre(d.ladron)} las verá boca abajo, en este orden.`
      : d.apunta == null ? 'Ya no puedes moverlas. La carta que señale se verá levantada.' : 'La carta que señala se ve levantada. Ya no puedes moverlas.';
    if (d.etapa === 'acomodar') { ayuda = 'Toca dos cartas para cambiarlas de lugar.'; botones = '<button class="sec" id="rb-revolver">Revolver<kbd>R</kbd></button><button class="oro" id="rb-listo">Listo<kbd>L</kbd></button>'; }
  }
  const cartas = Array.from({ length: d.n }, (_, i) => {
    const vuelta = rev && i === rev.posicion;
    const rec = caras ? d.orden?.[i] : vuelta ? rev.recurso : null;
    const arriba = rev ? vuelta : soyLadron ? d.etapa === 'elegir' && d.apunta === i : (d.etapa === 'acomodar' ? app.roboSel === i : d.apunta === i);
    const clases = ['robo-carta', rec ? 'cara' : 'reves', arriba ? 'arriba' : '', !caras && !rev && d.etapa === 'acomodar' ? 'apagada' : '', rev && !vuelta ? 'apagada' : '',
      app.roboSel === i && !rev ? 'sel' : '', !soyLadron && !rev && d.etapa === 'elegir' && d.apunta === i ? 'senalada' : '', rev && vuelta && !soyLadron ? 'senalada' : ''].filter(Boolean).join(' ');
    const etiqueta = rec ? NOMBRE_RECURSO[rec] : `Carta ${i + 1} boca abajo`;
    const num = caras && !rev && d.etapa === 'acomodar' ? `<span class="num">${i + 1}</span>` : '';
    return `<button type="button" class="${clases}" data-i="${i}" aria-label="${etiqueta}">${rec ? `<span class="pic" style="background-image:url(arte/terrenos/${rec}.webp)"></span><span class="nom">${NOMBRE_RECURSO[rec]}</span>` : ''}${num}</button>`;
  }).join('');
  // contra bots, mientras el bot elige no hay reloj ni botones: la ventana queda sin franjas vacías
  const conReloj = app.enLinea || app.roboVence;
  const franja = rev ? `<div class="robo-franja ${soyLadron ? 'ganas' : 'pierdes'}">${soyLadron ? `Te quedas con 1 ${NOMBRE_RECURSO[rev.recurso].toLowerCase()} de ${nombre(d.victima)}` : `${nombre(d.ladron)} se llevó tu ${NOMBRE_RECURSO[rev.recurso].toLowerCase()}`}</div>` : conReloj ? '<div class="reloj robo-reloj"><div class="barra"></div><span></span></div>' : '';
  const pie = ayuda || botones ? `<div class="botones robo-botones">${ayuda ? `<span class="robo-ayuda">${ayuda}</span>` : ''}${botones}</div>` : '';
  const html = `<h2>${titulo}</h2><p class="nota">${nota}</p><div class="robo-fila">${cartas}</div>${franja}${pie}`;
  if (!modalAbierto('roboCartas')) { abrirModal('', { cerrable: false, clase: 'ancho robo' }); $('#modal').dataset.tipo = 'roboCartas'; }
  const caja = $('#modal-caja');
  if (caja.dataset.html !== html) {
    caja.innerHTML = html; caja.dataset.html = html;
    acomodarFilaRobo();
    $$('.robo-carta', caja).forEach((b) => (b.onclick = () => tocarCartaRobo(Number(b.dataset.i))));
    const on = (id, f) => { const b = $(`#${id}`, caja); if (b) b.onclick = f; };
    on('rb-robar', () => { const p = app.roboApunta ?? app.e.robo?.apunta; if (p != null) jugar({ tipo: 'elegirCarta', posicion: p }); });
    on('rb-listo', () => jugar({ tipo: 'listoCartas' }));
    on('rb-revolver', () => {
      const o = vista().robo.orden.slice();
      for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
      app.roboSel = null;
      jugar({ tipo: 'acomodarCartas', orden: o });
    });
    on('rb-ok', cerrarRobo);
  }
  pintarRelojRobo();
  if (!app.roboTic) app.roboTic = setInterval(pintarRelojRobo, 250);
}

/** Reparte las cartas a lo ancho: si no caben, se enciman parejo. */
function acomodarFilaRobo() {
  const fila = $('#modal-caja .robo-fila');
  if (!fila) return;
  const cs = $$('.robo-carta', fila);
  if (!cs.length) return;
  const W = fila.clientWidth, cw = cs[0].offsetWidth, n = cs.length;
  const paso = n > 1 ? Math.min(cw + 8, (W - cw) / (n - 1)) : 0;
  const x0 = Math.max(0, (W - (cw + paso * (n - 1))) / 2);
  cs.forEach((c, i) => { c.style.left = `${Math.round(x0 + i * paso)}px`; c.style.zIndex = c.classList.contains('arriba') ? 50 : i; });
}

function tocarCartaRobo(i) {
  const e = app.e, yo = app.yo;
  if (app.roboRev || e.fase !== 'robarCarta' || app.auto) return;
  const r = e.robo;
  if (r.ladron === yo && r.etapa === 'elegir') {
    const p = app.roboApunta ?? r.apunta;
    if (p === i) return jugar({ tipo: 'elegirCarta', posicion: i });
    app.roboApunta = i;
    pintar();
    return jugar({ tipo: 'apuntarCarta', posicion: i });
  }
  if (r.victima === yo && r.etapa === 'acomodar') {
    if (app.roboSel == null) { app.roboSel = i; return pintar(); }
    if (app.roboSel === i) { app.roboSel = null; return pintar(); }
    const o = vista().robo.orden.slice();
    [o[app.roboSel], o[i]] = [o[i], o[app.roboSel]];
    app.roboSel = null;
    jugar({ tipo: 'acomodarCartas', orden: o });
  }
}

/** Barra del reloj; contra bots, al acabarse se lleva la carta levantada o una al azar (o quedan como estaban). */
function pintarRelojRobo() {
  if (!modalAbierto('roboCartas')) { clearInterval(app.roboTic); app.roboTic = null; return; }
  if (app.roboRev) return;
  const e = app.e, seg = segundosRobo();
  const b = $('#modal-caja .robo-reloj .barra'), t = $('#modal-caja .robo-reloj span');
  const total = (e.robo?.etapa === 'acomodar' ? TIEMPOS_SALA.roboAcomodar : TIEMPOS_SALA.roboElegir) / 1000;
  if (b) { b.style.width = `${seg == null ? 100 : (seg / total) * 100}%`; b.classList.toggle('poco', seg != null && seg <= 3); }
  if (t) t.textContent = seg == null ? '' : `${seg} s`;
  if (!app.enLinea && seg === 0 && e.fase === 'robarCarta' && quienesActuan(e)[0] === app.yo && !app.ocupado) {
    app.roboVence = null;
    jugar({ tipo: e.robo.etapa === 'acomodar' ? 'listoCartas' : 'elegirCarta' });
  }
}

/** Llega el robo: se voltea la carta en la ventana, para los dos. Se cierra con un toque o sola. */
function revelarRobo(ev) {
  app.roboRev = { ...app.roboUltimo, posicion: ev.datos.posicion, recurso: ev.datos.recurso };
  app.roboUltimo = null;
  clearTimeout(app.roboCierre);
  app.roboCierre = setTimeout(cerrarRobo, ev.jugador === app.yo ? 3500 : 5000);
  pintar();
}

function cerrarRobo() {
  clearTimeout(app.roboCierre);
  app.roboRev = null; app.roboUltimo = null; app.roboClave = null; app.roboVence = null;
  if (modalAbierto('roboCartas')) cerrarModal();
  pintar();
}

/** Para la ventana de un premio: de quién es, cuánto llevas y cuánto te falta. */
function textoPremio(tipo) {
  const { llevas, meta, falta, dueno } = faltaPremio(app.e, app.yo, tipo);
  if (!falta) return 'Es tuya mientras nadie te supere.';
  const cuantos = (n) => `${n} ${UNIDAD_PREMIO[tipo][n === 1 ? 0 : 1]}`;
  const minimo = tipo === 'jauria' ? 3 : 5;
  const situacion = dueno ? `La tiene ${nombre(dueno)} con ${meta - 1}: para quitársela necesitas ${cuantos(meta)}.`
    : meta > minimo ? `Hay empate en ${meta - 1}: para ganarla necesitas ${cuantos(meta)}.`
      : `Todavía no es de nadie: necesitas ${cuantos(meta)}.`;
  const enMano = tipo === 'jauria' ? jugadorPorId(app.e, app.yo).desarrollo.filter((c) => c.tipo === 'perroGuardian').length : 0;
  return `<b class="falta-premio">Te ${falta === 1 ? 'falta' : 'faltan'} ${falta}</b>${situacion} Llevas ${llevas}.${enMano ? ` Tienes ${enMano} en la mano: ${enMano === 1 ? 'cuenta' : 'cuentan'} al ${enMano === 1 ? 'jugarlo' : 'jugarlos'}.` : ''}`;
}

function verCarta(tipo) {
  const e = app.e;
  const l = legales();
  const opciones = l.filter((a) => a.tipo === 'jugarDesarrollo' && a.carta === tipo);
  const j = jugadorPorId(e, app.yo);
  let motivo = '';
  if (tipo === 'monumento') motivo = 'El monumento no se juega: cuenta solo, en secreto.';
  else if (tipo === 'jauria' || tipo === 'granCamino') motivo = textoPremio(tipo);
  else if (!opciones.length) {
    if (jugadorEnTurno(e) !== app.yo || !['tirar', 'principal'].includes(e.fase)) motivo = 'Se juega en tu turno.';
    else if (desarrollosRestantes(e, j) <= 0) motivo = topeDesarrollo(e) === 1 ? 'Ya jugaste una carta de desarrollo este turno.' : `Ya jugaste ${topeDesarrollo(e)} cartas de desarrollo este turno.`;
    else if (j.desarrollo.filter((c) => c.tipo === tipo).every((c) => c.compradaEnTurno >= e.turno)) motivo = 'La compraste en este turno: se juega en otro.';
    else if (e.comercio) motivo = 'Primero cierra o cancela tu oferta.';
    else motivo = 'Ahora no se puede jugar.';
  }
  let eleccion = tipo === 'tesoro' ? [] : null;
  const dibujar = () => {
    let extra = '';
    if (opciones.length && tipo === 'tesoro') {
      const sel = vacio(); eleccion.forEach((r) => sel[r]++);
      extra = `<p class="nota">Elige 2 recursos (${eleccion.length} de 2).</p>${selectorCantidades('tesoro', sel, Object.fromEntries(RECURSOS.map((r) => [r, eleccion.length >= 2 ? sel[r] : 2])))}`;
    }
    if (opciones.length && tipo === 'embargo') extra = `<p class="nota">¿Qué recurso embargas?</p>${eleccionRecurso('embargo', eleccion)}`;
    const listo = !opciones.length ? false : tipo === 'tesoro' ? eleccion.length === 2 : tipo === 'embargo' ? !!eleccion : true;
    const caja = $('#modal-caja');
    caja.innerHTML = `<div class="detalle-carta">${cartaGrande(tipo)}<div class="detalle-lado">${motivo ? `<p class="nota">${motivo}</p>` : extra}${opciones.length ? `<div class="botones"><button class="oro" id="c-jugar" ${listo ? '' : 'disabled'}>Jugar ${CARTAS[tipo].titulo}</button></div>` : ''}</div></div>`;
    if (tipo === 'tesoro') {
      const sel = vacio(); eleccion.forEach((r) => sel[r]++);
      enlazarSelector(caja, sel, () => { eleccion = RECURSOS.flatMap((r) => Array(sel[r]).fill(r)); dibujar(); });
    }
    $$('[data-ele="embargo"] button', caja).forEach((b) => (b.onclick = () => { eleccion = b.dataset.r; dibujar(); }));
    const bj = $('#c-jugar', caja);
    if (bj) bj.onclick = () => {
      cerrarModal();
      const acc = { tipo: 'jugarDesarrollo', carta: tipo };
      if (tipo === 'tesoro') acc.recursos = eleccion;
      if (tipo === 'embargo') acc.recurso = eleccion;
      app.modo = null;
      jugar(acc);
    };
  };
  abrirModal('', { clase: 'ancho' });
  $('#modal').dataset.tipo = 'carta';
  dibujar();
}

// ---------------------------------------------------------------- comercio

let pestanaComercio = 'banco';
const tratoNuevo = () => ({ da: vacio(), pide: vacio(), para: app.e.orden.filter((id) => id !== app.yo) });
let trato = null;
let cambio = { da: null, recibe: null };

function abrirComercio() {
  // cada vez que se abre, la ventana empieza limpia (Rizo): cantidades en 0, a todos, sin cambio a medias
  if (!app.oferta) trato = tratoNuevo();
  cambio = { da: null, recibe: null };
  abrirModal('', { clase: 'ancho' });
  $('#modal').dataset.tipo = 'comercio';
  pintarComercio();
}

function pintarComercio() {
  if (!modalAbierto('comercio')) return;
  const e = app.e, yo = app.yo;
  const j = jugadorPorId(e, yo);
  const caja = $('#modal-caja');
  const tabs = `<div class="pestanas"><button data-p="banco" class="${pestanaComercio === 'banco' ? 'sel' : ''}">Banco y puertos</button><button data-p="jug" class="${pestanaComercio === 'jug' ? 'sel' : ''}">Con jugadores</button></div>`;
  let cuerpo;
  if (pestanaComercio === 'banco') {
    const tasas = Object.fromEntries(RECURSOS.map((r) => [r, tasaBanco(e, yo, r)]));
    const sinBanco = Object.fromEntries(RECURSOS.map((r) => [r, e.banco ? e.banco[r] < 1 : false]));
    if (cambio.da && j.recursos[cambio.da] < tasas[cambio.da]) cambio.da = null;
    const ok = cambio.da && cambio.recibe && cambio.da !== cambio.recibe;
    cuerpo = `<div class="banco"><div><div class="sub">Doy</div>${eleccionRecurso('da', cambio.da, Object.fromEntries(RECURSOS.map((r) => [r, j.recursos[r] < tasas[r]])), Object.fromEntries(RECURSOS.map((r) => [r, `${tasas[r]}:1`])))}</div>
      <div><div class="sub">Recibo</div>${eleccionRecurso('recibe', cambio.recibe, { ...sinBanco, ...(cambio.da ? { [cambio.da]: true } : {}) })}</div>
      <p class="nota">El banco cambia 4 iguales por 1. Con un poblado en un puerto: 3:1, o 2:1 del recurso del puerto.</p>
      <div class="botones"><button class="oro" id="b-cambiar" ${ok ? '' : 'disabled'}>${ok ? `Cambiar ${tasas[cambio.da]} ${NOMBRE_RECURSO[cambio.da].toLowerCase()} por 1 ${NOMBRE_RECURSO[cambio.recibe].toLowerCase()}` : 'Elige qué das y qué recibes'}</button></div></div>`;
  } else if (e.comercio) {
    cuerpo = '<div id="oferta-viva"></div>';
  } else {
    const quedan = e.config.maxOfertasPorTurno - e.ofertasTurno;
    const t = trato;
    const totalDa = RECURSOS.reduce((s, r) => s + t.da[r], 0), totalPide = RECURSOS.reduce((s, r) => s + t.pide[r], 0);
    const rivales = e.orden.filter((id) => id !== yo);
    const ok = totalDa && totalPide && t.para.length && quedan > 0 && !RECURSOS.some((r) => t.da[r] && t.pide[r]);
    cuerpo = `<div class="trato"><div class="col"><div class="sub">Doy</div>${selectorCantidades('da', t.da, j.recursos, Object.fromEntries(RECURSOS.map((r) => [r, `tienes ${j.recursos[r]}`])))}</div>
      <div class="col"><div class="sub">Pido</div>${selectorCantidades('pide', t.pide, Object.fromEntries(RECURSOS.map((r) => [r, 9])))}</div>
      <div class="col para"><div class="sub">A quién</div>${rivales.map((id) => `<button class="quien ${t.para.includes(id) ? 'sel' : ''}" data-id="${id}"><span class="punto" style="background:${COLORES_JUGADOR[jugadorPorId(e, id).color][0]}"></span>${nombre(id)}</button>`).join('')}
      <p class="nota">Ofertas que te quedan: ${quedan} de ${e.config.maxOfertasPorTurno}. Cada una dura ${RELOJ_OFERTA} s.</p></div></div>
      <div class="botones"><button class="oro" id="t-ofrecer" ${ok ? '' : 'disabled'}>${quedan > 0 ? 'Ofrecer trato' : 'Ya no te quedan ofertas'}</button></div>`;
  }
  caja.innerHTML = `<h2>Comerciar</h2>${tabs}${cuerpo}`;
  $$('.pestanas button', caja).forEach((b) => (b.onclick = () => { pestanaComercio = b.dataset.p; pintarComercio(); }));
  $$('[data-ele="da"] button', caja).forEach((b) => (b.onclick = () => { cambio.da = b.dataset.r; if (cambio.recibe === cambio.da) cambio.recibe = null; pintarComercio(); }));
  $$('[data-ele="recibe"] button', caja).forEach((b) => (b.onclick = () => { cambio.recibe = b.dataset.r; pintarComercio(); }));
  const bc = $('#b-cambiar', caja);
  if (bc) bc.onclick = () => { jugar({ tipo: 'comerciarBanco', da: cambio.da, recibe: cambio.recibe }); setTimeout(pintarComercio, 0); };
  if (pestanaComercio === 'jug' && !e.comercio) {
    $$('[data-sel="da"] .fila-sel', caja).forEach((f) => {
      const r = f.dataset.r;
      f.querySelector('.menos').onclick = () => { trato.da[r]--; pintarComercio(); };
      f.querySelector('.mas').onclick = () => { trato.da[r]++; trato.pide[r] = 0; pintarComercio(); };
    });
    $$('[data-sel="pide"] .fila-sel', caja).forEach((f) => {
      const r = f.dataset.r;
      f.querySelector('.menos').onclick = () => { trato.pide[r]--; pintarComercio(); };
      f.querySelector('.mas').onclick = () => { trato.pide[r]++; trato.da[r] = 0; pintarComercio(); };
    });
    $$('.quien', caja).forEach((b) => (b.onclick = () => {
      const id = b.dataset.id;
      trato.para = trato.para.includes(id) ? trato.para.filter((x) => x !== id) : [...trato.para, id];
      pintarComercio();
    }));
    const bo = $('#t-ofrecer', caja);
    if (bo) bo.onclick = () => jugar({ tipo: 'proponerOferta', para: trato.para.slice(), da: { ...trato.da }, pide: { ...trato.pide } });
  }
  if (e.comercio) pintarOferta();
}

/** Reloj de una oferta contra bots (tuya o de un bot): 45 s; los bots contestan en 1 a 3 s. */
function iniciarRelojOferta() {
  const e = app.e;
  const version = e.ofertasTurno, de = e.comercio.de;
  app.oferta = { vence: Date.now() + RELOJ_OFERTA * 1000, contras: e.comercio.contraofertas || 0, reloj: setInterval(() => {
    if (!app.e.comercio || app.e.ofertasTurno !== version) return detenerRelojOferta();
    if (Date.now() >= app.oferta.vence) {
      if (de === app.yo && !app.auto) aviso('Se acabó el tiempo de la oferta');
      ejecutar(de, { tipo: 'cancelarOferta' });
      return;
    }
    pintarOferta();
    // también la muestra si al llegar había otra ventana abierta, en cuanto se cierra
    ofertaRecibida();
  }, 250), respuestas: [] };
  // cada bot contesta con un retraso de 1 a 3 s y una frase rápida
  const [a, b] = vel().respuesta;
  for (const id of Object.keys(e.comercio.respuestas)) {
    if (!juegaSolo(id)) continue;
    app.oferta.respuestas.push(setTimeout(async () => {
      if (!app.e.comercio || app.e.ofertasTurno !== version || app.e.comercio.respuestas[id] !== 'pendiente' || !juegaSolo(id)) return;
      const r = await pedirJugada(id);
      if (!app.e.comercio || app.e.ofertasTurno !== version) return;
      const acc = r.accion?.tipo === 'responderOferta' ? r.accion : { tipo: 'responderOferta', acepta: false };
      ejecutar(id, acc);
    }, a + Math.random() * (b - a)));
  }
  if (de !== app.yo || app.auto) return;
  pestanaComercio = 'jug';
  if (!modalAbierto('comercio')) abrirComercio(); else pintarComercio();
}

function detenerRelojOferta() {
  if (!app.oferta) return;
  clearInterval(app.oferta.reloj);
  app.oferta.respuestas.forEach(clearTimeout);
  app.oferta = null;
  if (modalAbierto('comercio')) { trato = tratoNuevo(); pintarComercio(); }
}

function pintarOferta() {
  const cont = $('#oferta-viva');
  const c = app.e.comercio;
  if (!cont || !c || !app.oferta) return;
  const seg = Math.max(0, Math.ceil((app.oferta.vence - Date.now()) / 1000));
  // las filas solo se rehacen cuando cambia una respuesta; el reloj se actualiza aparte
  // (así un toque nunca cae en un botón que se está rehaciendo)
  const clave = JSON.stringify(c);
  if (cont.dataset.clave !== clave) {
    cont.dataset.clave = clave;
    const mano = jugadorPorId(app.e, app.yo).recursos;
    const filas = Object.entries(c.respuestas).map(([id, r]) => {
      const t = r === 'contra' ? c.contras[id] : null;
      const puede = !t || RECURSOS.every((x) => mano[x] >= (t.da[x] || 0));
      const texto = { pendiente: 'Pensando…', acepta: FRASES.trato, rechaza: FRASES.niLoco, contra: FRASES.contra }[r];
      // "No tengo" sale siempre junto a "Cerrar trato" (Rizo): le contesta que no a quien aceptó o contraofreció
      const boton = r === 'acepta' || r === 'contra' ? `<span class="resp-btns"><button class="sec chico" data-nt="${id}">${FRASES.noTengo}</button><button class="oro chico" data-con="${id}" ${puede ? '' : 'disabled'}>Cerrar trato</button></span>` : '';
      const det = t ? `<div class="contra-det"><span>Das</span>${costo(t.da)}<span>Recibes</span>${costo(t.pide)}</div>` : '';
      return `<div class="resp${t ? ' con-contra' : ''}"><span class="punto" style="background:${COLORES_JUGADOR[jugadorPorId(app.e, id).color][0]}"></span><span class="rn">${nombre(id)}</span><span class="rr ${r}">${texto}</span>${boton}</div>${det}`;
    }).join('');
    cont.innerHTML = `<div class="oferta"><div class="oferta-res"><span>Das</span>${costo(c.da)}<span>Pides</span>${costo(c.pide)}</div>
      <div class="reloj"><div class="barra"></div><span></span></div>${filas}
      <div class="botones"><button class="sec" id="o-cancelar">Retirar oferta</button></div></div>`;
    $$('[data-con]', cont).forEach((b) => (b.onclick = () => jugar({ tipo: 'cerrarOferta', con: b.dataset.con })));
    $$('[data-nt]', cont).forEach((b) => (b.onclick = () => jugar({ tipo: 'declinarTrato', con: b.dataset.nt })));
    $('#o-cancelar', cont).onclick = () => jugar({ tipo: 'cancelarOferta' });
  }
  $('.reloj .barra', cont).style.width = `${Math.min(1, seg / RELOJ_OFERTA) * 100}%`;
  const txt = `${seg} s`;
  if ($('.reloj span', cont).textContent !== txt) $('.reloj span', cont).textContent = txt;
}

// ---------------------------------------------------------------- zoom y arrastre del tablero

/** Unidades del tablero por pixel de pantalla (el SVG se ajusta sin deformar, por el lado más justo). */
function unidadesPorPx() {
  const svg = $('#tablero');
  return svg.clientWidth && svg.clientHeight ? Math.max(app.vb[2] / svg.clientWidth, app.vb[3] / svg.clientHeight) : 1;
}

function aplicarViewBox() {
  $('#tablero').setAttribute('viewBox', app.vb.map((n) => n.toFixed(1)).join(' '));
  const zoom = app.base[2] / app.vb[2];
  $('#zoom-menos').disabled = $('#zoom-100').disabled = zoom < 1.02;
  $('#zoom-mas').disabled = zoom > ZOOM_MAX - 0.02;
  acomodarZoom();
}

function puntoSVG(cx, cy) {
  const svg = $('#tablero');
  const pt = svg.createSVGPoint();
  pt.x = cx; pt.y = cy;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

const ZOOM_MAX = 3.5;

/** Los botones de zoom van en la franja vacía junto a la isla: abajo en fila si sobra alto, a la derecha si sobra ancho. */
function acomodarZoom() {
  const svg = $('#tablero');
  if (!app.base || !svg.clientHeight) return;
  $('#zoom-btns').classList.toggle('fila', svg.clientWidth / svg.clientHeight < app.base[2] / app.base[3]);
  acomodarPremios();
}

/** Los premios van abajo a la izquierda, tan grandes como quepan sin tocar el marco del mar (lados a 60°). */
function acomodarPremios() {
  const cont = $('#premios'), svg = $('#tablero');
  if (cont.hidden || !app.base || !svg.clientHeight) return;
  const ORILLA = 4, HUECO = 5, AIRE = 8, MIN = 38, MAX = 104;
  const cw = svg.clientWidth, ch = svg.clientHeight;
  const escala = Math.min(cw / app.base[2], ch / app.base[3]);
  const w = app.base[2] * escala, h = app.base[3] * escala;
  const debajo = (ch - h) / 2; // franja libre bajo el mar
  const cabe = (alto) => {
    const sube = alto + ORILLA + 5 - debajo; // cuánto se mete a la altura del mar
    const derecha = ORILLA + 2 * Math.round((alto * 5) / 7.4) + HUECO + AIRE;
    return sube <= 0 ? derecha <= cw / 2 : derecha <= cw / 2 - w / 4 - (w / 4) * (sube / (h / 2));
  };
  let alto = MAX;
  while (alto > MIN && !cabe(alto)) alto--;
  cont.style.setProperty('--alto', `${alto}px`);
  cont.classList.toggle('chico', alto < 56);
}

function zoomEn(cx, cy, factor) {
  const p = puntoSVG(cx, cy);
  const [x, y, w, h] = app.vb;
  const nw = Math.min(app.base[2], Math.max(app.base[2] / ZOOM_MAX, w / factor));
  const nh = nw * (h / w);
  let nx = p.x - (p.x - x) * (nw / w), ny = p.y - (p.y - y) * (nh / h);
  app.vb = limitar([nx, ny, nw, nh]);
  aplicarViewBox();
  repintarResaltados();
}
// al acercar, los resaltados se recalculan para seguir del tamaño de un dedo
let repintarPendiente = null;
function repintarResaltados() { clearTimeout(repintarPendiente); repintarPendiente = setTimeout(() => { if (app.e && resaltado().total) pintar(); }, 120); }
function limitar([x, y, w, h]) {
  const [bx, by, bw, bh] = app.base;
  x = Math.min(Math.max(x, bx), bx + bw - w);
  y = Math.min(Math.max(y, by), by + bh - h);
  return [x, y, w, h];
}

function enlazarTablero() {
  const svg = $('#tablero');
  const punteros = new Map();
  let inicio = null, movio = false, pinza = null;
  svg.addEventListener('pointerdown', (ev) => {
    svg.setPointerCapture(ev.pointerId);
    punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (punteros.size === 1) { inicio = { x: ev.clientX, y: ev.clientY, vb: app.vb.slice() }; movio = false; }
    if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      pinza = { d: Math.hypot(a.x - b.x, a.y - b.y), vb: app.vb.slice() };
      movio = true;
    }
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!punteros.has(ev.pointerId)) return;
    punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (punteros.size === 2 && pinza) {
      const [a, b] = [...punteros.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      app.vb = pinza.vb.slice();
      zoomEn((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinza.d);
      return;
    }
    if (!inicio) return;
    const dx = ev.clientX - inicio.x, dy = ev.clientY - inicio.y;
    if (Math.hypot(dx, dy) > 8) movio = true;
    if (movio && app.vb[2] < app.base[2] - 1) {
      const escala = unidadesPorPx();
      const [, , w, h] = inicio.vb;
      app.vb = limitar([inicio.vb[0] - dx * escala, inicio.vb[1] - dy * escala, w, h]);
      aplicarViewBox();
    }
  });
  const fin = (ev) => {
    if (!punteros.has(ev.pointerId)) return;
    punteros.delete(ev.pointerId);
    if (punteros.size < 2) pinza = null;
    if (punteros.size === 0) {
      if (!movio && ev.type === 'pointerup') { const p = puntoSVG(ev.clientX, ev.clientY); tocarTablero(p.x, p.y); }
      inicio = null;
    }
  };
  svg.addEventListener('pointerup', fin);
  svg.addEventListener('pointercancel', fin);
  svg.addEventListener('wheel', (ev) => { ev.preventDefault(); zoomEn(ev.clientX, ev.clientY, ev.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  // botones: acercan o alejan desde el centro de lo que se ve
  const zoomCentro = (factor) => {
    const r = svg.getBoundingClientRect();
    zoomEn(r.left + r.width / 2, r.top + r.height / 2, factor);
  };
  $('#zoom-mas').onclick = () => zoomCentro(1.4);
  $('#zoom-menos').onclick = () => zoomCentro(1 / 1.4);
  $('#zoom-100').onclick = () => { app.vb = app.base.slice(); aplicarViewBox(); repintarResaltados(); };
  // que el botón no se quede con el foco (si no, la barra espaciadora lo volvería a tocar)
  $$('#zoom-btns button').forEach((btn) => btn.addEventListener('click', () => btn.blur()));
}

// ---------------------------------------------------------------- botones y teclado

function salirAlInicio(pantalla = 'portada') {
  musicaRobo(false);
  cancelarProgramado();
  clearTimeout(app.relojArmado?.t); app.relojArmado = null;
  detenerRelojOferta();
  app.e = null;
  $('#juego').hidden = true;
  mostrarPantalla(pantalla);
}

function menu() {
  const enLinea = app.enLinea;
  const caja = abrirModal(`<h2>Menú</h2>${enLinea ? `<p class="nota">Sala <b>${app.sala?.codigo || ''}</b>. La partida la guarda el servidor: si se corta la conexión, vuelves a tu asiento solo.</p>` : '<label class="campo">Velocidad de los bots <select id="m-vel"><option value="lenta">Lenta</option><option value="normal">Normal</option><option value="rapida">Instantánea</option></select></label>'}
    <div class="fila-sonido"><button class="sec" id="m-musica"></button><input type="range" id="m-vol-musica" min="0" max="100" step="5" value="${Math.round(volumenMusica() * 100)}" aria-label="Volumen de la música"><button class="sec" id="m-sonido"></button><input type="range" id="m-volumen" min="0" max="100" step="5" value="${Math.round(volumen() * 100)}" aria-label="Volumen de los efectos"></div>
    <p class="nota creditos-musica">Música: «Saguaro Hexagonal Fondo» y «Saguaro Hexagonal Robo», de RIZOAK21.</p>
    <div class="menu-botones">
      <button class="sec" id="m-costos">Carta de costos</button>
      <button class="sec" id="m-cartas" title="Para qué sirve cada carta de desarrollo">Cartas de desarrollo</button>
      <button class="sec" id="m-comentario">Dejar un comentario</button>
      <button class="sec" id="m-aviso">Aviso legal</button>
    </div>
    ${enLinea ? '<p class="nota">Si sales de la sala, un bot Medio juega por ti. Puedes volver con el código.</p>' : '<p class="nota">La partida se guarda sola en este aparato después de cada jugada.</p>'}
    <div class="botones"><button class="sec" id="m-salir">${enLinea ? 'Salir de la sala' : 'Salir al inicio'}</button><button class="oro" id="m-seguir">Seguir jugando</button></div>`);
  $('#modal').dataset.tipo = 'menu';
  if (!enLinea) {
    $('#m-vel', caja).value = app.prefs.velocidad;
    $('#m-vel', caja).onchange = (ev) => { app.prefs.velocidad = ev.target.value; localStorage.setItem(PREFS, JSON.stringify(app.prefs)); };
  }
  const pintarSonido = () => {
    $('#m-musica', caja).textContent = musicaActiva() ? 'Música: sí' : 'Música: no';
    $('#m-sonido', caja).textContent = sonidoActivo() ? 'Efectos: sí' : 'Efectos: no';
    pintarBotonSonido();
  };
  pintarSonido();
  $('#m-musica', caja).onclick = () => { ponerMusica(!musicaActiva()); pintarSonido(); };
  $('#m-vol-musica', caja).oninput = (ev) => { ponerVolumenMusica(ev.target.value / 100); pintarSonido(); };
  $('#m-sonido', caja).onclick = () => { ponerSonido(!sonidoActivo()); pintarSonido(); };
  $('#m-volumen', caja).oninput = (ev) => { ponerVolumen(ev.target.value / 100); pintarSonido(); };
  $('#m-volumen', caja).onchange = () => { if (silencio()) { ponerSilencio(false); pintarSonido(); } sonar('prueba'); };
  $('#m-costos', caja).onclick = costos;
  $('#m-cartas', caja).onclick = cartasDesarrollo;
  $('#m-comentario', caja).onclick = comentarioDurante;
  $('#m-aviso', caja).onclick = avisoLegal;
  $('#m-salir', caja).onclick = () => { cerrarModal(); if (enLinea) salirDeLinea(true); else salirAlInicio(); };
  $('#m-seguir', caja).onclick = cerrarModal;
}

/** Tutorial con dibujos: se abre desde la portada o sobre el mapa y recuerda en qué página ibas. */
function tutorial() {
  const e = $('#juego').hidden ? null : app.e;
  const c = e?.config || CONFIG_DEFECTO;
  const caja = abrirModal('', { clase: 'tutorial' });
  $('#modal').dataset.tipo = 'tutorial';
  app.tutorial = montarTutorial(caja, {
    pagina: app.paginaTutorial || 0,
    reglas: { puntos: c.puntosParaGanar, doble: c.repartoDoble, porTurno: e ? topeDesarrollo(e) : 1 },
    alCambiar: (n) => { app.paginaTutorial = n; },
    final: e ? 'Volver a la partida' : 'Crear mi partida',
    alTerminar: () => { cerrarModal(); if (!e) mostrarPantalla('inicio'); },
  });
  if (e && !app.enLinea) cancelarProgramado();
}
/** Al cerrar el tutorial contra bots, la partida sigue donde se quedó. */
function seguirTrasTutorial() {
  app.tutorial = null;
  if (app.e && !app.enLinea && !$('#juego').hidden && app.e.fase !== 'fin') avanzar();
}

/** El botón de la bocina: con ondas si suena, con tache si está en silencio. */
function pintarBotonSonido() {
  const b = $('#btn-sonido');
  const si = !silencio() && (sonidoActivo() || musicaActiva());
  b.classList.toggle('mudo', !si);
  b.setAttribute('aria-pressed', String(si));
  b.title = si ? 'Silenciar' : 'Activar el sonido';
}

/** Aviso legal: proyecto independiente, sin relación con otros juegos de mesa ni sus dueños. */
function avisoLegal() {
  const caja = abrirModal(`<h2>Aviso legal</h2>
    <div class="aviso-legal">
      <p><b>Saguaro Hexagonal</b> es un juego hecho por aficionados para jugar entre amigos. Es gratis, no tiene anuncios ni cobros y no tiene fines de lucro.</p>
      <p>Es un proyecto independiente: no está afiliado, patrocinado ni aprobado por ninguna editorial, empresa o autor de juegos de mesa. Si algún nombre o término se parece al de otro juego, es coincidencia o una referencia general al género. Los nombres y marcas de otros juegos pertenecen a sus dueños.</p>
      <p>El código, las ilustraciones, los nombres y los textos de este juego son propios. No contiene código, arte, logotipos ni textos de reglamento de otros juegos de mesa. Las mecánicas generales (tirar dados, juntar recursos, construir y comerciar) son comunes a muchos juegos.</p>
      <p>La música, «Saguaro Hexagonal Fondo» y «Saguaro Hexagonal Robo», es de <b>RIZOAK21</b>, hecha para este juego con ayuda de herramientas de inteligencia artificial. No usa melodías ni grabaciones de otros.</p>
      <p>Usa <b>Three.js</b> (licencia MIT) para los dados 3D. El código del juego se comparte con licencia GPL-3.0.</p>
      <p><b>Uso bajo tu propia responsabilidad.</b> El juego se ofrece tal como está, sin garantías de ningún tipo: puede tener fallas, perder una partida o dejar de funcionar. El uso que cada quien le dé es responsabilidad de quien lo usa. El chat no tiene filtro: es para amigos y aquí se habla como en Sonora, así que puede haber lenguaje fuerte o golpeado. Si eso te molesta, mejor no lo uses. Lo que los jugadores escriben en el chat, sus nombres y sus comentarios es responsabilidad de quien lo escribe, no del creador del juego.</p>
      <p>Si tienes derechos sobre algo de este juego y crees que hay un problema, escríbenos y lo revisamos o lo quitamos.</p>
    </div>
    <div class="botones"><button class="sec" id="aviso-escribir">Escribir al creador</button><button class="oro" id="aviso-ok">Entendido</button></div>`, { clase: 'legal' });
  $('#modal').dataset.tipo = 'aviso';
  $('#aviso-escribir', caja).onclick = comentarioDurante;
  $('#aviso-ok', caja).onclick = cerrarModal;
}

// ---------------------------------------------------------------- comentarios para mejorar el juego

/** Lo que va solo con el comentario: aparato, versión y en qué punto de la partida estabas. */
function contextoComentario() {
  const e = app.e;
  const c = { ...contextoAparato(), enLinea: !!app.enLinea };
  if (app.enLinea && app.sala?.codigo) c.sala = app.sala.codigo;
  if (e) {
    c.jugadores = e.jugadores.length;
    c.turno = e.turno;
    c.fase = String(e.fase || '');
    c.meta = e.config?.puntosParaGanar ?? 10;
    const bots = e.jugadores.filter((j) => j.tipo === 'bot').map((j) => DIFICULTADES[j.dificultad] || j.dificultad);
    if (bots.length) c.bots = bots.join(', ');
    if (app.yo) c.puntos = puntos(e, app.yo);
    if (e.ganador) c.gano = e.ganador === app.yo ? 'yo' : 'otro';
  }
  return c;
}

/** Firma del comentario: tu nombre en el juego (se puede cambiar o dejar vacío). */
const firmaComentario = () => nombreParaSala() || (app.yo && app.e ? nombre(app.yo) : '');

function avisoEnviado(r) {
  if (r.ok) toast('¡Gracias! Tu comentario ya llegó.', 2600);
  else if (r.pendiente && r.servidor) toast('El buzón no respondió: tu comentario quedó guardado y se manda solo más tarde.', 4200);
  else if (r.pendiente) toast('Sin conexión: tu comentario se manda solo cuando vuelva el internet.', 3600);
}

/** Durante la partida (desde el menú): algo que falló, una idea u otra cosa, con el turno en que pasó. */
function comentarioDurante() {
  const turno = app.e?.turno;
  const caja = abrirModal(`<h2>Dejar un comentario</h2>
    <p class="nota">Le llega al creador del juego para mejorarlo. Va con ${turno ? `el turno (${turno}) y ` : ''}el tipo de aparato, nada más.</p>
    <div class="campo">¿Qué es? <div class="segmentos com-tipo"><button type="button" data-c="falla" class="sel">Algo falló</button><button type="button" data-c="idea">Una idea</button><button type="button" data-c="otro">Otra cosa</button></div></div>
    <label class="campo com-campo">Cuéntanos <textarea id="com-texto" maxlength="1000" rows="3" placeholder="Qué pasó, qué esperabas o qué se te ocurre"></textarea></label>
    <label class="campo com-firma">Firma <input id="com-nombre" maxlength="40" placeholder="Opcional" autocomplete="nickname"></label>
    <p class="nota com-error" id="com-error" aria-live="polite" hidden></p>
    <div class="botones"><button class="sec" id="com-cancelar">Cancelar</button><button class="oro" id="com-mandar">Mandar</button></div>`, { clase: 'comentario' });
  $('#modal').dataset.tipo = 'comentario';
  let categoria = 'falla';
  $$('.com-tipo button', caja).forEach((b) => (b.onclick = () => { categoria = b.dataset.c; $$('.com-tipo button', caja).forEach((x) => x.classList.toggle('sel', x === b)); }));
  $('#com-nombre', caja).value = firmaComentario();
  // si otra ventana del juego tapa ésta (un descarte, una oferta), lo escrito no se pierde
  const t = $('#com-texto', caja);
  t.value = app.borradorComentario || '';
  t.oninput = () => { app.borradorComentario = t.value; };
  $('#com-cancelar', caja).onclick = cerrarModal;
  $('#com-mandar', caja).onclick = async (ev) => {
    const texto = $('#com-texto', caja).value.trim();
    const err = $('#com-error', caja);
    if (!texto) { err.textContent = 'Escribe algo antes de mandarlo.'; err.hidden = false; $('#com-texto', caja).focus(); return; }
    ev.target.disabled = true;
    const r = await enviarComentario({ tipo: 'durante', categoria, texto, nombre: $('#com-nombre', caja).value.trim(), contexto: contextoComentario() });
    if (r.error) { err.textContent = r.error; err.hidden = false; ev.target.disabled = false; return; }
    app.borradorComentario = '';
    if (modalAbierto('comentario')) cerrarModal();
    avisoEnviado(r);
  };
  if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#com-texto', caja)?.focus({ preventScroll: true }), 50);
}

const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const QUE_TAL = ['', 'Mala', 'Regular', 'Buena', 'Muy buena', '¡Excelente!'];
const estrellasHtml = (n = 0) => `<div class="estrellas" role="radiogroup" aria-label="¿Qué tal la partida? De 1 a 5 estrellas">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="${i === n}" class="estrella ${i <= n ? 'on' : ''}" data-e="${i}" aria-label="${i} de 5: ${QUE_TAL[i]}" title="${QUE_TAL[i]}">${ESTRELLA}</button>`).join('')}</div>`;
/** Para no pedir la opinión dos veces de la misma partida. */
const claveOpinion = () => `${app.sala?.codigo || 'local'}:${app.e?.turno}:${app.e?.ganador}`;

/** Al terminar (desde la ventana de resultados): estrellas, lo que gustó y lo que mejorarías. Al mandar, vuelve a los resultados. */
function opinionFinal(estrellas = 0) {
  const caja = abrirModal(`<h2>¿Qué tal la partida?</h2>
    <div class="com-estrellas">${estrellasHtml(estrellas)}<span id="com-que-tal">${QUE_TAL[estrellas]}</span></div>
    <div class="com-dos">
      <label class="campo com-campo">Lo que más te gustó <textarea id="com-gusto" maxlength="1000" rows="2" placeholder="Opcional"></textarea></label>
      <label class="campo com-campo">Lo que mejorarías <textarea id="com-mejora" maxlength="1000" rows="2" placeholder="Opcional"></textarea></label>
    </div>
    <label class="campo com-firma">Firma <input id="com-nombre" maxlength="40" placeholder="Opcional" autocomplete="nickname"></label>
    <p class="nota com-error" id="com-error" aria-live="polite" hidden></p>
    <div class="botones"><button class="sec" id="com-volver">Volver</button><button class="oro" id="com-mandar">Mandar</button></div>`, { clase: 'comentario' });
  $('#modal').dataset.tipo = 'opinion';
  let n = estrellas;
  const marcar = () => {
    $$('.estrella', caja).forEach((b) => { const i = Number(b.dataset.e); b.classList.toggle('on', i <= n); b.setAttribute('aria-checked', String(i === n)); });
    $('#com-que-tal', caja).textContent = QUE_TAL[n];
  };
  $$('.estrella', caja).forEach((b) => (b.onclick = () => { n = Number(b.dataset.e); marcar(); }));
  $('#com-nombre', caja).value = firmaComentario();
  $('#com-volver', caja).onclick = () => { cerrarModal(); victoria(); };
  $('#com-mandar', caja).onclick = async (ev) => {
    const gusto = $('#com-gusto', caja).value.trim(), mejora = $('#com-mejora', caja).value.trim();
    const err = $('#com-error', caja);
    if (!n && !gusto && !mejora) { err.textContent = 'Elige las estrellas o escribe algo.'; err.hidden = false; return; }
    ev.target.disabled = true;
    const r = await enviarComentario({ tipo: 'final', estrellas: n, gusto, mejora, nombre: $('#com-nombre', caja).value.trim(), contexto: contextoComentario() });
    if (r.error) { err.textContent = r.error; err.hidden = false; ev.target.disabled = false; return; }
    app.opinionDada = claveOpinion();
    avisoEnviado(r);
    if (modalAbierto('opinion')) { cerrarModal(); victoria(); }
  };
}

/** El anfitrión cambia la dificultad de un bot en línea: es público, entra en la siguiente ronda,
 *  nunca durante su turno y como máximo una vez por bot en cada ronda. */
function cambiarNivelBot(id) {
  const e = app.e, j = jugadorPorId(e, id);
  if (!j) return;
  let motivo = '';
  if (jugadorEnTurno(e) === app.yo) motivo = 'No se puede durante tu turno.';
  else if (app.cambiadosRonda.includes(id)) motivo = `${j.nombre} ya cambió de dificultad en esta ronda.`;
  const actual = app.cambiosNivel[id] || app.niveles[id];
  const caja = abrirModal(`<h2>Dificultad de ${j.nombre}</h2><p class="nota">Todos ven el cambio y entra en vigor al empezar la siguiente ronda. Uno por bot en cada ronda.</p>
    ${motivo ? `<p>${motivo}</p>` : `<div class="niveles">${NIVELES.map((n) => `<button type="button" class="${n === actual ? 'oro' : 'sec'}" data-n="${n}" ${n === actual ? 'disabled' : ''}>${DIFICULTADES[n]}</button>`).join('')}</div>`}`);
  $('#modal').dataset.tipo = 'nivel';
  $$('[data-n]', caja).forEach((b) => (b.onclick = () => { cerrarModal(); app.red?.mandar({ t: 'nivelBot', id, dificultad: b.dataset.n }); }));
}

function costos() {
  abrirModal('<img class="img-costos" src="diseño/Carta de costos.png" alt="Costos de construcción: camino = madera + arcilla; poblado = madera + arcilla + lana + heno; ciudad = 2 heno + 3 mineral; carta de desarrollo = lana + heno + mineral.">', { clase: 'costos' });
  $('#modal').dataset.tipo = 'costos';
}

// Carta de las cartas de desarrollo: para qué sirve cada una, al estilo de la carta de costos.
const USO_CARTAS = [
  ['perroGuardian', 'Mueve el mapache a otra ficha y quítale 1 carta al azar a alguien con casa junto a ella. Sirve también antes de tirar los dados. Cuenta para La jauría.'],
  ['obraPublica', 'Pon 2 caminos en el tablero sin pagar nada.'],
  ['tesoro', 'Toma 2 cartas de recurso del banco, las que quieras (pueden ser iguales).'],
  ['monumento', 'Vale 1 punto. No se juega ni se enseña: se queda en tu mano y los demás no lo cuentan hasta el final.'],
  ['embargo', 'Di un recurso: cada jugador te entrega todas las cartas que tenga de ese recurso.'],
];
const USO_PREMIOS = [
  ['jauria', 'Para quien juegue primero 3 perros guardianes. Si otro llega a tener más perros jugados, se la lleva.'],
  ['granCamino', 'Para quien tenga primero 5 caminos seguidos. Si otro hace uno más largo, se lo lleva. Una casa ajena a la mitad corta tu camino.'],
];

function cartasDesarrollo() {
  const e = app.e;
  const grande = (e?.jugadores?.length || 4) >= 5;
  const mazo = TABLEROS[grande ? 'grande' : 'base'].desarrollo;
  const total = Object.values(mazo).reduce((a, b) => a + b, 0);
  const libre = !!e?.config?.mazoIlimitado;
  const tope = e ? topeDesarrollo(e) : 1;
  const fila = ([tipo, uso], lado) => `<div class="cr-fila${CARTAS[tipo].especial ? ' esp' : ''}${tipo === 'perroGuardian' ? ' ancha' : ''}"><span class="cr-pic" style="background-image:url('arte/cartas/${CARTAS[tipo].arte}.webp')"></span><div class="cr-txt"><div class="cr-cab"><b>${CARTAS[tipo].titulo}</b><span>${lado}</span></div><p>${uso}</p></div></div>`;
  const cuantas = (n) => (libre ? 'Sin límite' : n === 1 ? '1 en el mazo' : `${n} en el mazo`);
  const porTurno = tope === 0 ? 'Juega las que quieras en tu turno' : tope === 1 ? 'Juega 1 por turno' : `Juega hasta ${tope} por turno`;
  const recien = e?.config?.desarrolloRecienComprada ? '' : ', nunca la que compraste en ese turno';
  abrirModal(`<div class="carta-reglas">
    <div class="cr-titulo">Cartas de desarrollo</div>
    <p class="cr-sub">Cuestan lana + heno + mineral · ${libre ? 'mazo sin límite' : `mazo de ${total} cartas`}</p>
    <div class="cr-lista">${USO_CARTAS.map((c) => fila(c, c[0] === 'monumento' ? `1 punto · ${cuantas(mazo[c[0]])}` : cuantas(mazo[c[0]]))).join('')}
      <div class="cr-sep">Premios · solo hay uno de cada uno</div>
      ${USO_PREMIOS.map((c) => fila(c, '2 puntos')).join('')}</div>
    <p class="cr-pie">${porTurno}, antes o después de tirar los dados${recien}.</p>
  </div>`, { clase: 'costos cartas-reglas' });
  $('#modal').dataset.tipo = 'cartasDesarrollo';
}

function enlazarJuego() {
  $('#btn-tirar').onclick = () => jugar({ tipo: 'tirarDados' });
  $('#btn-fin').onclick = () => {
    if (app.e?.fase === 'fin') return victoria();
    app.modo = null;
    const l = legales();
    jugar(l.find((a) => a.tipo === 'pasar') || { tipo: 'terminarTurno' });
  };
  for (const que of ['camino', 'poblado', 'ciudad']) {
    $(`#btn-${que}`).onclick = () => { app.modo = app.modo?.tipo === que ? null : { tipo: que }; pintar(); };
  }
  $('#btn-carta').onclick = () => { app.modo = null; jugar({ tipo: 'comprarDesarrollo' }); };
  $('#btn-comerciar').onclick = () => { app.modo = null; abrirComercio(); };
  $('#btn-menu').onclick = menu;
  $('#btn-sonido').onclick = () => {
    if (!sonidoActivo() && !musicaActiva()) { ponerMusica(true); ponerSonido(true); } // todo estaba apagado en el menú
    else ponerSilencio(!silencio());
    pintarBotonSonido();
  };
  pintarBotonSonido();
  $('#btn-auto').onclick = () => ponerAuto(!app.auto);
  $('#jugadores').addEventListener('click', (ev) => {
    // el anfitrión en línea toca el recuadro de un bot (o su nivel) para cambiarle la dificultad
    const b = ev.target.closest('[data-nivel]') || ev.target.closest('.jug');
    const id = b?.dataset.nivel || b?.dataset.jug;
    if (app.enLinea && app.soyAnfitrion && id && jugadorPorId(app.e, id)?.tipo === 'bot') cambiarNivelBot(id);
  });
  $('#btn-tutorial').onclick = tutorial;
  $('#btn-costos').onclick = costos;
  $('#btn-cartas').onclick = cartasDesarrollo;
  $('#ver-todo').onclick = () => { app.verTodo = !app.verTodo; pintarBitacora(vista()); };
  $('#tab-bitacora').onclick = () => verPestana('bitacora');
  $('#tab-chat').onclick = () => verPestana('chat');
  for (const b of $$('.btn-chat')) b.onclick = () => ($('#chat-cajon').hidden ? abrirCajonChat() : cerrarCajonChat());
  $('#chat-cajon-cerrar').onclick = cerrarCajonChat;
  for (const zona of ['#mano-desarrollo', '#premios']) $(zona).addEventListener('click', (ev) => { const b = ev.target.closest('[data-carta]'); if (b) verCarta(b.dataset.carta); });
  $('#mano-bolsa').addEventListener('click', (ev) => {
    const s = ev.target.closest('[data-sentido]');
    if (s && app.inicioEspiral) {
      const lugar = app.inicioEspiral;
      app.inicioEspiral = null;
      return jugar({ tipo: 'iniciarEspiral', [app.e.armado.etapa === 'puertos' ? 'puerto' : 'hex']: lugar, sentido: s.dataset.sentido });
    }
    const f = ev.target.closest('[data-ficha]:not(:disabled)');
    if (f && app.e?.fase === 'armado') jugar({ tipo: 'colocarFicha', ficha: app.e.armado.etapa === 'numeros' ? Number(f.dataset.ficha) : f.dataset.ficha });
  });
  $('#modal-cerrar').onclick = () => intentarCerrarModal();
  $('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') intentarCerrarModal(true); });
  $('#ver-oferta').onclick = () => { app.ofertaOculta = null; ofertaRecibida(); };
  document.addEventListener('keydown', (ev) => {
    // tutorial: flechas para cambiar de página y Escape para salir (también desde la portada)
    if (modalAbierto('tutorial')) {
      if (ev.key === 'Escape') cerrarModal();
      const paso = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
      if (paso) app.tutorial.mover(paso);
      return;
    }
    if ($('#juego').hidden || ev.target.matches('input, select, textarea')) return;
    if (ev.key === 'Escape') { if (!$('#modal').hidden) intentarCerrarModal(); else if (app.modo) { app.modo = null; pintar(); } return; }
    // robo boca abajo: R revuelve y L deja listas tus cartas
    if (modalAbierto('roboCartas') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const id = { r: '#rb-revolver', l: '#rb-listo' }[ev.key.toLowerCase()];
      const b = id && $(id, $('#modal-caja'));
      if (b && !b.disabled) { ev.preventDefault(); b.click(); }
      return;
    }
    if (!$('#modal').hidden || !$('#sorteo').hidden) return;
    if (ev.key === ' ' && !$('#btn-tirar').disabled) { ev.preventDefault(); $('#btn-tirar').click(); }
    if (ev.key === 'Enter' && !$('#btn-fin').disabled) { ev.preventDefault(); $('#btn-fin').click(); }
    // zoom: + acerca, - aleja, 0 vuelve al 100 %
    const tecla = { '+': '#zoom-mas', '=': '#zoom-mas', '-': '#zoom-menos', '0': '#zoom-100' }[ev.key];
    if (tecla && !$(tecla).disabled) { ev.preventDefault(); $(tecla).click(); }
  });
}

function intentarCerrarModal(fuera = false) {
  const m = $('#modal');
  if (!m.dataset.cerrable) return;
  // una oferta que te hicieron no se pierde: tocar fuera no la cierra y la ✕ la deja en un botón
  if (m.dataset.tipo === 'ofertaRecibida' && app.e?.comercio?.respuestas[app.yo] != null) {
    if (fuera && app.e.comercio.respuestas[app.yo] === 'pendiente') return;
    app.ofertaOculta = claveOculta();
    cerrarModal();
    pintarBotonOferta();
    return;
  }
  // con una oferta en curso, la X la retira y cierra la ventana
  if (m.dataset.tipo === 'comercio' && app.e?.comercio && app.e.comercio.de === app.yo) { cerrarModal(); jugar({ tipo: 'cancelarOferta' }); aviso('Retiraste tu oferta'); return; }
  const alCerrar = m._alCerrar; m._alCerrar = null;
  cerrarModal();
  if (alCerrar) alCerrar();
}

// ---------------------------------------------------------------- instalar como app

const SIN_INSTALAR = 'isla-sin-instalar';

/** Pasos para instalar el juego, abajo del aviso de girar. No sale en PC, ya instalado, ni si lo ocultaron. */
function prepararInstalacion() {
  const caja = document.getElementById('instalar');
  const instalada = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
  if (instalada || !matchMedia('(pointer: coarse)').matches || localStorage.getItem(SIN_INSTALAR)) return;
  const ua = navigator.userAgent;
  const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  document.getElementById(iphone ? 'instalar-iphone' : android ? 'instalar-android' : 'instalar-otro').hidden = false;
  const boton = document.getElementById('instalar-ya');
  const mostrarBoton = () => { boton.hidden = !window.avisoInstalar; };
  mostrarBoton();
  addEventListener('instalable', mostrarBoton);
  boton.addEventListener('click', async () => {
    const ev = window.avisoInstalar; if (!ev) return;
    window.avisoInstalar = null; boton.hidden = true;
    ev.prompt();
    const { outcome } = await ev.userChoice.catch(() => ({}));
    if (outcome === 'accepted') caja.hidden = true;
  });
  addEventListener('appinstalled', () => { caja.hidden = true; });
  document.getElementById('instalar-ocultar').addEventListener('click', () => { localStorage.setItem(SIN_INSTALAR, '1'); caja.hidden = true; });
  caja.hidden = false;
}

// ---------------------------------------------------------------- arranque

app.prefs = cargarPrefs();
enlazarPortada();
document.addEventListener('visibilitychange', buscarVersionNueva);
enlazarInicio();
enlazarTablero();
enlazarJuego();
enlazarInvitado();
prepararInstalacion();
mostrarPantalla('portada');
mandarPendientes();
addEventListener('online', () => mandarPendientes());
setInterval(tickPantalla, 250);
setInterval(tickCrono, 1000);
document.addEventListener('visibilitychange', () => {
  tickCrono(); // contra bots el cronómetro se detiene mientras la página no se ve
  if (document.hidden) { if (app.e && !app.enLinea) guardar(); } else app.red?.despertar();
});
{ // enlace de invitación …/?sala=CODIGO: abre "Unirse a sala" con el código puesto
  const c = limpiarCodigo(new URLSearchParams(location.search).get('sala'));
  if (c) verUnirse(true, c);
  // si es la sala en la que estabas (recargaste la página), vuelves solo a tu asiento
  if (c && ultimaSala()?.codigo === c && urlServidor()) { app.codigoUnirse = c; $('#unirse-msg').textContent = `Volviendo a la sala ${c}…`; conectar(c); }
}
window.addEventListener('resize', () => { if (app.e) { pintar(); acomodarZoom(); } });
new ResizeObserver(() => { if (app.e) ajustarCartasMini(); }).observe(document.getElementById('mano-desarrollo'));
// para pruebas desde la consola
window.isla = Object.assign(app, { legales, vistaHumana: vista, jugarHumano: jugar, quienesActuan,
  comentarioDurante, opinionFinal, victoria,
  jugarComoBot: () => { const a = elegirJugada(vista(), app.yo, 'medio'); if (a) jugar(a); return a; }, workerActivo: () => !!worker, pintar, destellar, avisoRobo, sello });

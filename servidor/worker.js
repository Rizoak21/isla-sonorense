// Servidor en línea: Cloudflare Workers + Durable Objects. Un objeto por sala (su código es el nombre),
// con WebSockets que pueden dormir (hibernación) y el estado guardado en SQLite después de cada jugada.
//
//   GET /sala/K7MQ2   (WebSocket)  conexión a la sala; el primer mensaje es { t: 'hola', llave, ... }
//   POST /comentarios          un comentario de un jugador (texto JSON; lo guarda el buzón)
//   GET  /comentarios?clave=…  los comentarios (solo con la clave CLAVE_BUZON: npx wrangler secret put CLAVE_BUZON)
//   POST /comentarios/borrar   { clave, ids } borra los ya leídos
//   GET  /salas?clave=…        salas activas, sin código ni nombres (misma clave CLAVE_BUZON; lo lee salas.html)
//   GET /             estado del servidor (para revisar que está vivo)

import { DurableObject } from 'cloudflare:workers';
import { Sala } from './sala.js';
import { codigoValido, TIEMPOS_SALA } from '../motor/sala.js';
import { limpiarComentario, LIMITES_BUZON } from './buzon.js';

const ENCABEZADOS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'text/plain; charset=utf-8' };
const JSON_ENC = { ...ENCABEZADOS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const respuesta = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: JSON_ENC });

// Freno a quien prueba muchos códigos seguidos (por aislado; suficiente para un grupo de amigos).
const intentos = new Map();
function frenar(ip, ahora) {
  const x = intentos.get(ip) || { n: 0, desde: ahora };
  if (ahora - x.desde > 10 * 60_000) { x.n = 0; x.desde = ahora; }
  x.n++;
  intentos.set(ip, x);
  if (intentos.size > 5000) intentos.clear();
  return x.n > 60;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: ENCABEZADOS });
    const m = url.pathname.match(/^\/sala\/([A-Z0-9]{5})$/);
    if (m) {
      if (!codigoValido(m[1])) return new Response('Código no válido', { status: 400, headers: ENCABEZADOS });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Se necesita WebSocket', { status: 426, headers: ENCABEZADOS });
      if (frenar(req.headers.get('CF-Connecting-IP') || 'local', Date.now())) return new Response('Demasiados intentos; espera unos minutos', { status: 429, headers: ENCABEZADOS });
      const stub = env.SALAS.get(env.SALAS.idFromName(m[1]));
      return stub.fetch(req);
    }
    if (url.pathname.startsWith('/comentarios')) return comentarios(req, env, url);
    if (url.pathname === '/salas' && req.method === 'GET') {
      if (!env.CLAVE_BUZON) return respuesta({ error: 'Falta poner la clave (npx wrangler secret put CLAVE_BUZON)' }, 503);
      if (!claveCorrecta(env, url.searchParams.get('clave'))) return respuesta({ error: 'Clave incorrecta' }, 403);
      return respuesta({ ahora: Date.now(), salas: await env.REGISTRO.get(env.REGISTRO.idFromName('registro')).lista(Date.now()) });
    }
    if (url.pathname === '/') return new Response('Saguaro Hexagonal: servidor de salas en línea', { headers: ENCABEZADOS });
    return new Response('No existe', { status: 404, headers: ENCABEZADOS });
  },
};

// Comentarios de los jugadores: un solo Durable Object ('buzon') con su tabla en SQLite.
const enviosBuzon = new Map();
function claveCorrecta(env, clave) {
  const k = env.CLAVE_BUZON;
  if (!k || typeof clave !== 'string' || clave.length !== k.length) return false;
  let d = 0;
  for (let i = 0; i < k.length; i++) d |= k.charCodeAt(i) ^ clave.charCodeAt(i);
  return d === 0;
}
async function comentarios(req, env, url) {
  const buzon = env.BUZON.get(env.BUZON.idFromName('buzon'));
  if (req.method === 'POST' && url.pathname === '/comentarios') {
    const ip = req.headers.get('CF-Connecting-IP') || 'local', ahora = Date.now();
    const x = enviosBuzon.get(ip) || { n: 0, desde: ahora };
    if (ahora - x.desde > 10 * 60_000) { x.n = 0; x.desde = ahora; }
    if (++x.n > LIMITES_BUZON.porIp) return respuesta({ error: 'Demasiados comentarios seguidos; espera unos minutos' }, 429);
    enviosBuzon.set(ip, x);
    if (enviosBuzon.size > 5000) enviosBuzon.clear();
    const texto = await req.text();
    if (texto.length > 8000) return respuesta({ error: 'Comentario demasiado largo' }, 413);
    let c; try { c = JSON.parse(texto); } catch { return respuesta({ error: 'Comentario no válido' }, 400); }
    const r = limpiarComentario(c, ahora);
    if (r.error) return respuesta({ error: r.error }, 400);
    return respuesta(await buzon.guardar(r.ok));
  }
  if (!env.CLAVE_BUZON) return respuesta({ error: 'Falta poner la clave del buzón (npx wrangler secret put CLAVE_BUZON)' }, 503);
  if (req.method === 'GET' && url.pathname === '/comentarios') {
    if (!claveCorrecta(env, url.searchParams.get('clave'))) return respuesta({ error: 'Clave incorrecta' }, 403);
    return respuesta({ comentarios: await buzon.lista() });
  }
  if (req.method === 'POST' && url.pathname === '/comentarios/borrar') {
    let c; try { c = JSON.parse(await req.text()); } catch { return respuesta({ error: 'No válido' }, 400); }
    if (!claveCorrecta(env, c?.clave)) return respuesta({ error: 'Clave incorrecta' }, 403);
    const ids = Array.isArray(c.ids) ? c.ids.filter(Number.isInteger).slice(0, 5000) : [];
    return respuesta({ borrados: await buzon.borrar(ids) });
  }
  return respuesta({ error: 'No existe' }, 404);
}

export class BuzonDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS comentarios (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha INTEGER NOT NULL, datos TEXT NOT NULL)');
  }

  guardar(c) {
    const fila = this.sql.exec('INSERT INTO comentarios (fecha, datos) VALUES (?, ?) RETURNING id', c.fecha, JSON.stringify(c)).one();
    // tope: se van los más viejos
    this.sql.exec('DELETE FROM comentarios WHERE id <= ?', fila.id - LIMITES_BUZON.guardados);
    return { ok: true, id: fila.id };
  }

  lista() {
    return this.sql.exec('SELECT id, datos FROM comentarios ORDER BY id DESC').toArray().map((f) => ({ id: f.id, ...JSON.parse(f.datos) }));
  }

  borrar(ids) {
    let n = 0;
    for (const id of ids) n += this.sql.exec('DELETE FROM comentarios WHERE id = ?', id).rowsWritten;
    return n;
  }
}

/** Registro de salas activas para salas.html: un resumen por sala, sin código ni nombres. La llave de cada fila
 *  es el id interno del objeto de la sala, que no sirve para entrar. */
export class RegistroDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS salas (id TEXT PRIMARY KEY, actividad INTEGER NOT NULL, datos TEXT NOT NULL)');
  }

  anotar(id, r) {
    this.sql.exec('INSERT OR REPLACE INTO salas (id, actividad, datos) VALUES (?, ?, ?)', id, r.actividad, JSON.stringify(r));
  }

  quitar(id) { this.sql.exec('DELETE FROM salas WHERE id = ?', id); }

  lista(ahora) {
    // por si una sala se borró sin avisar: fuera las que ya pasaron su tiempo sin actividad
    this.sql.exec('DELETE FROM salas WHERE actividad < ?', ahora - TIEMPOS_SALA.inactiva - 60_000);
    return this.sql.exec('SELECT datos FROM salas ORDER BY actividad DESC').toArray().map((f) => JSON.parse(f.datos));
  }
}

export class SalaDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS sala (id INTEGER PRIMARY KEY, datos TEXT NOT NULL)');
    this.sala = null;
    // los mensajes "ping" se contestan sin despertar al objeto
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"ping"}'));
  }

  /** La sala en memoria (si el objeto durmió, se lee de SQLite). */
  cargar() {
    if (this.sala) return this.sala;
    const filas = this.sql.exec('SELECT datos FROM sala WHERE id = 1').toArray();
    this.sala = new Sala(filas.length ? JSON.parse(filas[0].datos) : null, { enviar: (pid, msg) => this.enviar(pid, msg) });
    return this.sala;
  }

  /** Guarda después de cada cambio y pone la alarma para lo siguiente que venza. */
  async guardar() {
    const s = this.sala;
    if (!s?.existe) return;
    if (s.borrar) {
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(4001, 'sala cerrada'); } catch { /* ya cerrada */ } }
      this.sala = null;
      this.anotado = null;
      await this.registro((r) => r.quitar(this.ctx.id.toString()));
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    this.sql.exec('INSERT OR REPLACE INTO sala (id, datos) VALUES (1, ?)', JSON.stringify(s.datos));
    const prox = s.proximo();
    if (prox != null) await this.ctx.storage.setAlarm(Math.max(prox, Date.now() + 50));
    // al registro solo si cambió algo (la actividad, a lo más una vez por minuto)
    const r = s.resumen();
    const sinHora = JSON.stringify({ ...r, actividad: 0 });
    if (!this.anotado || this.anotado.sinHora !== sinHora || r.actividad - this.anotado.actividad >= 60_000) {
      this.anotado = { sinHora, actividad: r.actividad };
      await this.registro((reg) => reg.anotar(this.ctx.id.toString(), r));
    }
  }

  /** El registro es solo para mirar: si falla, la sala sigue igual. */
  async registro(f) {
    try { await f(this.env.REGISTRO.get(this.env.REGISTRO.idFromName('registro'))); } catch (err) { console.error('registro', err); }
  }

  enviar(pid, msg) {
    const texto = JSON.stringify(msg);
    for (const ws of this.conexiones(pid)) {
      try { ws.send(texto); } catch { /* conexión cerrándose */ }
      if (msg.t === 'fuera') { try { ws.close(4000, msg.motivo); } catch { /* ya */ } }
    }
  }

  async fetch(req) {
    const codigo = new URL(req.url).pathname.split('/').pop();
    const par = new WebSocketPair();
    const [cliente, servidor] = Object.values(par);
    this.ctx.acceptWebSocket(servidor);
    servidor.serializeAttachment({ codigo });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > 20_000) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    const sala = this.cargar();
    const ahora = Date.now();
    const at = ws.deserializeAttachment() || {};
    if (!at.pid) {
      if (msg.t !== 'hola') return;
      const r = sala.hola({ ...msg, codigo: at.codigo }, ahora);
      if (r.error) {
        ws.send(JSON.stringify({ t: 'rechazo', motivo: r.motivo || 'error', texto: r.error }));
        ws.close(4002, 'rechazo');
        if (!sala.existe) this.sala = null;
        return;
      }
      // otra pestaña con la misma llave: se queda la nueva
      for (const viejo of this.conexiones(r.pid)) { try { viejo.close(4003, 'otra pestaña'); } catch { /* ya */ } }
      ws.serializeAttachment({ codigo: at.codigo, pid: r.pid });
      // lo que la sala le mandó al presentarse salió antes de que esta conexión tuviera su pid: se repite
      sala.enviarBienvenida(r.pid);
    } else {
      sala.mensaje(at.pid, msg, ahora);
    }
    sala.tick(Date.now());
    await this.guardar();
  }

  async webSocketClose(ws) {
    const at = ws.deserializeAttachment() || {};
    if (!at.pid) return;
    const sala = this.cargar();
    // si le queda otra conexión abierta (otra pestaña), sigue conectado
    const otras = this.conexiones(at.pid).filter((x) => x !== ws);
    if (!otras.length) sala.desconectar(at.pid, Date.now());
    await this.guardar();
  }

  async webSocketError(ws) { return this.webSocketClose(ws); }

  async alarm() {
    const sala = this.cargar();
    if (!sala.existe) return;
    sala.tick(Date.now());
    await this.guardar();
  }

  conexiones(pid) {
    return this.ctx.getWebSockets().filter((ws) => (ws.deserializeAttachment() || {}).pid === pid);
  }
}

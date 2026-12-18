// Servidor en línea: Cloudflare Workers + Durable Objects. Un objeto por sala (su código es el nombre),
// con WebSockets que pueden dormir (hibernación) y el estado guardado en SQLite después de cada jugada.
//
//   GET /sala/K7MQ2   (WebSocket)  conexión a la sala; el primer mensaje es { t: 'hola', llave, ... }
//   GET /             estado del servidor (para revisar que está vivo)

import { DurableObject } from 'cloudflare:workers';
import { Sala } from './sala.js';
import { codigoValido } from '../motor/sala.js';

const ENCABEZADOS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain; charset=utf-8' };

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
    if (url.pathname === '/') return new Response('Saguaro Hexagonal: servidor de salas en línea', { headers: ENCABEZADOS });
    return new Response('No existe', { status: 404, headers: ENCABEZADOS });
  },
};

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
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    this.sql.exec('INSERT OR REPLACE INTO sala (id, datos) VALUES (1, ?)', JSON.stringify(s.datos));
    const prox = s.proximo();
    if (prox != null) await this.ctx.storage.setAlarm(Math.max(prox, Date.now() + 50));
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

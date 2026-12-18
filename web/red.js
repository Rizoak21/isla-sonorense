// Conexión con el servidor de salas (Fase 4). Un WebSocket por sala; si se cae, vuelve a conectar solo
// y el servidor reconoce al jugador por su llave personal (guardada en este aparato).

/** Dirección del servidor de salas (Cloudflare, cuenta de Rizo; publicado el 18-dic-2026).
 *  Para probar con un servidor local: ?servidor=ws://localhost:8787 en la dirección de la página. */
export const SERVIDOR_PUBLICADO = 'wss://isla-sonorense.saguaro-hex-21.workers.dev';

export function urlServidor() {
  try {
    const q = new URLSearchParams(location.search).get('servidor');
    if (q) { localStorage.setItem('isla-servidor', q); return q; }
    return localStorage.getItem('isla-servidor') || SERVIDOR_PUBLICADO;
  } catch { return SERVIDOR_PUBLICADO; }
}

/** Llave personal para esta sala: con ella vuelves a tu asiento si se cae la conexión. */
export function llaveDeSala(codigo) {
  const k = `isla-llave:${codigo}`;
  let l = localStorage.getItem(k);
  if (!l || !/^[A-Za-z0-9_-]{16,64}$/.test(l)) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    l = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(k, l);
  }
  return l;
}

/** Arma la vista completa con lo que llega: la primera vez viene todo; después, sin el tablero y solo la bitácora nueva.
 *  Devuelve null si falta algo (hay que pedir la vista completa). */
export function unirVista(prev, msg) {
  const v = msg.vista;
  if (msg.completa) { v.bitacora = msg.nuevos; return v; }
  if (!prev || !prev.tablero || prev.bitacora.length !== msg.desde) return null;
  v.tablero = prev.tablero;
  v.bitacora = prev.bitacora.concat(msg.nuevos);
  return v;
}

export class Conexion {
  /**
   * @param {string} url  ws(s)://servidor
   * @param {string} codigo  código de la sala
   * @param {{ hola: () => object, alMensaje: (m: object) => void, alEstado: (estado: string) => void }} op
   */
  constructor(url, codigo, { hola, alMensaje, alEstado }) {
    this.url = url.replace(/\/+$/, '');
    this.codigo = codigo;
    this.hola = hola;
    this.alMensaje = alMensaje;
    this.alEstado = alEstado || (() => {});
    this.ws = null;
    this.intentos = 0;
    this.cerrada = false;
    this.s = 0;
    this.cola = [];
    this.abrir();
  }

  abrir() {
    if (this.cerrada) return;
    let ws;
    try { ws = new WebSocket(`${this.url}/sala/${this.codigo}`); } catch { return this.reintentar(); }
    this.ws = ws;
    this.alEstado(this.intentos ? 'reconectando' : 'conectando');
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hola', ...this.hola() }));
      for (const m of this.cola.splice(0)) ws.send(JSON.stringify(m));
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'bienvenida') { this.intentos = 0; this.alEstado('conectado'); }
      if (m.t === 'fuera' || m.t === 'rechazo') this.cerrada = true;
      if (m.t === 'ping') return;
      this.alMensaje(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.cerrada) this.reintentar();
      else this.alEstado('cerrado');
    };
  }

  reintentar() {
    if (this.cerrada) return;
    this.intentos++;
    this.alEstado('reconectando');
    clearTimeout(this.t);
    this.t = setTimeout(() => this.abrir(), Math.min(8000, 500 * 2 ** Math.min(this.intentos, 4)));
  }

  mandar(m) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
    else if (m.t === 'jugada') this.cola.push(m); // se manda al reconectar (el servidor ignora repetidas)
  }

  /** Jugadas numeradas: el número siempre crece, aunque se recargue la página. */
  jugada(accion) {
    this.s = Math.max(this.s + 1, Date.now());
    this.mandar({ t: 'jugada', s: this.s, accion });
  }

  cerrar(salir = true) {
    if (salir && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'salir' }));
    this.cerrada = true;
    clearTimeout(this.t);
    try { this.ws?.close(); } catch { /* ya estaba cerrada */ }
    this.ws = null;
  }

  /** Si la pantalla vuelve a estar visible y la conexión se cayó, reconecta enseguida. */
  despertar() {
    if (!this.cerrada && !this.ws) { clearTimeout(this.t); this.abrir(); }
  }
}

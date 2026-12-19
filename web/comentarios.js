// Comentarios de los jugadores para mejorar el juego: los manda la página al buzón del servidor
// (POST /comentarios). Sin internet se guardan en el aparato y se mandan solos cuando vuelve la red.
// Dos tipos: 'durante' (desde el menú, en plena partida) y 'final' (en la ventana de resultados).
import { urlServidor } from './red.js';

const PENDIENTES = 'isla-sonorense:comentarios-pendientes';

/** https://…/comentarios a partir de la dirección del servidor de salas (wss://… o ws://…). */
export function urlBuzon() {
  const u = urlServidor();
  if (!u) return '';
  return `${u.replace(/^ws(s?):/, 'http$1:').replace(/\/+$/, '')}/comentarios`;
}

/** Lo que se manda solo con cada comentario: versión, aparato y pantalla. Nada personal. */
export function contextoAparato() {
  const ua = navigator.userAgent || '';
  const so = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'otro';
  const nav = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'otro';
  return {
    version: document.querySelector('meta[name="version"]')?.content || '',
    aparato: `${so} · ${nav}`,
    pantalla: `${innerWidth}×${innerHeight}`,
    tactil: matchMedia('(pointer: coarse)').matches,
    app: matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
  };
}

function leerPendientes() {
  try { const l = JSON.parse(localStorage.getItem(PENDIENTES) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
}
function guardarPendientes(l) {
  try { if (l.length) localStorage.setItem(PENDIENTES, JSON.stringify(l.slice(-20))); else localStorage.removeItem(PENDIENTES); } catch { /* sin espacio */ }
}

async function postear(c) {
  const url = urlBuzon();
  if (!url) throw new Error('sin servidor');
  const control = new AbortController();
  const t = setTimeout(() => control.abort(), 10_000);
  try {
    // text/plain: así el navegador no tiene que preguntar antes (CORS sencillo)
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(c), signal: control.signal });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true };
    // solo un comentario mal hecho se rechaza; lo demás (servidor sin el buzón todavía, muchos seguidos, caído) se reintenta
    if ((r.status === 400 || r.status === 413) && j.error) return { error: j.error };
    throw Object.assign(new Error(j.error || `error ${r.status}`), { servidor: true });
  } finally { clearTimeout(t); }
}

/** Manda un comentario. { ok } si llegó, { pendiente } si se guardó para después (servidor: true si hubo red pero el
 *  servidor no lo tomó), { error } si no es válido. */
export async function enviarComentario(c) {
  try {
    return await postear(c);
  } catch (err) {
    guardarPendientes([...leerPendientes(), c]);
    return { pendiente: true, servidor: !!err?.servidor };
  }
}

/** Manda los que se quedaron guardados sin red (al abrir la página y cuando vuelve internet). */
export async function mandarPendientes() {
  const l = leerPendientes();
  if (!l.length || !navigator.onLine) return;
  const quedan = [];
  for (const c of l) {
    try { await postear(c); } catch { quedan.push(c); }
  }
  guardarPendientes(quedan);
}

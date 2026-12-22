// Dibuja el tablero en SVG a partir del estado del motor.
// Todo se dibuja derecho: si el tablero gira, se giran posiciones, no textos.

import { PUNTITOS } from '../motor/datos.js';
import { poblado, ciudad, camino, MAPACHE } from './piezas.js';

const S = 100; // radio de ficha en unidades SVG
const NOMBRES = { madera: 'Madera', arcilla: 'Arcilla', lana: 'Lana', heno: 'Heno', mineral: 'Mineral', desierto: 'Desierto' };
export const ENFOQUE = { madera: [0.3, 0.3, 2.2], arcilla: [0.47, 0.52, 2.6], lana: [0.15, 0.47, 3.6], heno: [0.5, 0.46, 2.8], mineral: [0.37, 0.33, 2.4] };
const formaHex = (angulos) => angulos.map((a) => `${(S * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(S * Math.sin((a * Math.PI) / 180)).toFixed(1)}`).join(' ');
const HEX_PUNTA = formaHex([-90, -30, 30, 90, 150, 210]); // tablero vertical
const HEX_PLANO = formaHex([0, 60, 120, 180, 240, 300]);    // tablero acostado (horizontal)
const ORO = '<linearGradient id="oro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7E08A"/><stop offset=".5" stop-color="#C9A227"/><stop offset="1" stop-color="#8A6A12"/></linearGradient>';

export function fichaNumero(n, bloqueada = false) {
  const col = n === 6 || n === 8 ? '#B3261E' : '#3A2A12';
  const d = PUNTITOS[n];
  const w = (d - 1) * 6;
  const puntos = Array.from({ length: d }, (_, i) => `<circle cx="${(-w / 2 + i * 6).toFixed(1)}" cy="12" r="1.9" fill="${col}"/>`).join('');
  const prohibido = bloqueada
    ? '<circle r="24" fill="none" stroke="#D32F2F" stroke-width="4.5"/><line x1="-17" y1="-17" x2="17" y2="17" stroke="#D32F2F" stroke-width="4.5" stroke-linecap="round" opacity="0.4"/>'
    : '';
  return `<circle r="25" fill="#FBF3DF" stroke="url(#oro)" stroke-width="3"/><text y="5" text-anchor="middle" font-size="22" font-weight="700" fill="${col}">${n}</text>${puntos}${prohibido}`;
}

/** Ficha redonda del puerto (sin el aro): '3:1 ?', recorte del recurso con 2:1, o vacía si aún no se pone. */
function caraPuerto(tipo, arte, clip) {
  if (!tipo) return '<circle r="17" fill="none" stroke="#C9A227" stroke-width="2" stroke-dasharray="5 4" opacity=".8"/>';
  if (tipo === '3:1') return '<text y="-1" text-anchor="middle" font-size="16" font-weight="700" fill="#3A2A12">3:1</text><text y="15" text-anchor="middle" font-size="14" font-weight="700" fill="#3A2A12">?</text>';
  const [fx, fy, z] = ENFOQUE[tipo];
  const L = 26 * z;
  return `<clipPath id="${clip}"><circle cy="-5" r="13"/></clipPath><image href="${arte}/terrenos/${tipo}.webp" x="${(-L * fx).toFixed(1)}" y="${(-5 - L * fy).toFixed(1)}" width="${L.toFixed(1)}" height="${L.toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/><circle cy="-5" r="13" fill="none" stroke="#5C4210" stroke-width="1.4"/><text y="18" text-anchor="middle" font-size="12" font-weight="700" fill="#3A2A12">2:1</text>`;
}

function muelle(p, T, arte, i, P, tipo = p.tipo, nuevo = false) {
  const [a, b] = p.vertices.map((id) => P(T.vertices[id]));
  const { x: px, y: py } = P(p);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const rot = (Math.atan2(py - my, px - mx) * 180) / Math.PI + 90;
  const pasarela = (vx, vy) => {
    const tx = px + (vx - px) * 0.42, ty = py + (vy - py) * 0.42;
    const L = Math.hypot(tx - vx, ty - vy);
    const ang = (Math.atan2(ty - vy, tx - vx) * 180) / Math.PI;
    let tablas = '';
    for (let t = 7; t < L; t += 7) tablas += `<line x1="${t.toFixed(1)}" y1="-7" x2="${t.toFixed(1)}" y2="7"/>`;
    return `<g transform="translate(${vx.toFixed(1)},${vy.toFixed(1)}) rotate(${ang.toFixed(1)})"><rect y="-8.5" width="${L.toFixed(1)}" height="17" rx="2" fill="#5C3A17"/><rect y="-7" width="${L.toFixed(1)}" height="14" fill="#9C6B3C"/><g stroke="#5C3A17" stroke-width="1.2">${tablas}</g></g>`;
  };
  let tablas = '';
  for (let x = -36; x < 40; x += 8) tablas += `<line x1="${x}" y1="-27" x2="${x}" y2="27"/>`;
  const pilotes = [-42, 42].flatMap((x) => [-27, 27].map((y) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#4A2E12"/>`)).join('');
  const lancha = '<g transform="translate(56,6) rotate(8)"><path d="M-8 -18 Q0 -26 8 -18 L7 16 Q0 22 -7 16 Z" fill="#C0392B" stroke="#5C1A12" stroke-width="1.5"/><path d="M-5 -14 Q0 -19 5 -14 L4.5 12 Q0 16 -4.5 12 Z" fill="#E8D3A8"/></g>';
  const ficha = caraPuerto(tipo, arte, `pc${i}`);
  return pasarela(a.x, a.y) + pasarela(b.x, b.y)
    + `<g transform="translate(${px.toFixed(1)},${py.toFixed(1)}) rotate(${rot.toFixed(1)})"><ellipse cy="4" rx="52" ry="34" fill="#0E4A78" opacity=".35"/>${lancha}<rect x="-44" y="-29" width="88" height="58" rx="4" fill="#5C3A17"/><rect x="-42" y="-27" width="84" height="54" rx="3" fill="#9C6B3C"/><g stroke="#5C3A17" stroke-width="1.2">${tablas}</g>${pilotes}</g>`
    + `<g transform="translate(${px.toFixed(1)},${py.toFixed(1)})"><circle r="24" fill="#FBF3DF" stroke="url(#oro)" stroke-width="3.5"/><g class="${nuevo ? 'num-nuevo' : ''}">${ficha}</g></g>`;
}

/** Miniatura de una ficha de la bolsa del armado (terreno o número); ficha null = boca abajo. */
export function fichaBolsa(etapa, ficha, arte = 'arte') {
  if (etapa === 'puertos') {
    const cara = ficha == null ? '<text y="8" text-anchor="middle" font-size="24" font-weight="700" fill="#5C4210">?</text>' : caraPuerto(ficha, arte, `bolsa-p-${ficha.replace(':', '')}`);
    return `<svg viewBox="-29 -29 58 58" style="font-family:Cambria,Georgia,serif" aria-hidden="true"><circle r="25" fill="${ficha == null ? '#E8D9B5' : '#FBF3DF'}" stroke="url(#oro)" stroke-width="3.5"/>${cara}</svg>`;
  }
  if (etapa === 'numeros') {
    const cara = ficha == null ? '<circle r="25" fill="#E8D9B5" stroke="url(#oro)" stroke-width="3"/><text y="8" text-anchor="middle" font-size="24" font-weight="700" fill="#5C4210">?</text>' : fichaNumero(ficha, false);
    return `<svg viewBox="-29 -29 58 58" style="font-family:Cambria,Georgia,serif" aria-hidden="true">${cara}</svg>`;
  }
  const id = `bolsa-${ficha || 'oculta'}`;
  const cara = ficha == null
    ? `<polygon points="${HEX_PLANO}" fill="#E8D9B5"/><text y="22" text-anchor="middle" font-size="64" font-weight="700" fill="#5C4210">?</text>`
    : `<clipPath id="${id}"><polygon points="${HEX_PLANO}"/></clipPath><image href="${arte}/terrenos/${ficha}.webp" x="-100" y="-100" width="200" height="200" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`;
  return `<svg viewBox="-108 -108 216 216" style="font-family:Cambria,Georgia,serif" aria-hidden="true">${cara}<polygon points="${HEX_PLANO}" fill="none" stroke="url(#oro)" stroke-width="9" stroke-linejoin="round"/></svg>`;
}

const proyectar = (horizontal) => (horizontal ? (o) => ({ x: -o.y * S, y: o.x * S }) : (o) => ({ x: o.x * S, y: o.y * S }));
const DEFS = `<defs>${ORO}<radialGradient id="mar" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="900"><stop offset=".55" stop-color="#2E8FCF"/><stop offset=".8" stop-color="#1E6BA8"/><stop offset="1" stop-color="#12477A"/></radialGradient></defs>`;

/** Posiciones en unidades SVG de fichas, vértices y aristas (para tocar el tablero). */
export function posiciones(e, { horizontal = true } = {}) {
  const T = e.tablero;
  const P = proyectar(horizontal);
  const hexes = {}, vertices = {}, aristas = {}, puertos = {};
  for (const [id, p] of Object.entries(T.puertos)) puertos[id] = P(p);
  for (const [id, h] of Object.entries(T.hexes)) hexes[id] = P(h);
  for (const [id, v] of Object.entries(T.vertices)) vertices[id] = P(v);
  for (const [id, a] of Object.entries(T.aristas)) {
    const [p, q] = a.vertices.map((x) => vertices[x]);
    aristas[id] = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  }
  return { hexes, vertices, aristas, puertos };
}

/**
 * Capa fija del tablero: mar, olas, espuma, fichas con número, muelles y marco.
 * No cambia durante la partida (después del armado), así que se dibuja una sola vez.
 * Devuelve { viewBox, svg } con el contenido interno (sin la etiqueta <svg>).
 */
export function dibujarFondo(e, { arte = 'arte', horizontal = true, nuevas = null } = {}) {
  const terrenoNuevo = new Set(nuevas?.terrenos || []), numeroNuevo = new Set(nuevas?.numeros || []);
  const T = e.tablero;
  const P = proyectar(horizontal);
  const HEX = horizontal ? HEX_PLANO : HEX_PUNTA;
  const out = [];

  // mar: gran hexágono con lados planos arriba y abajo
  const todos = Object.values(T.vertices).map((v) => { const p = P(v); return [p.x, p.y]; });
  const M = 150;
  // mar con lados planos arriba y abajo: es el que mejor llena una pantalla horizontal
  const normales = [-90, -30, 30, 90, 150, 210].map((a) => (a * Math.PI) / 180);
  const sup = normales.map((t) => Math.max(...todos.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t))) + M);
  const grande = normales.map((t1, i) => {
    const t2 = normales[(i + 1) % 6], d1 = sup[i], d2 = sup[(i + 1) % 6];
    const det = Math.cos(t1) * Math.sin(t2) - Math.sin(t1) * Math.cos(t2);
    return [(d1 * Math.sin(t2) - d2 * Math.sin(t1)) / det, (Math.cos(t1) * d2 - Math.cos(t2) * d1) / det];
  });
  const puntosMar = grande.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  out.push(`<polygon points="${puntosMar}" fill="url(#mar)"/>`);

  // olas (posiciones fijas por tablero, no cambian entre redibujos)
  let semilla = 12345;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const centros = Object.values(T.hexes).map((h) => { const p = P(h); return [p.x, p.y]; });
  const muelles = Object.values(T.puertos).map((p) => { const q = P(p); return [q.x, q.y]; });
  const xs = grande.map((p) => p[0]), ys = grande.map((p) => p[1]);
  for (let k = 0, n = 0; k < 4000 && n < 70; k++) {
    const x = Math.min(...xs) + azar() * (Math.max(...xs) - Math.min(...xs));
    const y = Math.min(...ys) + azar() * (Math.max(...ys) - Math.min(...ys));
    const dentro = normales.every((t, i) => x * Math.cos(t) + y * Math.sin(t) <= sup[i] - 25);
    if (!dentro || centros.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < S * 1.25)) continue;
    if (muelles.some(([mx, my]) => Math.hypot(x - mx, y - my) < 75)) continue; // que no queden olas pegadas a los muelles
    const s = (0.8 + azar() * 0.45).toFixed(2);
    out.push(`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})"><path d="M-22 4 Q-14 -6 -6 2 Q0 -8 8 0 Q14 -5 22 3" fill="none" stroke="#0E4A78" stroke-width="5" stroke-linecap="round" opacity=".35"/><path d="M-22 2 Q-14 -8 -6 0 Q0 -10 8 -2 Q14 -7 22 1" fill="none" stroke="#CFE8F7" stroke-width="2.6" stroke-linecap="round" opacity=".85"/></g>`);
    n++;
  }

  // espuma de la costa
  const costa = Object.values(T.aristas).filter((a) => a.hexes.length === 1).map((a) => {
    const [p, q] = a.vertices.map((id) => P(T.vertices[id]));
    return `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}"/>`;
  }).join('');
  out.push(`<g stroke="#E8F4FB" stroke-width="22" stroke-linecap="round" opacity=".35">${costa}</g><g stroke="#fff" stroke-width="11" stroke-linecap="round" opacity=".55">${costa}</g>`);

  // fichas de terreno
  for (const id of T.ordenHexes) {
    const h = T.hexes[id];
    const t = e.terrenos[id];
    const ph = P(h);
    const x = ph.x.toFixed(1), y = ph.y.toFixed(1);
    if (!t) {
      out.push(`<g transform="translate(${x},${y})"><polygon points="${HEX}" fill="#E8D9B5" opacity=".35" stroke="url(#oro)" stroke-width="4" stroke-dasharray="10 8"/></g>`);
      continue;
    }
    const n = e.numeros[id];
    out.push(`<g transform="translate(${x},${y})" data-hex="${id}" class="ficha${terrenoNuevo.has(id) ? ' nueva' : ''}"><clipPath id="c${id}"><polygon points="${HEX}"/></clipPath>`
      + `<image href="${arte}/terrenos/${t}.webp" x="-100" y="-100" width="200" height="200" preserveAspectRatio="xMidYMid slice" clip-path="url(#c${id})"/>`
      + `<polygon class="brillo" points="${HEX}" fill="#FFF3B0" opacity="0"/>`
      + `<polygon points="${HEX}" fill="none" stroke="url(#oro)" stroke-width="6" stroke-linejoin="round"/>`
      + (n ? `<g class="${numeroNuevo.has(id) && !terrenoNuevo.has(id) ? 'num-nuevo' : ''}">${fichaNumero(n, false)}</g>` : '')
      + `<rect x="-40" y="50" width="80" height="20" rx="5" fill="url(#oro)" stroke="#5C4210" stroke-width="0.8"/><text y="64" text-anchor="middle" font-size="12.5" font-weight="700" fill="#3A2A12">${NOMBRES[t]}</text>`
      + '</g>');
  }

  // muelles
  const puertoNuevo = new Set(nuevas?.puertos || []);
  Object.values(T.puertos).forEach((p, i) => out.push(muelle(p, T, arte, i, P, e.puertos?.[p.id] ?? p.tipo ?? null, puertoNuevo.has(p.id))));

  // marco dorado
  out.push(`<polygon points="${puntosMar}" fill="none" stroke="url(#oro)" stroke-width="16" stroke-linejoin="round"/><polygon points="${puntosMar}" fill="none" stroke="#5C4210" stroke-width="2"/>`);

  const vb = [Math.min(...xs) - 14, Math.min(...ys) - 14, Math.max(...xs) - Math.min(...xs) + 28, Math.max(...ys) - Math.min(...ys) + 28].map((n) => Number(n.toFixed(0)));
  return { viewBox: vb, svg: DEFS + out.join('') };
}

/**
 * Capa que cambia con cada jugada: caminos, edificios, mapache y resaltados.
 * resaltar: { vertices:[], aristas:[], hexes:[] } jugadas posibles; elegido: vértice ya escogido.
 */
export function dibujarPiezas(e, { resaltar = {}, horizontal = true, elegido = null, escala = 1, marcaHex = null, elegidoHex = null, marcaPuerto = null, elegidoPuerto = null } = {}) {
  // escala = unidades SVG por pixel de pantalla: los resaltados nunca quedan más chicos que un dedo
  const rV = Math.max(13, 7 * escala), gA = Math.max(10, 5 * escala), gH = Math.max(7, 3 * escala);
  const T = e.tablero;
  const P = proyectar(horizontal);
  const HEX = horizontal ? HEX_PLANO : HEX_PUNTA;
  const colorDe = Object.fromEntries(e.jugadores.map((j) => [j.id, j.color]));
  const out = [];

  // armado: el lugar donde va la siguiente ficha (todos lo ven) y la ficha de la orilla elegida para empezar
  // armado de puertos: el muelle que sigue y el elegido para empezar (aro dorado), y los que se pueden tocar
  for (const id of [marcaPuerto, elegidoPuerto]) {
    if (!id) continue;
    const p = P(T.puertos[id]);
    out.push(`<g transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})"><circle r="31" fill="none" stroke="#3A2A12" stroke-width="${(gH * 2.4).toFixed(1)}" opacity=".5"/><circle r="31" fill="none" stroke="#FFE27A" stroke-width="${(gH * 1.4).toFixed(1)}" class="marca-hex"/></g>`);
  }
  for (const id of resaltar.puertos || []) {
    if (id === elegidoPuerto) continue;
    const p = P(T.puertos[id]);
    out.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="31" fill="#FFF7C2" fill-opacity=".25" stroke="#FFF7C2" stroke-width="${gH.toFixed(1)}" stroke-dasharray="${(gH * 2.4).toFixed(1)} ${(gH * 1.4).toFixed(1)}" class="toque-hex"/>`);
  }
  for (const id of [marcaHex, elegidoHex]) {
    if (!id) continue;
    const p = P(T.hexes[id]);
    out.push(`<g transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})"><polygon points="${HEX}" transform="scale(.93)" fill="#FFF7C2" fill-opacity=".38" stroke="#3A2A12" stroke-width="${(gH * 2.6).toFixed(1)}" stroke-linejoin="round" opacity=".5"/><polygon points="${HEX}" transform="scale(.93)" fill="none" stroke="#FFE27A" stroke-width="${(gH * 1.5).toFixed(1)}" stroke-linejoin="round" class="marca-hex"/></g>`);
  }
  // fichas que se pueden elegir (mapache, orilla del armado, lugar a ciegas)
  for (const id of resaltar.hexes || []) {
    const p = P(T.hexes[id]);
    out.push(`<polygon transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) scale(.9)" points="${HEX}" fill="#FFF7C2" fill-opacity=".32" stroke="#FFF7C2" stroke-width="${gH.toFixed(1)}" stroke-dasharray="${(gH * 2.4).toFixed(1)} ${(gH * 1.4).toFixed(1)}" class="toque-hex"/>`);
  }
  // mapache: señal de prohibido sobre el número y el mapache arriba
  if (e.mapache && e.terrenos[e.mapache]) {
    const p = P(T.hexes[e.mapache]);
    const n = e.numeros[e.mapache];
    const x = p.x.toFixed(1), y = p.y.toFixed(1);
    if (n) out.push(`<g transform="translate(${x},${y})">${fichaNumero(n, true)}</g>`);
    out.push(`<g transform="translate(${x},${y})"><g class="mapache" transform="translate(0,-56) scale(0.44)" style="filter:drop-shadow(0 0 2px rgba(255,255,255,.95))">${MAPACHE}</g></g>`);
  }
  // caminos
  for (const [aid, jug] of Object.entries(e.caminos)) {
    const [p, q] = T.aristas[aid].vertices.map((id) => P(T.vertices[id]));
    const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    out.push(`<g transform="translate(${((p.x + q.x) / 2).toFixed(1)},${((p.y + q.y) / 2).toFixed(1)}) rotate(${ang.toFixed(1)}) scale(1.15)">${camino(colorDe[jug])}</g>`);
  }
  // jugadas posibles: aristas
  for (const aid of resaltar.aristas || []) {
    const [p, q] = T.aristas[aid].vertices.map((id) => P(T.vertices[id]));
    const k = 0.18; // acortadas para que no tapen los vértices
    const x1 = p.x + (q.x - p.x) * k, y1 = p.y + (q.y - p.y) * k, x2 = q.x - (q.x - p.x) * k, y2 = q.y - (q.y - p.y) * k;
    out.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#3A2A12" stroke-width="${(gA * 1.5).toFixed(1)}" stroke-linecap="round" opacity=".55"/><line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#FFF7C2" stroke-width="${gA.toFixed(1)}" stroke-linecap="round" class="toque"/>`);
  }
  // edificios
  for (const [vid, ed] of Object.entries(e.edificios)) {
    const v = P(T.vertices[vid]);
    const pieza = ed.tipo === 'ciudad' ? ciudad(colorDe[ed.jugador]) : poblado(colorDe[ed.jugador]);
    out.push(`<g transform="translate(${v.x.toFixed(1)},${v.y.toFixed(1)}) scale(${ed.tipo === 'ciudad' ? 0.9 : 1})" style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))"><title>${ed.nombre}</title>${pieza}</g>`);
  }
  // jugadas posibles: vértices (y mejoras a ciudad, encima del poblado)
  for (const vid of resaltar.vertices || []) {
    const v = P(T.vertices[vid]);
    const r = e.edificios[vid] ? Math.max(22, rV * 1.5) : rV;
    out.push(`<circle cx="${v.x.toFixed(1)}" cy="${v.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${e.edificios[vid] ? 'none' : '#FFF7C2'}" stroke="${e.edificios[vid] ? '#FFF7C2' : '#8A6A12'}" stroke-width="${(e.edificios[vid] ? r * 0.25 : r * 0.2).toFixed(1)}" class="toque"/>`);
  }
  if (elegido) {
    const v = P(T.vertices[elegido]);
    out.push(`<circle cx="${v.x.toFixed(1)}" cy="${v.y.toFixed(1)}" r="${(rV * 1.2).toFixed(1)}" fill="#F7E08A" stroke="#3A2A12" stroke-width="${(rV * 0.22).toFixed(1)}"/>`);
  }
  return out.join('');
}

/**
 * Devuelve el SVG completo del tablero (fondo + piezas).
 * opciones.arte: ruta a la carpeta de arte. opciones.resaltar: { vertices:[], aristas:[], hexes:[] } para jugadas posibles.
 * opciones.horizontal (por defecto true): la isla acostada, más ancha que alta. Solo giran las posiciones;
 * ilustraciones, números y nombres siempre quedan derechos.
 */
export function dibujarTablero(e, { arte = 'arte', resaltar = {}, horizontal = true } = {}) {
  const f = dibujarFondo(e, { arte, horizontal });
  return `<svg viewBox="${f.viewBox.join(' ')}" xmlns="http://www.w3.org/2000/svg" style="font-family:Cambria,Georgia,serif">${f.svg}${dibujarPiezas(e, { resaltar, horizontal })}</svg>`;
}

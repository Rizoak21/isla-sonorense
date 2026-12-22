// Piezas de interfaz reutilizables: iconos de recurso, cartas, botones de cantidad.
import { RECURSOS } from '../motor/datos.js';
import { ENFOQUE } from './tablero-svg.js';
import { NOMBRE_RECURSO, CARTAS, UNIDAD_PREMIO } from './textos.js';
import { poblado, ciudad, camino } from './piezas.js';

export const ARTE = 'arte';

/** Recorte circular del recurso (igual que la carta de costos). */
export function icono(r, clase = '') {
  const [fx, fy, z] = ENFOQUE[r];
  const L = 26 * z;
  return `<svg class="ico ${clase}" viewBox="-13 -13 26 26" aria-label="${NOMBRE_RECURSO[r]}" role="img"><image href="${ARTE}/terrenos/${r}.webp" x="${(-L * fx).toFixed(1)}" y="${(-L * fy).toFixed(1)}" width="${L.toFixed(1)}" height="${L.toFixed(1)}" preserveAspectRatio="xMidYMid slice"/></svg>`;
}

/** Costo como fila de iconos: 2 heno + 3 mineral. */
export const costo = (c) => RECURSOS.flatMap((r) => Array(c[r] || 0).fill(r)).map((r) => icono(r, 'chico')).join('');

/** Carta de recurso de la mano. */
export function cartaRecurso(r, n) {
  return `<div class="carta-rec ${n ? '' : 'vacia'}" data-r="${r}" title="${NOMBRE_RECURSO[r]}"><span class="pic" style="background-image:url(${ARTE}/terrenos/${r}.webp)"></span><span class="nom">${NOMBRE_RECURSO[r]}</span><span class="cuenta">×${n}</span></div>`;
}

/** Carta de desarrollo en grande (detalle). */
export function cartaGrande(tipo) {
  const c = CARTAS[tipo];
  return `<div class="carta-des ${c.especial ? 'esp' : ''}"><div class="in"><div class="tit">${c.titulo}</div><div class="pic" style="background-image:url(${ARTE}/cartas/${c.arte}.webp)"></div><div class="tag">${c.tag}</div><div class="desc">${c.texto}</div></div></div>`;
}

/** Carta de desarrollo chiquita para la mano. */
export function cartaMini(tipo, n, { nueva = false } = {}) {
  const c = CARTAS[tipo];
  return `<button class="carta-mini ${c.especial ? 'esp' : ''}" data-carta="${tipo}" title="${c.titulo}" aria-label="${c.titulo}${n > 1 ? ` (${n})` : ''}"><span class="pic" style="background-image:url(${ARTE}/cartas/${c.arte}.webp)"></span>${n > 1 ? `<span class="cuenta">×${n}</span>` : ''}${nueva ? '<span class="nueva">nueva</span>' : ''}</button>`;
}

const NOMBRE_CORTO = { jauria: 'Jauría', granCamino: 'Camino' };
/** Premio (La jauría o Gran camino) junto a la isla: en gris con lo que falta, o a color si ya es tuyo. */
export function cartaPremio(tipo, falta) {
  const c = CARTAS[tipo];
  const palabra = falta === 1 ? 'Falta' : 'Faltan';
  const dice = falta ? `${c.titulo}: te ${palabra.toLowerCase()} ${falta} ${UNIDAD_PREMIO[tipo][falta === 1 ? 0 : 1]}` : `${c.titulo}: es tuya (2 puntos)`;
  return `<button class="carta-mini esp premio-mini ${falta ? 'gris' : ''}" data-carta="${tipo}" title="${dice}" aria-label="${dice}"><span class="pic" style="background-image:url(${ARTE}/cartas/${c.arte}.webp)"></span>${falta ? `<span class="falta"><small>${palabra}</small><b>${falta}</b></span>` : ''}<span class="nom">${falta ? NOMBRE_CORTO[tipo] : 'Tuya'}</span></button>`;
}

/** Icono plano de pieza con el color del jugador. */
export function pieza(tipo, color) {
  if (tipo === 'camino') return `<svg viewBox="-30 -9 60 18" class="pz">${camino(color)}</svg>`;
  if (tipo === 'ciudad') return `<svg viewBox="-29 -23 60 44" class="pz">${ciudad(color)}</svg>`;
  return `<svg viewBox="-19 -17 38 34" class="pz">${poblado(color)}</svg>`;
}

/** Selector de cantidades por recurso: [icono − n +]. */
export function selectorCantidades(nombre, valores, maximos, notas = {}) {
  return `<div class="selector" data-sel="${nombre}">${RECURSOS.map((r) => `<div class="fila-sel" data-r="${r}">${icono(r)}<span class="rn">${NOMBRE_RECURSO[r]}${notas[r] != null ? ` · ${notas[r]}` : ''}</span><button class="menos" aria-label="Menos ${NOMBRE_RECURSO[r]}" ${valores[r] <= 0 ? 'disabled' : ''}>−</button><span class="n">${valores[r]}</span><button class="mas" aria-label="Más ${NOMBRE_RECURSO[r]}" ${valores[r] >= maximos[r] ? 'disabled' : ''}>+</button></div>`).join('')}</div>`;
}

/** Fila de 5 recursos para elegir uno (tesoro, embargo, banco). */
export function eleccionRecurso(nombre, elegido = null, deshabilitados = {}, etiquetas = {}) {
  return `<div class="eleccion" data-ele="${nombre}">${RECURSOS.map((r) => `<button data-r="${r}" class="${elegido === r ? 'sel' : ''}" ${deshabilitados[r] ? 'disabled' : ''}>${icono(r)}<span>${etiquetas[r] ?? NOMBRE_RECURSO[r]}</span></button>`).join('')}</div>`;
}

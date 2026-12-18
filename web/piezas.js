// Dibujos SVG de las piezas (poblado, ciudad, camino, mapache) con los colores de cada jugador.

export const COLORES_JUGADOR = {
  azul: ['#378ADD', '#185FA5', '#042C53'],
  rojo: ['#E24B4A', '#A32D2D', '#501313'],
  naranja: ['#F28C28', '#B85E12', '#5A2A05'],
  blanco: ['#F4F1EA', '#CFC8B8', '#5F5E5A'],
  verde: ['#43A84F', '#25702F', '#0E3A16'],
  morado: ['#8E5CC9', '#5E3A93', '#2A1648'],
  // paleta ampliada (18-dic-2026): probados sobre todos los terrenos y el mar
  rosa: ['#E5197F', '#A10F58', '#4A0628'],
  turquesa: ['#20C4BE', '#128581', '#063E3C'],
  negro: ['#34343B', '#1C1C21', '#C4C4CC'],
  amarillo: ['#FFE11A', '#C9AC00', '#4D4100'],
  rosaClaro: ['#F49AC1', '#C9668F', '#5C2440'],
  lima: ['#B5E61D', '#7FA312', '#2F3D05'],
};

/** Poblado de adobe, centrado en (0,0). */
export function poblado(color) {
  const [f, d, s] = COLORES_JUGADOR[color];
  return `<g transform="translate(-80,-61)" stroke="${s}" stroke-width="1.5" stroke-linejoin="round">
<rect x="61" y="46" width="38" height="6" fill="${d}"/><rect x="63" y="52" width="34" height="24" fill="${f}"/>
<rect x="68" y="55" width="4" height="2.5" fill="${s}"/><rect x="78" y="55" width="4" height="2.5" fill="${s}"/><rect x="88" y="55" width="4" height="2.5" fill="${s}"/>
<rect x="76" y="64" width="8" height="12" fill="${s}"/><rect x="88" y="61" width="6" height="6" fill="${s}"/></g>`;
}

/** Ciudad tipo misión con campanario, centrada en (0,0). */
export function ciudad(color) {
  const [f, d, s] = COLORES_JUGADOR[color];
  return `<g transform="translate(-195,-55)" stroke="${s}" stroke-width="1.5" stroke-linejoin="round">
<rect x="166" y="46" width="44" height="6" fill="${d}"/><rect x="168" y="52" width="40" height="24" fill="${f}"/>
<rect x="208" y="34" width="16" height="42" fill="${f}"/><path d="M208 34 A8 8 0 0 1 224 34 Z" fill="${d}"/>
<rect x="213" y="40" width="6" height="9" rx="3" fill="${s}"/><rect x="180" y="61" width="10" height="15" rx="4" fill="${s}"/><rect x="196" y="58" width="6" height="6" fill="${s}"/></g>`;
}

/** Camino empedrado horizontal de 56 x 14, centrado en (0,0). */
export function camino(color) {
  const [f, , s] = COLORES_JUGADOR[color];
  const fila1 = [-27, -17.8, -8.6, 0.6, 9.8, 19].map((x) => `<rect x="${x}" y="-6" width="8.2" height="5.5" rx="1.5"/>`).join('');
  const fila2 = [-22.4, -13.2, -4, 5.2, 14.4].map((x) => `<rect x="${x}" y="0.5" width="8.2" height="5.5" rx="1.5"/>`).join('');
  return `<rect x="-28" y="-7" width="56" height="14" rx="3" fill="${s}"/><g fill="${f}">${fila1}<rect x="-27" y="0.5" width="3.6" height="5.5" rx="1.5"/>${fila2}<rect x="23.6" y="0.5" width="3.4" height="5.5" rx="1.5"/></g>`;
}

/** Mapache bandido, centrado en (0,0), unos 120 x 120. */
export const MAPACHE = `<g transform="translate(-195,-95)"><g stroke="#2C2C2A" stroke-width="1.6" stroke-linejoin="round"> <ellipse cx="222" cy="132" rx="8" ry="6" fill="#5F5E5A" transform="rotate(-30 222 132)"/> <ellipse cx="232" cy="123" rx="8" ry="6" fill="#D3D1C7" transform="rotate(-45 232 123)"/> <ellipse cx="240" cy="113" rx="8" ry="6" fill="#5F5E5A" transform="rotate(-55 240 113)"/> <ellipse cx="246" cy="102" rx="7.5" ry="5.5" fill="#D3D1C7" transform="rotate(-65 246 102)"/> <ellipse cx="249" cy="91" rx="6.5" ry="5" fill="#2C2C2A" transform="rotate(-75 249 91)"/> <ellipse cx="178" cy="149" rx="9" ry="4" fill="#5F5E5A"/><ellipse cx="202" cy="149" rx="9" ry="4" fill="#5F5E5A"/> <ellipse cx="190" cy="122" rx="26" ry="26" fill="#878787"/> <ellipse cx="190" cy="127" rx="14" ry="16" fill="#B4B2A9"/> <line x1="168" y1="112" x2="158" y2="116" stroke="#878787" stroke-width="7" stroke-linecap="round"/> <rect x="148" y="106" width="8" height="5" rx="1" fill="#854F0B"/> <circle cx="152" cy="124" r="13" fill="#BA7517"/> <polygon points="168,57 165,38 180,50" fill="#5F5E5A"/><polygon points="212,57 215,38 200,50" fill="#5F5E5A"/> <polygon points="169,55 167,43 177,51" fill="#D3D1C7" stroke="none"/><polygon points="211,55 213,43 203,51" fill="#D3D1C7" stroke="none"/> <ellipse cx="190" cy="72" rx="27" ry="20" fill="#878787"/> <ellipse cx="190" cy="80" rx="16" ry="11" fill="#D3D1C7"/> <path d="M164 68 Q177 60 190 69 Q203 60 216 68 Q212 79 200 76 Q190 72 180 76 Q168 79 164 68 Z" fill="#2C2C2A"/> <ellipse cx="190" cy="84" rx="3.5" ry="2.3" fill="#2C2C2A"/> <polygon points="171,92 209,92 190,106" fill="#A32D2D"/> </g> <circle cx="180" cy="69" r="2.6" fill="#F1EFE8"/><circle cx="200" cy="69" r="2.6" fill="#F1EFE8"/> <circle cx="180.6" cy="69.4" r="1.2" fill="#2C2C2A"/><circle cx="200.6" cy="69.4" r="1.2" fill="#2C2C2A"/></g>`;

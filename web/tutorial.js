// Tutorial para quien nunca ha jugado: páginas cortas, cada una con un dibujo hecho con el arte del juego.
// Los tableros de los dibujos son una isla de ejemplo fija (no tocan la partida que esté en curso).
import { crearTopologia, colocarPuertos } from '../motor/tablero.js';
import { puedeCamino } from '../motor/reglas.js';
import { RECURSOS, COSTOS, PUNTITOS } from '../motor/datos.js';
import { dibujarFondo, dibujarPiezas, fichaNumero, fichaBolsa, posiciones } from './tablero-svg.js';
import { MAPACHE } from './piezas.js';
import { ARTE, icono, costo, pieza } from './ui.js';
import { CARTAS, FRASES, NOMBRE_RECURSO } from './textos.js';

// ---------------------------------------------------------------- isla de ejemplo

const T = crearTopologia('base');
colocarPuertos(T);
const TERRENOS = ['madera', 'heno', 'arcilla', 'heno', 'lana', 'mineral', 'madera', 'desierto', 'arcilla', 'madera', 'heno', 'lana', 'mineral', 'lana', 'mineral', 'madera', 'arcilla', 'heno', 'lana'];
const NUMEROS = [11, 6, 5, 12, 9, 10, 3, null, 5, 8, 4, 8, 10, 3, 11, 9, 4, 6, 2];
const PUERTOS = ['3:1', 'madera', '3:1', 'lana', '3:1', 'heno', 'arcilla', '3:1', 'mineral'];
const porId = (lista, letra) => Object.fromEntries(lista.map((x, i) => [`${letra}${i}`, x]).filter(([, x]) => x != null));
const JUGADORES = [{ id: 'yo', color: 'azul' }, { id: 'ana', color: 'rojo' }, { id: 'beto', color: 'amarillo' }];
const POS = posiciones({ tablero: T });

/** Estado mínimo para dibujar: casas { vértice: [jugador, tipo] } y caminos { arista: jugador }. */
const ejemplo = (casas = {}, caminos = {}, mapache = null) => ({
  tablero: T, terrenos: porId(TERRENOS, 'h'), numeros: porId(NUMEROS, 'h'), puertos: porId(PUERTOS, 'p'), jugadores: JUGADORES, mapache, caminos,
  edificios: Object.fromEntries(Object.entries(casas).map(([v, [jugador, tipo = 'poblado']]) => [v, { jugador, tipo, nombre: '' }])),
});

let serie = 0;
/** Pedazo de la isla de ejemplo. Los ids van con prefijo para no chocar con los del tablero de la partida. */
function escena(e, { ver = null, resaltar = {}, extra = '' } = {}) {
  const f = dibujarFondo(e);
  const p = `tut${++serie}-`;
  const dentro = `${f.svg}${dibujarPiezas(e, { resaltar })}${extra}`.replace(/ id="/g, ` id="${p}`).replace(/url\(#/g, `url(#${p}`).replace(/ data-hex="[^"]*"/g, '');
  return `<svg class="tut-escena" viewBox="${(ver || f.viewBox).join(' ')}" preserveAspectRatio="xMidYMid ${ver ? 'slice' : 'meet'}" style="font-family:Cambria,Georgia,serif" aria-hidden="true">${dentro}</svg>`;
}
const en = (v) => POS.vertices[v];
const tache = (v) => `<g transform="translate(${en(v).x.toFixed(1)},${en(v).y.toFixed(1)})"><circle r="13" fill="#FBF3DF" stroke="#B3261E" stroke-width="3.5"/><path d="M-5 -5 5 5M5 -5-5 5" stroke="#B3261E" stroke-width="3.8" stroke-linecap="round"/></g>`;
/** Aro que late dentro de una ficha, sin taparle el número ni el dibujo. */
const aroFicha = (h) => `<polygon class="toque" transform="translate(${POS.hexes[h].x.toFixed(1)},${POS.hexes[h].y.toFixed(1)}) scale(.86)" points="100,0 50,86.6 -50,86.6 -100,0 -50,-86.6 50,-86.6" fill="none" stroke="#FFE27A" stroke-width="7" stroke-linejoin="round"/>`;
const palomita = (v) => `<g transform="translate(${en(v).x.toFixed(1)},${en(v).y.toFixed(1)})"><circle r="15" fill="#2E7D3A" stroke="#FFF7C2" stroke-width="3.5"/><path d="M-6.5 0.5-2 5.5 7-5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`;

// ---------------------------------------------------------------- piezas de los dibujos

const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
/** Dado plano como los del juego: el 1 amarillo con puntos rojos y el 2 rojo con puntos amarillos. */
const dado = (n, rojo = false) => `<svg class="tut-dado" viewBox="-20 -20 40 40" aria-hidden="true"><rect x="-18" y="-18" width="36" height="36" rx="8" fill="${rojo ? '#C62828' : '#FFE11A'}" stroke="${rojo ? '#5C1410' : '#8A6A12'}" stroke-width="1.6"/>${PIPS[n].map(([x, y]) => `<circle cx="${x * 9.5}" cy="${y * 9.5}" r="3.6" fill="${rojo ? '#FFE11A' : '#C62828'}"/>`).join('')}</svg>`;
const carta = (r) => `<span class="tut-carta" style="background-image:url(${ARTE}/terrenos/${r}.webp)"><i>${NOMBRE_RECURSO[r]}</i></span>`;
const desarrollo = (t) => `<span class="tut-des${CARTAS[t].especial ? ' esp' : ''}"><span class="pic" style="background-image:url(${ARTE}/cartas/${CARTAS[t].arte}.webp)"></span><i>${CARTAS[t].titulo}</i></span>`;
const lamina = (html, clase = '') => `<div class="tut-lamina ${clase}">${html}</div>`;
const pie = (html) => `<div class="tut-pie">${html}</div>`;
const boton = (t, clase = 'sec') => `<span class="tut-btn ${clase}">${t}</span>`;
const FLECHA = '<svg class="tut-flecha" viewBox="0 0 40 24" aria-hidden="true"><path d="M3 12h30M24 4l10 8-10 8" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const mapacheSuelto = '<svg class="tut-mapache" viewBox="-62 -62 124 124" aria-hidden="true">' + MAPACHE + '</svg>';

// ---------------------------------------------------------------- dibujos

const DIBUJOS = {
  isla: () => escena(ejemplo(
    { v18: ['yo'], v31: ['yo', 'ciudad'], v14: ['ana'], v42: ['ana', 'ciudad'], v12: ['beto'], v33: ['beto'] },
    { a21: 'yo', a26: 'yo', a39: 'yo', a16: 'ana', a55: 'ana', a49: 'ana', a13: 'beto', a42: 'beto' }, 'h7')),

  puntos: () => lamina([
    [pieza('poblado', 'azul'), 'Poblado', 1], [pieza('ciudad', 'azul'), 'Ciudad', 2],
    ...['monumento', 'jauria', 'granCamino'].map((t) => [`<span class="tut-mini" style="background-image:url(${ARTE}/cartas/${CARTAS[t].arte}.webp)"></span>`, CARTAS[t].titulo, t === 'monumento' ? 1 : 2]),
  ].map(([d, n, p]) => `<div class="tut-fila"><span class="d">${d}</span><b>${n}</b><span class="tut-pts">${p} ${p === 1 ? 'punto' : 'puntos'}</span></div>`).join(''), 'filas'),

  pantalla: () => {
    const caja = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="#123E66" stroke="#C9A227" stroke-width="1.2"/>${extra}`;
    const num = (n, x, y) => `<g transform="translate(${x},${y})"><circle r="11.5" fill="#B3261E" stroke="#FFF7C2" stroke-width="2"/><text y="5" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">${n}</text></g>`;
    const bot = (x, y, w, t, oro) => `<rect x="${x}" y="${y}" width="${w}" height="19" rx="4" fill="${oro ? '#E3C252' : '#FBF3DF'}" stroke="#5C4210"/><text x="${x + w / 2}" y="${y + 13}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#3A2A12">${t}</text>`;
    const jug = [['#378ADD', 'Tú', 4], ['#E24B4A', 'Ana', 3], ['#FFE11A', 'Beto', 2]].map(([c, n, p], i) => caja(6, 44 + i * 42, 70, 36, `<rect x="6" y="${44 + i * 42}" width="5" height="36" rx="2" fill="${c}"/><text x="17" y="${66 + i * 42}" font-size="11" font-weight="700" fill="#EAF2FB">${n}</text><text x="69" y="${66 + i * 42}" text-anchor="end" font-size="13" font-weight="700" fill="#F7E08A">${p}</text>`)).join('');
    const mano = RECURSOS.map((r, i) => `<image href="${ARTE}/terrenos/${r}.webp" x="${14 + i * 35}" y="246" width="30" height="42" preserveAspectRatio="xMidYMid slice"/><rect x="${14 + i * 35}" y="246" width="30" height="42" rx="3" fill="none" stroke="#C9A227" stroke-width="2.5"/>`).join('');
    return `<div class="tut-pantalla"><svg viewBox="0 0 400 300" style="font-family:Cambria,Georgia,serif" aria-hidden="true">
      ${jug}${caja(6, 238, 268, 56, mano)}${caja(280, 6, 114, 288)}
      <rect x="287" y="36" width="100" height="58" rx="5" fill="#0E3355" stroke="#C9A227" stroke-width="1.5"/>
      ${bot(336, 43, 46, 'Tirar', true)}${bot(336, 67, 46, 'Terminar')}
      ${bot(287, 104, 47, 'Camino')}${bot(340, 104, 47, 'Poblado')}${bot(287, 127, 47, 'Ciudad')}${bot(340, 127, 47, 'Carta')}
      ${bot(287, 162, 100, 'Comerciar')}${bot(287, 185, 47, 'Costos')}${bot(340, 185, 47, 'Cartas')}
      <g fill="#7FA6CC"><rect x="289" y="222" width="90" height="4" rx="2"/><rect x="289" y="234" width="76" height="4" rx="2"/><rect x="289" y="246" width="84" height="4" rx="2"/><rect x="289" y="258" width="60" height="4" rx="2"/><rect x="289" y="270" width="80" height="4" rx="2"/></g>
      </svg><div class="tut-mapa">${DIBUJOS.isla()}</div><div class="tut-dados2">${dado(5)}${dado(3, true)}</div>
      <svg class="encima" viewBox="0 0 400 300" style="font-family:Cambria,Georgia,serif" aria-hidden="true">${num(1, 63, 32)}${num(2, 100, 24)}${num(3, 214, 267)}${num(4, 299, 22)}${num(5, 337, 125)}${num(6, 337, 183)}${num(7, 380, 280)}</svg></div>`;
  },

  terrenos: () => lamina([['madera', 'Bosque'], ['arcilla', 'Cerro'], ['lana', 'Pasto'], ['heno', 'Henar'], ['mineral', 'Montaña'], ['desierto', 'Desierto']]
    .map(([t, n]) => `<div class="tut-ter">${fichaBolsa('terrenos', t).replace(/bolsa-/g, `tut${++serie}-`).replace(/url\(#oro\)/g, '#C9A227')}<span>${n}</span><b>${t === 'desierto' ? 'No da nada' : `Da ${NOMBRE_RECURSO[t].toLowerCase()}`}</b></div>`).join(''), 'rejilla3'),

  numeros: () => {
    const orden = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const cols = orden.map((n, i) => {
      const x = 27 + i * 34.6, k = PUNTITOS[n] ?? 6, alto = k * 27, rojo = n === 6 || n === 8;
      const cara = n === 7
        ? `<g transform="translate(${x},${222 - alto - 21}) scale(.31)">${MAPACHE}</g>`
        : `<g transform="translate(${x},${222 - alto - 20}) scale(.62)">${fichaNumero(n)}</g>`;
      return `<rect x="${x - 13}" y="${222 - alto}" width="26" height="${alto}" rx="4" fill="${n === 7 ? '#5F5E5A' : rojo ? '#B3261E' : '#C9A227'}"/><text x="${x}" y="${216}" text-anchor="middle" font-size="14" font-weight="700" fill="${n === 7 || rojo ? '#fff' : '#3A2A12'}">${k}</text>${cara}<text x="${x}" y="240" text-anchor="middle" font-size="15" font-weight="700" fill="#3A2A12">${n}</text>`;
    }).join('');
    return lamina(`<svg class="tut-grafica" viewBox="0 0 400 275" style="font-family:Cambria,Georgia,serif" aria-hidden="true">${cols.replace(/url\(#oro\)/g, '#C9A227')}<text x="200" y="266" text-anchor="middle" font-size="14.5" fill="#5C4210">De 36 combinaciones de dados, cuántas dan cada suma</text></svg>`, 'solo');
  },

  inicio: () => escena(ejemplo({ v18: ['yo'] }, { a22: 'yo' }), { ver: [-125, -148, 420, 315] })
    + pie(`<span>Recibes</span>${icono('lana')}${icono('mineral')}${icono('madera')}`),

  turno: () => lamina([
    ['1', `${dado(5)}${dado(3, true)}`, 'Tirar', 'oro'],
    ['2', `${icono('madera')}${FLECHA}${icono('lana')}`, 'Comerciar', 'sec'],
    ['3', `${pieza('camino', 'azul')}${pieza('poblado', 'azul')}${pieza('ciudad', 'azul')}`, 'Construir', 'sec'],
    ['4', '<span class="tut-nota">Le toca al de tu izquierda</span>', 'Terminar turno', 'sec'],
  ].map(([n, d, t, c]) => `<div class="tut-fila"><span class="tut-num">${n}</span><span class="d ancho">${d}</span>${boton(t, c)}</div>`).join(''), 'filas'),

  reparto: () => escena(ejemplo({ v18: ['yo'], v31: ['yo', 'ciudad'], v29: ['ana'] }, { a21: 'yo', a26: 'yo', a39: 'yo', a37: 'ana' }), { ver: [-210, -148, 420, 315], extra: aroFicha('h9') })
    + pie(`${dado(5)}${dado(3, true)}<b>= 8</b><span>Tú:</span>${icono('madera')}${icono('madera')}${icono('madera')}<span>Ana:</span>${icono('madera')}`),

  costos: () => lamina([['camino', 'Camino', pieza('camino', 'azul')], ['poblado', 'Poblado', pieza('poblado', 'azul')], ['ciudad', 'Ciudad', pieza('ciudad', 'azul')], ['desarrollo', 'Carta', `<img src="${ARTE}/cartas/reverso-desarrollo.svg" alt="">`]]
    .map(([k, n, d]) => `<div class="tut-fila"><b class="n">${n}</b><span class="d costo">${costo(COSTOS[k])}</span><span class="igual">=</span><span class="d fin">${d}</span></div>`).join(''), 'filas'),

  caminos: () => {
    const e = ejemplo({ v18: ['yo'], v15: ['ana'] }, { a22: 'yo', a31: 'ana' });
    return escena(e, { ver: [-165, -208, 480, 360], resaltar: { aristas: Object.keys(T.aristas).filter((a) => puedeCamino(e, 'yo', a)) } })
      + pie('<span class="luz"></span><span>Aquí puedes poner tu camino</span>');
  },

  poblados: () => escena(ejemplo({ v18: ['yo'], v25: ['ana'] }, { a22: 'yo', a23: 'yo', a17: 'yo', a32: 'ana' }), { ver: [-160, -305, 440, 330], extra: tache('v19') + tache('v15') + palomita('v14') }),

  ciudades: () => lamina(`<div class="tut-mejora"><div>${pieza('poblado', 'azul')}<b>Poblado</b><span>1 punto</span><span>1 carta por ficha</span></div><div class="medio">${FLECHA}</div><div>${pieza('ciudad', 'azul')}<b>Ciudad</b><span>2 puntos</span><span>2 cartas por ficha</span></div></div>
    <div class="tut-fila centro"><b>Cuesta</b><span class="d costo">${costo(COSTOS.ciudad)}</span></div>`, 'columna'),

  comprar: () => lamina(`<div class="tut-mejora compra"><div class="costo3">${['lana', 'heno', 'mineral'].map((r) => icono(r)).join('')}</div><div class="medio">${FLECHA}</div><img src="${ARTE}/cartas/reverso-desarrollo.svg" alt=""></div>
    <div class="tut-abanico">${['perroGuardian', 'obraPublica', 'tesoro', 'embargo', 'monumento'].map(desarrollo).join('')}</div>`, 'columna'),

  cartas1: () => lamina(['perroGuardian', 'obraPublica'].map(desarrollo).join(''), 'cartas dos'),
  cartas2: () => lamina(['tesoro', 'embargo', 'monumento'].map(desarrollo).join(''), 'cartas tres'),

  banco: () => lamina(`<div class="tut-cambio"><div class="cuatro">${carta('madera').repeat(4)}</div>${FLECHA}<div>${carta('mineral')}</div></div>
    <div class="tut-fila centro"><b>4 iguales por 1 cualquiera</b></div>`, 'columna'),

  puertos: () => {
    // el muelle de madera, con tu poblado en una de sus pasarelas
    const [id, tipo] = Object.entries(porId(PUERTOS, 'p')).find(([, t]) => t === 'madera');
    const p = POS.puertos[id], v = T.puertos[id].vertices[0], arista = T.vertices[v].aristas.find((a) => a !== T.puertos[id].arista);
    const cx = p.x * 0.8, cy = p.y * 0.8;
    return escena(ejemplo({ [v]: ['yo'] }, { [arista]: 'yo' }), { ver: [cx - 200, cy - 126, 400, 300] })
      + pie(`${icono(tipo)}${icono(tipo)}${FLECHA}<b>1 cualquiera</b>`);
  },

  proponer: () => lamina(`<div class="tut-ventana"><div class="t">Comerciar con jugadores</div>
    <div class="par"><span>Doy</span>${icono('madera')}<span>Pido</span>${icono('lana')}</div>
    <div class="resp"><i style="background:#E24B4A"></i>Ana<em class="si">${FRASES.trato}</em>${boton('Cerrar trato', 'oro')}</div>
    <div class="resp"><i style="background:#FFE11A"></i>Beto<em>${FRASES.niLoco}</em></div>
    <div class="barra"><u></u><span>34 s</span></div></div>`, 'solo'),

  recibir: () => lamina(`<div class="tut-ventana"><div class="t">Ana te ofrece un trato</div>
    <div class="par"><span>Te da</span>${icono('arcilla')}<span>Te pide</span>${icono('heno')}</div>
    <div class="barra"><u></u><span>34 s</span></div>
    <div class="cuatro-btn">${boton(FRASES.niLoco)}${boton(FRASES.noTengo)}${boton(FRASES.contra)}${boton(FRASES.trato, 'oro')}</div></div>`, 'solo'),

  siete: () => lamina(`<div class="tut-siete">${dado(4)}${dado(3, true)}<b>= 7</b>${mapacheSuelto}</div>
    <div class="tut-fila"><span class="tut-num">1</span><span>Más de 7 cartas: tiras la mitad</span></div>
    <div class="tut-fila"><span class="tut-num">2</span><span>Quien tiró mueve al mapache</span></div>
    <div class="tut-fila"><span class="tut-num">3</span><span>Y le roba 1 carta a un vecino</span></div>`, 'filas'),

  mapache: () => escena(ejemplo({ v18: ['ana'], v31: ['beto', 'ciudad'], v29: ['yo'] }, { a21: 'ana', a40: 'beto', a37: 'yo' }, 'h9'), { ver: [-210, -148, 420, 315] })
    + pie('<span>Con el mapache aquí, el 8 no le da madera a nadie</span>'),

  premios: () => lamina(['jauria', 'granCamino'].map(desarrollo).join(''), 'cartas dos'),

  consejos: () => escena(ejemplo({ v18: ['yo', 'ciudad'], v31: ['yo'], v43: ['yo', 'ciudad'], v14: ['yo'], v42: ['ana'], v12: ['beto'] },
    { a22: 'yo', a23: 'yo', a21: 'yo', a26: 'yo', a39: 'yo', a44: 'yo', a56: 'yo', a55: 'ana', a13: 'beto' }, 'h7'), { ver: [-265, -165, 500, 375] }),
};

// ---------------------------------------------------------------- páginas

const pasos = (...l) => `<ol>${l.map((x) => `<li>${x}</li>`).join('')}</ol>`;
const lista = (...l) => `<ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const tip = (t) => `<p class="tut-tip"><b>Consejo:</b> ${t}</p>`;

/** reglas: las de tu partida (o las normales si todavía no empieza): { puntos, doble, porTurno }. */
function paginas({ puntos, doble, porTurno }) {
  const cuantas = porTurno === 0 ? 'todas las que quieras' : porTurno === 1 ? 'solo 1' : `hasta ${porTurno}`;
  return [
    ['isla', '¿De qué se trata?', `<p>Tú y tus rivales llegan a una isla vacía. Cada quien construye <b>caminos</b>, <b>poblados</b> y <b>ciudades</b> con los recursos que da la tierra.</p>
      <p>Gana quien junte primero <b>${puntos} puntos</b>, y solo se gana en tu propio turno.</p>
      <p>En cada turno tiras los dados, recibes recursos, los cambias si te faltan y construyes. Con más construcciones recibes más recursos.</p>`],
    ['puntos', '¿Cómo se ganan puntos?', `${lista('Cada <b>poblado</b> (tu casa de adobe) vale 1.', 'Cada <b>ciudad</b> (pueblo con su misión) vale 2.', 'Cada carta <b>Monumento</b> vale 1 y es secreta.', '<b>La jauría</b> y el <b>Gran camino</b> son premios de 2. Solo hay uno de cada uno y te los pueden quitar.')}
      <p>Los caminos no dan puntos solos, pero sin ellos no llegas a lugares nuevos.</p>`],
    ['pantalla', 'Conoce la pantalla', pasos('<b>Jugadores:</b> sus puntos a la vista y cuántas cartas tienen.', '<b>La isla.</b> Acércala con dos dedos o con + y −.', '<b>Tu mano:</b> tus recursos y tus cartas.', '<b>Qué te toca hacer</b>, los dados, Tirar y Terminar.', '<b>Construir:</b> se prende lo que ya puedes pagar.', '<b>Comerciar</b>, y la ayuda de Costos y Cartas.', '<b>Bitácora:</b> lo que ha pasado.')],
    ['terrenos', 'La tierra da recursos', `<p>La isla está hecha de fichas de seis lados. Cada tipo de terreno da <b>un recurso</b>: madera, arcilla, lana, heno o mineral.</p>
      <p>Para recibir de una ficha necesitas un poblado o una ciudad en una de sus <b>esquinas</b>. Una esquina puede tocar hasta tres fichas, así que una sola casa puede darte tres recursos distintos.</p>
      <p>El <b>desierto</b> no da nada.</p>`],
    ['numeros', 'Los números de las fichas', `<p>Cada ficha tiene un número del 2 al 12. Cuando los dos dados <b>suman ese número</b>, la ficha da su recurso.</p>
      <p>No todos salen igual de seguido. Los <b>puntitos</b> debajo del número te lo dicen: más puntitos, más sale. El <b>6</b> y el <b>8</b>, en rojo, son los mejores. El 2 y el 12 casi no salen.</p>
      <p>El 7 no está en ninguna ficha: despierta al mapache.</p>`],
    ['inicio', 'El arranque', `<p>Los dados deciden quién empieza. Luego cada quien pone <b>2 poblados con 1 camino cada uno</b>, gratis:</p>
      ${pasos('Toca una esquina iluminada: ahí va tu poblado.', 'Toca una orilla iluminada junto a él: ahí va tu camino.')}
      <p>Se pone en orden y luego al revés: quien puso primero también pone al último. ${doble ? 'Cada poblado' : 'Tu <b>segundo</b> poblado'} te da de una vez 1 recurso por cada ficha que toca.</p>
      ${tip('busca esquinas con números de muchos puntitos y con recursos distintos.')}`],
    ['turno', 'Tu turno, paso a paso', `${pasos('<b>Tira los dados.</b> Todos los que tengan casa en las fichas de ese número reciben, no solo tú.', '<b>Comercia</b> con el banco o con los demás, si te falta algo.', '<b>Construye</b> o compra cartas, todo lo que puedas pagar.', '<b>Termina tu turno.</b>')}
      <p>Puedes comerciar y construir en el orden que quieras y varias veces, pero siempre <b>después de tirar</b>.</p>`],
    ['reparto', 'Así se reparten los recursos', `<p>Ejemplo: los dados suman <b>8</b> y el bosque del centro tiene el 8.</p>
      ${lista('Tu <b>poblado</b> (azul) recibe 1 madera.', 'Tu <b>ciudad</b> (azul) recibe 2 maderas.', 'El poblado de Ana (rojo) recibe 1 madera.')}
      <p>Se reparte solo, en el turno de quien sea. Por eso recibes cartas aunque no te toque jugar.</p>`],
    ['costos', '¿Qué cuesta cada cosa?', `<p>Pagas con las cartas de recurso de tu mano. En el panel de la derecha:</p>
      ${pasos('Toca <b>Camino</b>, <b>Poblado</b> o <b>Ciudad</b>. Si el botón está apagado, te faltan recursos o no hay dónde ponerlo.', 'Los lugares permitidos se <b>iluminan</b> en la isla.', 'Toca uno y listo: se paga solo.')}
      <p>Si te arrepientes antes de tocar el lugar, toca otra vez el botón. El botón <b>Costos</b> te enseña esta lista cuando quieras.</p>`],
    ['caminos', 'Construir caminos', `<p>Cuesta <b>1 madera + 1 arcilla</b>. Va en la orilla entre dos fichas.</p>
      ${lista('Tiene que <b>tocar algo tuyo</b>: otro camino, un poblado o una ciudad.', 'En cada orilla cabe un solo camino.', 'No puedes seguir a través del poblado o la ciudad de otro jugador.')}
      <p>Sirven para llegar a esquinas nuevas donde fundar poblados y para ganar el premio Gran camino. Tienes 15.</p>`],
    ['poblados', 'Construir poblados', `<p>Cuesta <b>madera + arcilla + lana + heno</b> y vale 1 punto. Va en una esquina que cumpla dos cosas:</p>
      ${lista('Que llegue hasta ahí un <b>camino tuyo</b>.', 'Que <b>ninguna esquina de al lado</b> tenga casa, ni tuya ni de nadie.')}
      <p>En el dibujo, las esquinas con tache están pegadas a una casa. La de la palomita está libre: ahí sí. Tienes 5 poblados.</p>
      ${tip('entre dos casas siempre hay por lo menos 2 caminos de distancia.')}`],
    ['ciudades', 'Subir un poblado a ciudad', `<p>Cuesta <b>2 heno + 3 mineral</b>. No va en un lugar vacío: <b>cambia uno de tus poblados</b> por una ciudad.</p>
      ${pasos('Toca <b>Ciudad</b>.', 'Toca el poblado tuyo que quieres mejorar.')}
      <p>Pasa de 1 a 2 puntos y desde ese momento recibe <b>el doble</b>. El poblado que quitas regresa a tus piezas y lo puedes usar en otro lado. Tienes 4 ciudades.</p>
      ${tip('empieza por el poblado que toca el 6 o el 8.')}`],
    ['comprar', 'Cartas de desarrollo', `<p>Cuestan <b>lana + heno + mineral</b>. Toca <b>Carta</b> y te sale una al azar. Los demás solo ven que compraste, no cuál.</p>
      ${lista('Para usarla, tócala en tu mano y luego en <b>Jugar</b>.', 'La que compras hoy se juega <b>en otro turno</b>, no en este.', `Puedes jugar <b>${cuantas}</b> por turno, antes o después de tirar los dados.`)}
      <p>El botón <b>Cartas</b> te recuerda para qué sirve cada una.</p>`],
    ['cartas1', 'Perro guardián y Obra pública', `<p><b>Perro guardián.</b> Mueve al mapache a otra ficha y quítale 1 carta a un jugador que tenga casa ahí. Úsalo para sacar al mapache de tus tierras. Es la carta que más hay, y con 3 jugados ganas La jauría.</p>
      <p><b>Obra pública.</b> Pon 2 caminos sin pagar nada. Sirve para ganarle un buen lugar a alguien o para alcanzar el Gran camino.</p>`],
    ['cartas2', 'Tesoro, Embargo y Monumento', `<p><b>Tesoro.</b> Toma del banco 2 recursos, los que quieras. Es ideal cuando te faltan justo dos para construir.</p>
      <p><b>Embargo.</b> Nombra un recurso y todos te entregan <b>todas</b> sus cartas de ese tipo. Juégalo cuando hayan recibido mucho de algo.</p>
      <p><b>Monumento.</b> Vale 1 punto y no se juega: guárdalo. Cuenta solo y nadie sabe que lo tienes hasta el final.</p>`],
    ['banco', 'Cambiar con el banco', `<p>¿Te sobra de uno y te falta de otro? En tu turno, después de tirar:</p>
      ${pasos('Toca <b>Comerciar</b> y luego <b>Banco y puertos</b>.', 'En <b>Doy</b>, elige lo que te sobra.', 'En <b>Recibo</b>, elige lo que necesitas.', 'Toca <b>Cambiar</b>.')}
      <p>El banco pide <b>4 cartas iguales por 1</b>. Es caro, pero no dependes de nadie y puedes hacerlo varias veces.</p>`],
    ['puertos', 'Los puertos', `<p>En la costa hay muelles. Si tienes un poblado o ciudad en una de las <b>dos esquinas</b> donde llegan sus pasarelas, el banco te cobra menos:</p>
      ${lista('<b>3:1</b> con «?»: 3 cartas iguales, de lo que sea, por 1.', '<b>2:1</b> con un dibujo: 2 cartas <b>de ese recurso</b> por 1.')}
      <p>No tienes que hacer nada más: la ventana <b>Comerciar</b> ya te muestra tu mejor precio.</p>
      ${tip('un puerto 2:1 vale mucho si produces bastante de ese recurso.')}`],
    ['proponer', 'Proponer un trato', `<p>En tu turno puedes cambiar cartas con los demás:</p>
      ${pasos('Toca <b>Comerciar</b> y luego <b>Con jugadores</b>.', 'Marca con + lo que <b>das</b> y lo que <b>pides</b>.', 'Elige a quién y toca <b>Ofrecer trato</b>.', 'Si alguien acepta, toca <b>Cerrar trato</b>. Tú escoges con quién.')}
      <p>Cada oferta dura <b>45 segundos</b> y puedes hacer <b>5 por turno</b>. Mientras no lo cierres, nadie entrega nada.</p>`],
    ['recibir', 'Cuando te ofrecen un trato', `${lista(`<b>${FRASES.trato}:</b> aceptas. El cambio se hace cuando quien ofreció lo cierra.`, `<b>${FRASES.contra}:</b> le propones otras cantidades.`, `<b>${FRASES.noTengo}</b> o <b>${FRASES.niLoco}:</b> le dices que no.`)}
      <p>Fíjate bien: <b>Te da</b> es lo que recibes y <b>Te pide</b> es lo que entregas.</p>
      <p>Si cierras la ventana con la ✕, la oferta te espera en el botón <b>Ver oferta</b>.</p>
      ${tip('no le des a quien va ganando justo lo que necesita.')}`],
    ['siete', '¡Salió 7!', `<p>Con el 7 nadie recibe recursos y pasa esto:</p>
      ${pasos('Quien tenga <b>más de 7 cartas</b> de recurso escoge la mitad y las pierde. Con 9 cartas, pierde 4.', 'Quien tiró el 7 mueve al <b>mapache</b> a otra ficha.', 'Luego le roba <b>1 carta</b> a un jugador con casa en esa ficha, sin ver cuál es.')}
      ${tip('el 7 es la suma que más sale. Si ya tienes 8 cartas o más, gasta antes de terminar tu turno.')}`],
    ['mapache', 'El mapache estorba', `<p>La ficha donde está el mapache <b>no da nada</b>, aunque salga su número. El número se marca en rojo para que lo notes.</p>
      <p>Se queda ahí hasta que salga otro 7 o alguien juegue un <b>Perro guardián</b>.</p>
      ${lista('Mándalo a la mejor ficha de quien va ganando.', 'Cuida que no sea una ficha tuya.', 'Si está en la tuya, un Perro guardián lo corre, incluso <b>antes</b> de tirar los dados.')}`],
    ['premios', 'Los dos premios', `<p><b>La jauría (2 puntos).</b> Para el primero que <b>juegue 3 perros guardianes</b>. Los que tienes en la mano no cuentan.</p>
      <p><b>Gran camino (2 puntos).</b> Para el primero con <b>5 caminos seguidos</b>. Las ramas no se suman, y una casa ajena a la mitad lo corta.</p>
      <p>Si otro te <b>supera</b>, se lleva el premio y sus 2 puntos. Si solo te empata, te lo quedas. Junto a la isla, abajo a la izquierda, ves cuánto te falta.</p>`],
    ['consejos', '¡Listo para jugar!', `${lista('Al principio, <b>madera y arcilla</b> valen oro: son caminos y poblados.', 'Más adelante, <b>heno y mineral</b> para ciudades y cartas.', 'Toca muchos números distintos: así recibes casi en cada tirada.', 'Pregunta y comercia seguido, casi siempre sale mejor que el 4 por 1.', 'Fíjate quién va arriba y mándale el mapache.')}
      <p>Para practicar, juega contra bots en nivel <b>Principiante</b> y sin prisa: contra bots tu turno no tiene reloj.</p>`],
  ].map(([dibujo, titulo, texto]) => ({ dibujo, titulo, texto }));
}

// ---------------------------------------------------------------- ventana

/**
 * Pinta el tutorial dentro de una caja. opciones: { pagina, reglas, alCambiar(n), alTerminar(), final } (final = texto del último botón).
 * Devuelve { mover(±1) } para las flechas del teclado.
 */
export function montarTutorial(caja, { pagina = 0, reglas, alCambiar = () => {}, alTerminar = () => {}, final = 'Terminar' }) {
  const lasPaginas = paginas(reglas);
  const ultima = lasPaginas.length - 1;
  let n = Math.min(Math.max(0, pagina), ultima), temas = false;
  caja.innerHTML = `<div class="tut"><div class="tut-cab"><h2></h2><button type="button" class="sec chico" data-t="temas"></button></div>
    <div class="tut-cuerpo"></div>
    <div class="tut-nav"><button type="button" class="sec" data-t="antes">Anterior</button><div class="tut-avance"><span></span><div class="tut-barra"><i></i></div></div><button type="button" class="oro" data-t="sigue"></button></div></div>`;
  const q = (s) => caja.querySelector(s);
  const pintar = () => {
    const p = lasPaginas[n];
    q('h2').textContent = temas ? 'Temas del tutorial' : p.titulo;
    q('[data-t="temas"]').textContent = temas ? 'Regresar' : 'Temas';
    q('.tut-cuerpo').innerHTML = temas
      ? `<div class="tut-temas">${lasPaginas.map((x, i) => `<button type="button" class="sec${i === n ? ' sel' : ''}" data-ir="${i}"><b>${i + 1}</b><span>${x.titulo}</span></button>`).join('')}</div>`
      : `<div class="tut-fig">${DIBUJOS[p.dibujo]()}</div><div class="tut-texto" tabindex="0">${p.texto}</div>`;
    q('.tut-avance span').textContent = `${n + 1} de ${ultima + 1}`;
    q('.tut-barra i').style.width = `${((n + 1) / (ultima + 1)) * 100}%`;
    q('[data-t="antes"]').disabled = n === 0;
    q('[data-t="sigue"]').textContent = n === ultima && !temas ? final : 'Siguiente';
  };
  const ir = (k) => { n = Math.min(Math.max(0, k), ultima); temas = false; alCambiar(n); pintar(); };
  q('.tut').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.ir) return ir(Number(b.dataset.ir));
    if (b.dataset.t === 'temas') { temas = !temas; pintar(); } else if (b.dataset.t === 'antes') ir(n - 1);
    else if (n === ultima && !temas) { alCambiar(0); alTerminar(); } else ir(n + 1);
  });
  pintar();
  return { mover: (d) => { if (n + d >= 0 && n + d <= ultima) ir(n + d); } };
}

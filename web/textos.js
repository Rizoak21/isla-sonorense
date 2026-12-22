// Textos de la interfaz: nombres, cartas y líneas de la bitácora.
import { RECURSOS } from '../motor/datos.js';

export const NOMBRE_RECURSO = { madera: 'Madera', arcilla: 'Arcilla', lana: 'Lana', heno: 'Heno', mineral: 'Mineral' };
export const NOMBRE_COLOR = { azul: 'Azul', rojo: 'Rojo', naranja: 'Naranja', blanco: 'Blanco', verde: 'Verde', morado: 'Morado', rosa: 'Rosa', turquesa: 'Turquesa', negro: 'Negro', amarillo: 'Amarillo', rosaClaro: 'Rosa claro', lima: 'Lima' };
const TERRENO = { madera: 'al bosque', arcilla: 'al cerro', lana: 'al pasto', heno: 'al henar', mineral: 'a la montaña', desierto: 'al desierto' };

export const CARTAS = {
  perroGuardian: { titulo: 'Perro guardián', arte: 'perro-guardian', tag: 'Desarrollo', texto: 'Corre al mapache a otra ficha y quédate con 1 carta al azar de un jugador que viva ahí. Cuenta para La jauría.' },
  obraPublica: { titulo: 'Obra pública', arte: 'obra-publica', tag: 'Desarrollo', texto: 'Construye 2 caminos sin pagar recursos.' },
  tesoro: { titulo: 'Tesoro', arte: 'tesoro', tag: 'Desarrollo', texto: 'Toma del banco 2 cartas de recurso, las que tú elijas.' },
  embargo: { titulo: 'Embargo', arte: 'embargo', tag: 'Desarrollo', texto: 'Nombra un recurso: todos los jugadores te entregan todas sus cartas de ese tipo.' },
  monumento: { titulo: 'Monumento', arte: 'monumento', tag: 'Desarrollo · 1 punto', texto: 'Vale 1 punto. Guárdala en secreto: cuenta sola cuando te dé la victoria.' },
  jauria: { titulo: 'La jauría', arte: 'la-jauria', tag: 'Especial · 2 puntos', texto: 'Para el primero que juegue 3 perros guardianes. Si otro juega más, se la queda.', especial: true },
  granCamino: { titulo: 'Gran camino', arte: 'gran-camino', tag: 'Especial · 2 puntos', texto: 'Para el primero con 5 caminos seguidos. Si otro hace uno más largo, se la queda.', especial: true },
};

export const ETAPA_ARMADO = { terrenos: 'recursos', numeros: 'números', puertos: 'puertos' };

export const FRASES = { trato: 'Trato hecho', niLoco: 'Ni loco', gracias: 'Gracias', noTengo: 'No tengo', contra: 'Contraoferta' };

export const listaCartas = (c) => RECURSOS.filter((r) => c[r]).map((r) => `${c[r]} ${NOMBRE_RECURSO[r].toLowerCase()}`).join(', ');

/** Línea de bitácora para un evento (ya filtrado con la vista del jugador). null = no se muestra. */
export function textoEvento(e, ev, yo) {
  const n = (id) => (id === yo ? 'Tú' : id ? e.jugadores.find((j) => j.id === id)?.nombre : '');
  const d = ev.datos || {};
  switch (ev.tipo) {
    case 'sorteo': return `Sorteo con dados: empieza ${n(d.primero)}`;
    case 'armado': return `El sistema puso los ${ETAPA_ARMADO[d.etapa]} al azar`;
    case 'espiral': return `${n(ev.jugador)} ${ev.jugador === yo ? 'empiezas' : 'empieza'} a poner los ${ETAPA_ARMADO[d.etapa]} (sentido ${d.sentido})`;
    case 'fichaColocada': {
      if (!d.auto) return null;
      const f = d.etapa === 'terrenos' ? (d.ficha === 'desierto' ? 'el desierto' : NOMBRE_RECURSO[d.ficha].toLowerCase())
        : d.etapa === 'puertos' ? `un puerto ${d.ficha === '3:1' ? '3:1' : `2:1 de ${NOMBRE_RECURSO[d.ficha].toLowerCase()}`}` : `un ${d.ficha}`;
      return `Se acabó el tiempo: el sistema puso ${f}`;
    }
    case 'colocacionInicial': return `${n(ev.jugador)} fundó ${d.nombre}${d.recibe && Object.values(d.recibe).some(Boolean) ? ` y recibió ${listaCartas(d.recibe)}` : ''}`;
    case 'dados': return `${n(ev.jugador)} tiró ${d.dados[0]} + ${d.dados[1]} = ${d.suma}`;
    case 'produccion': {
      const partes = Object.entries(d.recibido || {}).map(([id, c]) => `${n(id)}: ${listaCartas(c)}`);
      return partes.length ? `Reparto · ${partes.join(' · ')}` : 'Nadie recibe nada';
    }
    case 'construir': return d.tipo === 'camino' ? `${n(ev.jugador)} hizo un camino${d.gratis ? ' gratis' : ''}` : d.tipo === 'poblado' ? `${n(ev.jugador)} fundó ${d.nombre}` : `${d.nombre} ahora es ciudad`;
    case 'compraDesarrollo': return d.tipo ? `${n(ev.jugador)} compró ${CARTAS[d.tipo].titulo}` : `${n(ev.jugador)} compró una carta de desarrollo`;
    case 'jugarDesarrollo': {
      const extra = d.carta === 'tesoro' && d.recursos ? `: ${d.recursos.map((r) => NOMBRE_RECURSO[r].toLowerCase()).join(' y ')}` : '';
      return `${n(ev.jugador)} jugó ${CARTAS[d.carta].titulo}${extra}`;
    }
    case 'embargo': return `Embargo de ${NOMBRE_RECURSO[d.recurso].toLowerCase()}: se llevó ${d.total} cartas`;
    case 'mapache': return `El mapache se metió ${TERRENO[e.terrenos[d.hex]]}`;
    case 'robo': return d.recurso ? `${n(ev.jugador)} le quitó 1 ${NOMBRE_RECURSO[d.recurso].toLowerCase()} a ${n(d.victima)}` : `${n(ev.jugador)} le quitó una carta a ${n(d.victima)}`;
    case 'descarte': return `${n(ev.jugador)} descartó ${d.cantidad} cartas`;
    case 'comercioBanco': return `${n(ev.jugador)} cambió ${d.tasa * d.veces} ${NOMBRE_RECURSO[d.da].toLowerCase()} por ${d.veces} ${NOMBRE_RECURSO[d.recibe].toLowerCase()} (${d.tasa}:1)`;
    case 'oferta': return `${n(ev.jugador)} ofrece ${listaCartas(d.da)} por ${listaCartas(d.pide)}`;
    case 'respuestaOferta': return `${n(ev.jugador)}: ${d.acepta ? FRASES.trato : d.noTengo ? FRASES.noTengo : FRASES.niLoco}`;
    case 'contraoferta': return `${n(ev.jugador)} ${d.para === yo ? 'te contraofrece' : `le contraofrece a ${n(d.para)}`} ${listaCartas(d.da)} por ${listaCartas(d.pide)}`;
    case 'trato': {
      const quien = ev.jugador === yo ? `Cerraste trato con ${n(d.con)}` : `${n(ev.jugador)} cerró trato ${d.con === yo ? 'contigo' : `con ${n(d.con)}`}`;
      return `${quien}${d.contra ? ' (contraoferta)' : ''}`;
    }
    case 'tratoDeclinado': return `${n(ev.jugador)} a ${n(d.con)}: ${FRASES.noTengo}`;
    case 'ofertaCancelada': return `${n(ev.jugador)} retiró su oferta`;
    case 'granCamino': return d.a ? `${n(d.a)} ganó el Gran camino (${d.largo})` : 'Nadie tiene el Gran camino';
    case 'jauria': return `${n(d.a)} ganó La jauría`;
    case 'bancoSinCartas': return `El banco no alcanza: nadie recibe ${NOMBRE_RECURSO[d.recurso].toLowerCase()}`;
    case 'victoria': return d.estancamiento ? `${d.rondas} rondas sin que nadie sumara: ¡${n(ev.jugador)} ganó con ${d.puntos} puntos!` : `¡${n(ev.jugador)} ganó con ${d.puntos} puntos!`;
    case 'avisoEstancamiento': return `${d.rondas} rondas sin que nadie sume puntos: si siguen así ${d.faltan} rondas más, gana quien vaya arriba`;
    default: return null;
  }
}

/** Lo que se cuenta para cada premio: uno, varios. */
export const UNIDAD_PREMIO = { jauria: ['perro guardián', 'perros guardianes'], granCamino: ['camino seguido', 'caminos seguidos'] };

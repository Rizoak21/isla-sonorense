// Chat de la sala (solo entre humanos, en línea) y frases rápidas con un toque.
// Un solo recuadro de chat que se mueve: en la espera va en un cajón lateral; en la partida, en la
// pestaña "Chat" del panel, junto a la bitácora. Lo escrito se pinta siempre como texto, nunca como HTML.
import { RECURSOS } from '../motor/datos.js';
import { NOMBRE_RECURSO, FRASES } from './textos.js';
import { COLORES_JUGADOR } from './piezas.js';
import { icono } from './ui.js';

export const LARGO_CHAT = 200;

/** Las frases se mandan como código (así no sirven para spam); aquí su texto. */
export const FRASES_RAPIDAS = {
  hola: '¡Hola!', tienes: '¿Alguien tiene…?', mejora: 'Mejora tu oferta', ultimo: 'Último trato',
  noTengo: FRASES.noTengo, gracias: FRASES.gracias, bien: '¡Bien jugado!', suerte: '¡Suerte!',
  trato: FRASES.trato, niLoco: FRASES.niLoco,
};
// las que salen en el menú (Trato hecho y Ni loco van en los botones de la oferta)
const MENU = ['hola', 'tienes', 'mejora', 'ultimo', 'noTengo', 'gracias', 'bien', 'suerte'];

/** Texto corto de un mensaje (para el globo del listado y el aviso). */
export function textoMensaje(m) {
  if (m.texto) return m.texto;
  if (m.frase === 'tienes' && m.recurso) return `¿Alguien tiene ${NOMBRE_RECURSO[m.recurso].toLowerCase()}?`;
  return FRASES_RAPIDAS[m.frase] || '';
}

const h = (tag, clase, texto) => { const el = document.createElement(tag); if (clase) el.className = clase; if (texto != null) el.textContent = texto; return el; };

export class Chat {
  /**
   * @param {{ mandar: (msg: object) => void, alNuevo?: (m: object, visible: boolean) => void, alCambio?: () => void }} op
   *  mandar: { t: 'chat', texto } o { t: 'frase', codigo, recurso }; alNuevo: llegó un mensaje de otro;
   *  alCambio: cambió el número de mensajes sin leer.
   */
  constructor({ mandar, alNuevo, alCambio }) {
    this.mandar = mandar;
    this.alNuevo = alNuevo || (() => {});
    this.alCambio = alCambio || (() => {});
    this.mensajes = [];
    this.sinLeer = 0;
    this.yo = null;          // mi pid en la sala
    this.visible = false;    // el recuadro se está viendo
    this.raiz = this.armar();
  }

  armar() {
    const raiz = h('div', 'chat');
    this.lista = h('ol', 'chat-lista');
    this.lista.setAttribute('aria-live', 'polite');
    this.vacio = h('p', 'chat-vacio', 'Aquí platican los que juegan. Los bots no leen el chat.');
    this.frases = h('div', 'chat-frases');
    this.frases.hidden = true;
    const form = h('form', 'chat-escribir');
    this.btnFrases = h('button', 'sec chat-btn-frases');
    this.btnFrases.type = 'button';
    this.btnFrases.title = 'Frases rápidas';
    this.btnFrases.setAttribute('aria-label', 'Frases rápidas');
    this.btnFrases.setAttribute('aria-expanded', 'false');
    this.btnFrases.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m13.2 8.2-2.6 4h3l-2 3.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    this.entrada = h('input', 'chat-entrada');
    Object.assign(this.entrada, { maxLength: LARGO_CHAT, placeholder: 'Escribe…', autocomplete: 'off', enterKeyHint: 'send' });
    this.entrada.setAttribute('aria-label', 'Mensaje para los demás');
    this.btnEnviar = h('button', 'oro chat-enviar');
    this.btnEnviar.type = 'submit';
    this.btnEnviar.setAttribute('aria-label', 'Enviar');
    this.btnEnviar.title = 'Enviar';
    this.btnEnviar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11.5 20.5 4l-6 16.5-3.2-6.8-7.8-2.2Z" fill="currentColor"/></svg>';
    form.append(this.btnFrases, this.entrada, this.btnEnviar);
    raiz.append(this.lista, this.vacio, this.frases, form);

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const texto = this.entrada.value.replace(/\s+/g, ' ').trim();
      if (!texto) return;
      this.mandar({ t: 'chat', texto });
      this.entrada.value = '';
      this.entrada.blur(); // en el celular se esconde el teclado y se ve la respuesta
    });
    // las teclas del juego (espacio, Enter, + −) no cuentan mientras escribes
    this.entrada.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') this.entrada.blur(); });
    this.entrada.addEventListener('focus', () => { document.body.classList.add('escribiendo'); this.verFrases(false); });
    this.entrada.addEventListener('blur', () => document.body.classList.remove('escribiendo'));
    this.btnFrases.addEventListener('click', () => this.verFrases(this.frases.hidden));
    this.frases.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.frase === 'tienes') return this.pintarFrases(true);
      if (b.dataset.volver != null) return this.pintarFrases(false);
      this.mandar(b.dataset.recurso ? { t: 'frase', codigo: 'tienes', recurso: b.dataset.recurso } : { t: 'frase', codigo: b.dataset.frase });
      this.verFrases(false);
    });
    this.pintarFrases(false);
    return raiz;
  }

  pintarFrases(recursos) {
    this.frases.classList.toggle('recursos', recursos);
    this.frases.innerHTML = recursos
      ? `<p>¿Alguien tiene…?</p><div class="chat-rec">${RECURSOS.map((r) => `<button type="button" class="sec" data-recurso="${r}" aria-label="${NOMBRE_RECURSO[r]}">${icono(r)}<span>${NOMBRE_RECURSO[r]}</span></button>`).join('')}</div><button type="button" class="enlace" data-volver>Volver</button>`
      : MENU.map((k) => `<button type="button" class="sec" data-frase="${k}">${FRASES_RAPIDAS[k]}</button>`).join('');
  }

  verFrases(si) {
    this.frases.hidden = !si;
    this.lista.hidden = si;
    this.raiz.classList.toggle('con-frases', si);
    this.btnFrases.setAttribute('aria-expanded', String(si));
    this.btnFrases.classList.toggle('activo', si);
    if (!si) this.pintarFrases(false);
    this.actualizarVacio();
  }

  actualizarVacio() { this.vacio.hidden = !!this.mensajes.length || !this.frases.hidden; }

  /** Lo que manda el servidor: { historial } al entrar o { m } con cada mensaje nuevo. */
  recibir(msg) {
    if (msg.historial) {
      this.mensajes = msg.historial.slice();
      this.lista.replaceChildren(...this.mensajes.map((m) => this.linea(m)));
      this.abajo();
      this.actualizarVacio();
      return;
    }
    const m = msg.m;
    if (!m || this.mensajes.some((x) => x.n === m.n)) return;
    this.mensajes.push(m);
    if (this.mensajes.length > 100) { this.mensajes.shift(); this.lista.firstElementChild?.remove(); }
    const pegado = this.lista.scrollHeight - this.lista.scrollTop - this.lista.clientHeight < 30;
    this.lista.append(this.linea(m));
    if (pegado || m.pid === this.yo) this.abajo();
    this.actualizarVacio();
    if (m.pid !== this.yo) {
      if (!this.visible) { this.sinLeer++; this.alCambio(); }
      this.alNuevo(m, this.visible);
    }
  }

  linea(m) {
    const li = h('li', `chat-msg${m.pid === this.yo ? ' mio' : ''}${m.frase ? ' frase' : ''}`);
    const quien = h('b', 'chat-quien', m.pid === this.yo ? 'Tú' : m.nombre);
    const tono = COLORES_JUGADOR[m.color];
    if (tono) li.style.setProperty('--tono', m.color === 'negro' ? '#9A9AA6' : tono[0]);
    const cuerpo = h('span', 'chat-texto');
    if (m.frase === 'tienes' && m.recurso) {
      cuerpo.append('¿Alguien tiene ');
      cuerpo.insertAdjacentHTML('beforeend', icono(m.recurso, 'chico'));
      cuerpo.append(` ${NOMBRE_RECURSO[m.recurso].toLowerCase()}?`);
    } else cuerpo.textContent = textoMensaje(m);
    li.append(quien, cuerpo);
    return li;
  }

  abajo() { requestAnimationFrame(() => { this.lista.scrollTop = this.lista.scrollHeight; }); }

  /** Se ve o deja de verse: al verse, todo queda leído. */
  mostrar(si) {
    this.visible = si;
    if (si) {
      this.abajo();
      if (this.sinLeer) { this.sinLeer = 0; this.alCambio(); }
    } else {
      this.verFrases(false);
      this.entrada.blur();
    }
  }

  /** Nueva sala: se olvida lo de la anterior. */
  reiniciar(yo = null) {
    this.yo = yo;
    this.mensajes = [];
    this.sinLeer = 0;
    this.lista.replaceChildren();
    this.verFrases(false);
    this.entrada.value = '';
    this.alCambio();
  }
}

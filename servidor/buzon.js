// Buzón de comentarios de los jugadores (sin red: lo usa servidor/worker.js y se prueba en pruebas/buzon.test.js).
// Dos tipos: 'durante' (algo que pasó en la partida: falla, idea u otra cosa) y 'final' (al terminar: estrellas,
// lo que gustó y lo que mejorarías). Todo se guarda como texto plano; la página comentarios.html lo pinta como texto.

export const LIMITES_BUZON = {
  texto: 1000,      // caracteres por campo de texto
  nombre: 40,
  contexto: 600,    // lo que la página agrega sola (versión, aparato, turno…)
  guardados: 3000,  // comentarios máximos en el buzón (se borran los más viejos)
  porIp: 20,        // comentarios por aparato cada 10 minutos
};

export const CATEGORIAS = ['falla', 'idea', 'otro'];

const recortar = (v, n) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, n) : '');

/** Revisa y limpia lo que manda la página. Devuelve { ok: comentario } o { error }. */
export function limpiarComentario(c, ahora = Date.now()) {
  if (!c || typeof c !== 'object') return { error: 'Comentario vacío' };
  const tipo = c.tipo === 'final' ? 'final' : c.tipo === 'durante' ? 'durante' : null;
  if (!tipo) return { error: 'Tipo no válido' };
  const L = LIMITES_BUZON;
  const r = {
    tipo,
    fecha: ahora,
    nombre: recortar(c.nombre, L.nombre),
    texto: recortar(c.texto, L.texto),
  };
  if (tipo === 'durante') {
    r.categoria = CATEGORIAS.includes(c.categoria) ? c.categoria : 'otro';
    if (!r.texto) return { error: 'Escribe tu comentario' };
  } else {
    const e = Number(c.estrellas);
    r.estrellas = Number.isInteger(e) && e >= 1 && e <= 5 ? e : 0;
    r.gusto = recortar(c.gusto, L.texto);
    r.mejora = recortar(c.mejora, L.texto);
    if (!r.estrellas && !r.gusto && !r.mejora && !r.texto) return { error: 'Comentario vacío' };
  }
  // contexto: solo valores cortos de texto o número
  const ctx = {};
  if (c.contexto && typeof c.contexto === 'object') {
    for (const [k, v] of Object.entries(c.contexto).slice(0, 20)) {
      if (!/^[a-zA-Z]{1,20}$/.test(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) ctx[k] = v;
      else if (typeof v === 'boolean') ctx[k] = v;
      else if (typeof v === 'string') ctx[k] = v.slice(0, 120);
    }
  }
  if (JSON.stringify(ctx).length <= L.contexto) r.contexto = ctx;
  return { ok: r };
}

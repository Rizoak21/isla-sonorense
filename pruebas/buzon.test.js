// Buzón de comentarios (servidor/buzon.js): qué se acepta y cómo se limpia.
import test from 'node:test';
import assert from 'node:assert/strict';
import { limpiarComentario, LIMITES_BUZON } from '../servidor/buzon.js';

test('durante la partida: necesita texto; la categoría desconocida queda en "otro"', () => {
  assert.ok(limpiarComentario({ tipo: 'durante', texto: '   ' }).error);
  const { ok } = limpiarComentario({ tipo: 'durante', categoria: 'hackeo', texto: ' El dado no rodó ', nombre: 'Ana' }, 5);
  assert.deepEqual({ ...ok, contexto: undefined }, { tipo: 'durante', fecha: 5, nombre: 'Ana', texto: 'El dado no rodó', categoria: 'otro', contexto: undefined });
});

test('al final: basta con las estrellas; estrellas fuera de 1–5 no cuentan', () => {
  assert.equal(limpiarComentario({ tipo: 'final', estrellas: 4 }).ok.estrellas, 4);
  assert.ok(limpiarComentario({ tipo: 'final', estrellas: 9 }).error);
  assert.equal(limpiarComentario({ tipo: 'final', estrellas: 0, mejora: 'Más rápido' }).ok.mejora, 'Más rápido');
});

test('recorta textos largos, rechaza tipos raros y filtra el contexto', () => {
  assert.ok(limpiarComentario({ tipo: 'spam', texto: 'x' }).error);
  assert.ok(limpiarComentario(null).error);
  const { ok } = limpiarComentario({
    tipo: 'durante', texto: 'a'.repeat(5000), nombre: 'b'.repeat(99),
    contexto: { turno: 12, sala: 'K7MQ2', 'mal clave': 1, objeto: { x: 1 }, enLinea: true },
  });
  assert.equal(ok.texto.length, LIMITES_BUZON.texto);
  assert.equal(ok.nombre.length, LIMITES_BUZON.nombre);
  assert.deepEqual(ok.contexto, { turno: 12, sala: 'K7MQ2', enLinea: true });
});

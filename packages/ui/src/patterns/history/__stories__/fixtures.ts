/**
 * Un repositorio de ejemplo para la hoja «Historial», con la forma de `repo.graph`, `repo.commit` y
 * `repo.diff` del host ya traducida al modelo: una rama del proyecto, dos ramas de sesión (una ya mezclada)
 * y una etiqueta. Inventado; nada sale de un equipo real.
 */
import type { HistoryCommit, HistoryCommitDetail, HistoryDiff, HistoryGraph } from '../model';

const who = { author: 'Ana Ruiz', email: 'ana@example.test' };
const bot = { author: 'Sesión de pagos', email: 'agente@example.test' };

const commit = (oid: string, parents: string[], at: string, subject: string, refs: string[] = [], by = who): HistoryCommit => ({ oid: oid.padEnd(40, '0'), parents: parents.map((parent) => parent.padEnd(40, '0')), ...by, at, subject, refs });

export const commits: HistoryCommit[] = [
  commit('f1a9c07', ['e4d2b10'], '2026-12-07T17:40:00Z', 'Carrito: el total se recalcula al cambiar la cantidad', ['phantom/terminal-s-carrito'], bot),
  commit('e4d2b10', ['c73e5a2'], '2026-12-07T17:12:00Z', 'Carrito: prueba del total con descuento', [], bot),
  commit('d90b3f4', ['c73e5a2', 'b61f8e9'], '2026-12-07T16:30:00Z', 'Integrar la pasarela de pagos', ['HEAD -> main', 'origin/main']),
  commit('b61f8e9', ['a52c7d1'], '2026-12-07T15:55:00Z', 'Pagos: reintento con espera cuando la pasarela no responde', ['phantom/terminal-s-pagos'], bot),
  commit('c73e5a2', ['9f40d6c'], '2026-12-07T15:20:00Z', 'Dependencias: subir el cliente HTTP'),
  commit('a52c7d1', ['9f40d6c'], '2026-12-07T14:05:00Z', 'Pagos: cliente de la pasarela', [], bot),
  commit('9f40d6c', ['8e31c5b'], '2026-12-06T19:00:00Z', 'Versión 1.4.0', ['tag: v1.4.0']),
  commit('8e31c5b', ['7d22b4a'], '2026-12-06T12:10:00Z', 'Catálogo: paginación en la lista de productos'),
  commit('7d22b4a', [], '2025-11-30T09:00:00Z', 'Primer commit'),
];

export const graph: HistoryGraph = { available: true, head: 'main', commits, more: false };
export const conMas: HistoryGraph = { ...graph, more: true };
export const sinRepositorio: HistoryGraph = { available: false, head: null, commits: [], more: false, reason: 'La carpeta del proyecto no es un repositorio Git.' };

export const sessions = { 's-carrito': 'Total del carrito', 's-pagos': 'Pasarela de pagos' };

const oid = (short: string) => short.padEnd(40, '0');

export const details: Record<string, HistoryCommitDetail> = {
  [oid('f1a9c07')]: {
    oid: oid('f1a9c07'),
    parents: [oid('e4d2b10')],
    ...bot,
    at: '2026-12-07T17:40:00Z',
    committer: bot.author,
    committedAt: '2026-12-07T17:40:00Z',
    message: 'Carrito: el total se recalcula al cambiar la cantidad\n\nAntes solo se recalculaba al añadir o quitar un producto; cambiar la cantidad dejaba el total viejo hasta recargar.',
    files: [
      { path: 'src/carrito/total.ts', status: 'modified', added: 4, removed: 2 },
      { path: 'src/carrito/total.test.ts', status: 'added', added: 6, removed: 0 },
    ],
  },
  [oid('d90b3f4')]: {
    oid: oid('d90b3f4'),
    parents: [oid('c73e5a2'), oid('b61f8e9')],
    ...who,
    at: '2026-12-07T16:30:00Z',
    committer: who.author,
    committedAt: '2026-12-07T16:30:00Z',
    message: 'Integrar la pasarela de pagos',
    files: [
      { path: 'src/pagos/cliente.ts', status: 'added', added: 42, removed: 0 },
      { path: 'src/pagos/reintento.ts', status: 'added', added: 18, removed: 0 },
      { path: 'src/pagos/antiguo.ts', status: 'deleted', added: 0, removed: 31 },
      { path: 'docs/pagos.md', from: 'docs/cobros.md', status: 'renamed', added: 0, removed: 0 },
      { path: 'public/logo-pasarela.png', status: 'added', added: null, removed: null },
    ],
  },
};

export const diffs: Record<string, HistoryDiff> = {
  'src/carrito/total.ts': {
    hunks: [
      {
        id: 'h1',
        scope: 'export function total(lineas: Linea[])',
        lines: [
          { kind: 'context', old: 12, new: 12, text: 'export function total(lineas: Linea[]) {' },
          { kind: 'del', old: 13, text: '  return lineas.reduce((suma, linea) => suma + linea.precio, 0);' },
          { kind: 'add', new: 13, text: '  return lineas.reduce((suma, linea) => suma + linea.precio * linea.cantidad, 0);' },
          { kind: 'context', old: 14, new: 14, text: '}' },
          { kind: 'context', old: 15, new: 15, text: '' },
          { kind: 'del', old: 16, text: 'export const vacio = (lineas: Linea[]) => lineas.length === 0;' },
          { kind: 'add', new: 16, text: '/** Un carrito con cantidades a cero también está vacío. */' },
          { kind: 'add', new: 17, text: 'export const vacio = (lineas: Linea[]) => lineas.every((linea) => linea.cantidad === 0);' },
          { kind: 'add', new: 18, text: '' },
        ],
      },
    ],
  },
  'src/carrito/total.test.ts': {
    hunks: [
      {
        id: 'h1',
        lines: [
          { kind: 'add', new: 1, text: "import { expect, test } from 'vitest';" },
          { kind: 'add', new: 2, text: "import { total } from './total';" },
          { kind: 'add', new: 3, text: '' },
          { kind: 'add', new: 4, text: "test('el total cuenta la cantidad', () => {" },
          { kind: 'add', new: 5, text: '  expect(total([{ precio: 5, cantidad: 3 }])).toBe(15);' },
          { kind: 'add', new: 6, text: '});' },
        ],
      },
    ],
  },
  'docs/pagos.md': { hunks: [] },
  'public/logo-pasarela.png': { hunks: [], binary: true },
  'src/pagos/antiguo.ts': {
    hunks: [{ id: 'h1', lines: [{ kind: 'del', old: 1, text: '// Cliente anterior de la pasarela.' }, { kind: 'del', old: 2, text: 'export const cobrar = () => fetch(URL_PASARELA);' }] }],
    truncated: true,
  },
};

/** Un detalle para cualquier commit del ejemplo: los que no tienen uno escrito tocan un solo archivo. */
export function detailOf(id: string): HistoryCommitDetail {
  const known = details[id];
  if (known) return known;
  const base = commits.find((item) => item.oid === id);
  if (!base) throw new Error('bad object: el commit no está en el repositorio');
  return { oid: id, parents: base.parents, author: base.author, email: base.email, at: base.at, committer: base.author, committedAt: base.at, message: base.subject, files: [{ path: 'src/carrito/total.ts', status: 'modified', added: 4, removed: 2 }] };
}

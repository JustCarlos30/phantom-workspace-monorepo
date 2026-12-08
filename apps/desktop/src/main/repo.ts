/**
 * Historial Git del proyecto abierto, de solo lectura: `repo.graph`, `repo.commit` y `repo.diff` del host.
 * Aquí no se ejecuta Git: el host lo hace en la carpeta del proyecto. El diff llega como texto y se
 * convierte a trozos sin aplicarlo ni ejecutarlo.
 */
import path from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { z } from 'zod';
import type { Hunk } from '@ds/patterns/review';
import type { HistoryCommitDetail, HistoryDiff, HistoryFile, HistoryGraph } from '../shared/history';
import type { ProjectDocument } from '../shared/workspace';
import type { HostLink } from './env';

const oidSchema = z.string().regex(/^[0-9a-f]{7,64}$/, 'Identificador de commit inválido');
const pathSchema = z.string().min(1).max(4096).refine(value => !value.includes('\0') && !path.isAbsolute(value) && !value.split(/[\\/]/).some(part => part === '..' || part === '.git'), 'Ruta inválida');
const limitSchema = z.number().int().min(1).max(2000);

const commitSchema = z.object({
  oid: oidSchema, parents: z.array(oidSchema), author: z.string(), email: z.string(), at: z.string(), subject: z.string(), refs: z.array(z.string()).catch([]),
}).passthrough();
const graphSchema = z.object({
  available: z.boolean(), reason: z.string().optional(), head: z.string().nullable().optional(), commits: z.array(commitSchema), more: z.boolean().optional(),
}).passthrough();
const fileSchema = z.object({
  status: z.string(), path: z.string().min(1), originalPath: z.string().optional(), added: z.number().nullable().optional(), removed: z.number().nullable().optional(),
}).passthrough();
const detailSchema = z.object({
  oid: oidSchema, parents: z.array(oidSchema), author: z.string(), email: z.string(), at: z.string(), committer: z.string(), committedAt: z.string(), message: z.string(), files: z.array(fileSchema),
}).passthrough();
const diffSchema = z.object({ text: z.string(), truncated: z.boolean().optional() }).passthrough();

const CONTROL = new RegExp('[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');
const one = (value: string, max: number) => { const out = value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim(); return out.length > max ? `${out.slice(0, max - 1)}…` : out; };
const many = (value: string, max: number) => { const out = value.replace(/\r\n?/g, '\n').replace(CONTROL, ' '); return out.length > max ? `${out.slice(0, max - 1)}…` : out; };

const STATUS: Record<string, HistoryFile['status']> = { A: 'added', C: 'added', D: 'deleted', R: 'renamed' };

/**
 * Trozos de un diff de Git de un solo archivo. Las cabeceras («diff --git», «index», «---», «+++»…) no son
 * líneas del archivo. Un diff recortado por el host puede acabar a media línea: se enseña lo que llegó.
 */
export function parseDiff(source: string): Pick<HistoryDiff, 'hunks' | 'binary'> {
  const hunks: Hunk[] = [];
  let binary = false, hunk: Hunk | undefined, before = 0, after = 0;
  for (const row of source.split('\n')) {
    const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(row);
    if (head) {
      before = Number(head[1]); after = Number(head[2]);
      hunk = { id: `h${hunks.length + 1}`, ...(head[3] ? { scope: head[3] } : {}), lines: [] };
      hunks.push(hunk);
    } else if (!hunk) {
      if (/^Binary files .* differ$/.test(row) || row === 'GIT binary patch') binary = true;
    } else if (row.startsWith('+')) hunk.lines.push({ kind: 'add', new: after++, text: row.slice(1) });
    else if (row.startsWith('-')) hunk.lines.push({ kind: 'del', old: before++, text: row.slice(1) });
    else if (row.startsWith(' ')) hunk.lines.push({ kind: 'context', old: before++, new: after++, text: row.slice(1) });
    else if (row.startsWith('diff --git ')) break; // otro archivo: no debería llegar, y no se mezcla
    /* «\ No newline at end of file» y la línea vacía final no son contenido. */
  }
  return { hunks, ...(binary ? { binary: true } : {}) };
}

/** Un archivo del proyecto por su ruta relativa, resuelto sin salir de la carpeta del proyecto (ni por enlaces). */
export async function resolveProjectFile(root: string, relative: unknown): Promise<string> {
  const base = await realpath(root), target = await realpath(path.join(base, pathSchema.parse(relative))).catch(() => { throw new Error('El archivo ya no existe en el proyecto'); });
  if (target !== base && !target.startsWith(base + path.sep)) throw new Error('El archivo está fuera del proyecto');
  if (!(await stat(target)).isFile()) throw new Error('No es un archivo');
  return target;
}

export class RepoBridge {
  constructor(private readonly rpc: HostLink, private readonly project: () => ProjectDocument | null) {}

  private workspace() {
    const project = this.project();
    if (!project) throw new Error('No hay proyecto abierto');
    return project;
  }

  async graph(limit: unknown = 400): Promise<HistoryGraph> {
    const project = this.workspace();
    const graph = graphSchema.parse(await this.rpc.request('repo.graph', { workspaceId: project.id, limit: limitSchema.parse(limit) }));
    return {
      available: graph.available, ...(graph.reason ? { reason: one(graph.reason, 240) } : {}), head: graph.head ?? null, more: graph.more ?? false,
      commits: graph.commits.map(commit => ({
        oid: commit.oid, parents: commit.parents, author: one(commit.author, 120), email: one(commit.email, 200), at: commit.at,
        subject: one(commit.subject, 400), refs: commit.refs.map(ref => one(ref, 200)).filter(Boolean),
      })),
    };
  }

  async commit(oid: unknown): Promise<HistoryCommitDetail> {
    const project = this.workspace();
    const detail = detailSchema.parse(await this.rpc.request('repo.commit', { workspaceId: project.id, oid: oidSchema.parse(oid) }));
    return {
      oid: detail.oid, parents: detail.parents, author: one(detail.author, 120), email: one(detail.email, 200), at: detail.at,
      committer: one(detail.committer, 120), committedAt: detail.committedAt, message: many(detail.message, 16 * 1024),
      files: detail.files.map(file => ({
        path: file.path, ...(file.originalPath ? { from: file.originalPath } : {}), status: STATUS[file.status[0] ?? ''] ?? 'modified',
        added: file.added ?? null, removed: file.removed ?? null,
      })),
    };
  }

  async diff(oid: unknown, file: unknown, from?: unknown): Promise<HistoryDiff> {
    const project = this.workspace();
    const payload = { workspaceId: project.id, oid: oidSchema.parse(oid), path: pathSchema.parse(file), ...(from == null ? {} : { originalPath: pathSchema.parse(from) }) };
    const diff = diffSchema.parse(await this.rpc.request('repo.diff', payload));
    return { ...parseDiff(diff.text), ...(diff.truncated ? { truncated: true } : {}) };
  }

  /** Ruta absoluta de un archivo del proyecto, para abrirlo con la aplicación del sistema. */
  file(relative: unknown): Promise<string> {
    return resolveProjectFile(this.workspace().path, relative);
  }
}

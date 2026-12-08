/**
 * El resumen de una compactación del coordinador que aún no llegó al hilo nuevo. Entre `chat.clear` y el primer
 * mensaje del hilo reiniciado el resumen no está en ningún sitio del host: si la app muere ahí, se perdería.
 * Se apunta antes de borrar, en un JSON del perfil de Electron, y se quita cuando el host ya lo tiene.
 * No es memoria de Phantom (eso es Knowledge, por MCP): es un pendiente de entrega, uno por proyecto.
 * Sin Electron: se prueba con Node.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';

export interface PendingSummaryStore {
  get(projectId: string): Promise<string | undefined>;
  set(projectId: string, summary: string): Promise<void>;
  clear(projectId: string): Promise<void>;
}

const stored = z.object({
  version: z.literal(1),
  pending: z.record(z.string().max(200), z.object({ summary: z.string().min(1).max(20_000), savedAt: z.string() }).strict()),
}).strict();
type Stored = z.infer<typeof stored>;

/** Un archivo, escrito de forma atómica y en serie. Ilegible o inválido cuenta como vacío: no hay nada que entregar. */
export class PendingSummaryFile implements PendingSummaryStore {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string, private readonly now: () => Date = () => new Date()) {}

  private async read(): Promise<Stored> {
    try { return stored.parse(JSON.parse(await readFile(this.file, 'utf8'))); }
    catch { return { version: 1, pending: {} }; }
  }
  private change(apply: (document: Stored) => void): Promise<void> {
    const work = this.queue.then(async () => {
      const document = await this.read();
      apply(document);
      await mkdir(dirname(this.file), { recursive: true });
      const temporary = `${this.file}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600 });
      await rename(temporary, this.file);
    });
    this.queue = work.catch(() => {});
    return work;
  }
  async get(projectId: string) { await this.queue; return (await this.read()).pending[projectId]?.summary; }
  set(projectId: string, summary: string) { return this.change(document => { document.pending[projectId] = { summary, savedAt: this.now().toISOString() }; }); }
  clear(projectId: string) { return this.change(document => { delete document.pending[projectId]; }); }
}

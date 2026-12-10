/**
 * Configurador de modelos en el main: lee y escribe el `phantom.models.json` del proyecto abierto, lee el catálogo
 * de OpenRouter que OpenCode guarda en caché (`~/.cache/opencode/models.json`, de models.dev) y resuelve los
 * modelos de la propia app (coordinador y títulos). No importa Electron ni el harness: el archivo se valida con
 * `shared/models-file.ts` y solo se escribe si no tiene errores, de forma atómica (temporal + rename).
 */
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { z } from 'zod';
import { CONTEXT_CAP, type ProjectDocument } from '../shared/workspace';
import { CLAUDE_PREFIX, CLAUDE_VARIANTS, OPENROUTER_PREFIX, modelClient, modelsFileSchema, validateModelsFile, type ModelsFile } from '../shared/models-file';
import type { CatalogModel, CoordinatorEngine, ModelsSaveResult, ModelsSnapshot } from '../shared/models';
import type { DesktopPreferences } from '../shared/settings';

export const MODELS_FILE = 'phantom.models.json';
/** Ligero y barato de OpenRouter, con 1M de contexto: el título de una sesión de OpenCode sin otro dato. */
export const DEFAULT_TITLE_MODEL = 'openrouter/google/gemini-3.1-flash-lite';
/** La isla corre con Haiku: pedidos cortos y órdenes de mesa, no trabajo de código. */
export const DEFAULT_COORDINATOR: CoordinatorEngine = { provider: 'claude', model: 'haiku' };
/** Los alias de Claude Code que siempre se ofrecen (el host publica los mismos con `chat.models`). */
export const CLAUDE_ALIASES = ['haiku', 'sonnet', 'opus', 'fable'] as const;

export const defaultCatalogFile = (env: NodeJS.ProcessEnv = process.env) => join(env['XDG_CACHE_HOME'] || join(homedir(), '.cache'), 'opencode', 'models.json');

const catalogSchema = z.object({
  openrouter: z.object({
    models: z.record(z.string(), z.object({
      id: z.string().optional(),
      name: z.string().optional(),
      status: z.string().optional(),
      reasoning: z.boolean().optional(),
      attachment: z.boolean().optional(),
      reasoning_options: z.array(z.object({ type: z.string(), values: z.array(z.string()).optional() }).passthrough()).nullable().optional(),
      modalities: z.object({ input: z.array(z.string()).optional() }).passthrough().optional(),
      limit: z.object({ context: z.number().optional(), output: z.number().optional() }).passthrough().optional(),
      cost: z.object({ input: z.number().optional(), output: z.number().optional(), cache_read: z.number().optional(), cache_write: z.number().optional() }).passthrough().optional(),
    }).passthrough()),
  }).passthrough(),
}).passthrough();

/** Los modelos de Claude Code que se ofrecen: alias fijos, sin precio ni ventana (no están en el catálogo). */
export const claudeCatalog = (): CatalogModel[] => CLAUDE_ALIASES.map(alias => ({
  id: `${CLAUDE_PREFIX}${alias}`, name: `Claude ${alias[0]!.toUpperCase()}${alias.slice(1)}`, provider: 'claude', reasoning: true, images: true, variants: [...CLAUDE_VARIANTS],
}));

/** Los modelos de OpenRouter del catálogo que el harness puede ejecutar (sin obsoletos ni Claude/Codex por OpenCode). */
export function openRouterCatalog(raw: unknown): CatalogModel[] {
  const parsed = catalogSchema.parse(raw);
  const models: CatalogModel[] = [];
  for (const [key, entry] of Object.entries(parsed.openrouter.models)) {
    const id = `${OPENROUTER_PREFIX}${entry.id ?? key}`;
    if (entry.status === 'deprecated' || modelClient(id) !== 'opencode') continue;
    const effort = entry.reasoning_options?.find(option => option.type === 'effort')?.values ?? [];
    const cost = entry.cost;
    models.push({
      id, name: entry.name ?? key, provider: 'openrouter',
      ...(entry.limit?.context ? { context: entry.limit.context } : {}),
      ...(entry.limit?.output ? { output: entry.limit.output } : {}),
      ...(cost?.input !== undefined && cost.output !== undefined ? { price: { input: cost.input, output: cost.output, ...(cost.cache_read !== undefined ? { cacheRead: cost.cache_read } : {}), ...(cost.cache_write !== undefined ? { cacheWrite: cost.cache_write } : {}) } } : {}),
      reasoning: entry.reasoning === true,
      images: entry.attachment === true || (entry.modalities?.input ?? []).includes('image'),
      variants: [...effort],
    });
  }
  return models.sort((a, b) => a.id.localeCompare(b.id));
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** ¿Hay un ejecutable con este nombre en el PATH? Sin lanzarlo. */
export async function onPath(bin: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  for (const dir of (env['PATH'] ?? '').split(delimiter).filter(Boolean)) {
    try { await access(join(dir, bin), constants.X_OK); return true; } catch { /* sigue buscando */ }
  }
  return false;
}

export interface ModelsConfigDeps {
  project(): ProjectDocument | null;
  /** Modelos de la app guardados en el perfil (nulo: el predeterminado). */
  stored(): DesktopPreferences['models'];
  catalogFile?: string;
  /** ¿Está el binario de Claude Code? Decide el coordinador predeterminado. */
  claudeAvailable?(): Promise<boolean>;
}

export class ModelsConfig {
  private catalogCache: { mtimeMs: number; models: CatalogModel[] } | undefined;
  private readonly catalogFile: string;
  constructor(private readonly deps: ModelsConfigDeps) {
    this.catalogFile = deps.catalogFile ?? defaultCatalogFile();
  }

  /** Catálogo: Claude Code y OpenRouter. Se relee solo si el archivo cambió. */
  async catalog(): Promise<ModelsSnapshot['catalog']> {
    try {
      const info = await stat(this.catalogFile);
      if (this.catalogCache?.mtimeMs !== info.mtimeMs) this.catalogCache = { mtimeMs: info.mtimeMs, models: openRouterCatalog(JSON.parse(await readFile(this.catalogFile, 'utf8'))) };
      return { models: [...claudeCatalog(), ...this.catalogCache.models], file: this.catalogFile, problem: null };
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return { models: claudeCatalog(), file: this.catalogFile, problem: missing ? 'No está el catálogo de OpenCode. Ejecuta `opencode models openrouter` una vez para descargarlo.' : `No se pudo leer el catálogo de OpenCode: ${message(error)}` };
    }
  }

  private async readFile(project: ProjectDocument | null) {
    if (!project) return { file: null, state: 'no-project' as const, document: null, revision: null, problem: null, issues: [] };
    const file = join(project.path, MODELS_FILE);
    let text: string;
    try { text = await readFile(file, 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { file, state: 'missing' as const, document: null, revision: null, problem: null, issues: [] };
      return { file, state: 'unreadable' as const, document: null, revision: null, problem: `No se pudo leer ${MODELS_FILE}: ${message(error)}`, issues: [] };
    }
    let raw: unknown;
    try { raw = JSON.parse(text); }
    catch (error) { return { file, state: 'unreadable' as const, document: null, revision: hash(text), problem: `${MODELS_FILE} no es JSON válido: ${message(error)}`, issues: [] }; }
    const issues = validateModelsFile(raw);
    const parsed = modelsFileSchema.safeParse(raw);
    if (!parsed.success) return { file, state: 'unreadable' as const, document: null, revision: hash(text), problem: `${MODELS_FILE} no tiene la forma esperada; corrígelo a mano: ${issues.slice(0, 3).map(issue => `${issue.path || 'archivo'}: ${issue.message}`).join(' · ')}`, issues };
    return { file, state: 'ready' as const, document: parsed.data, revision: hash(text), problem: null, issues };
  }

  /** Modelos de la app en vigor. Sin nada guardado: Claude Haiku si está Claude Code; si no, OpenCode. */
  async appModels(document?: ModelsFile | null): Promise<ModelsSnapshot['app']> {
    const stored = this.deps.stored();
    const planner = document?.planner ? document.models[document.planner.model]?.id : undefined;
    const light = planner?.startsWith(OPENROUTER_PREFIX) ? planner : DEFAULT_TITLE_MODEL;
    const titleModel = stored.titleModel ?? light;
    const claude = stored.coordinator ? true : await (this.deps.claudeAvailable?.() ?? Promise.resolve(true));
    const coordinator = stored.coordinator ?? (claude ? DEFAULT_COORDINATOR : { provider: 'opencode' as const, model: titleModel });
    return { coordinator, titleModel, defaults: { coordinator: stored.coordinator === null, titleModel: stored.titleModel === null } };
  }

  /** Lo que necesita el generador de títulos: el modelo ligero de OpenRouter en vigor. */
  async titleModel(): Promise<string> {
    const project = this.deps.project();
    const { document } = await this.readFile(project).catch(() => ({ document: null }));
    return (await this.appModels(document)).titleModel;
  }

  async coordinator(): Promise<CoordinatorEngine> {
    const project = this.deps.project();
    const { document } = await this.readFile(project).catch(() => ({ document: null }));
    return (await this.appModels(document)).coordinator;
  }

  async read(): Promise<ModelsSnapshot> {
    const project = this.deps.project();
    const [current, catalog] = await Promise.all([this.readFile(project), this.catalog()]);
    return {
      project: project ? { name: project.name, path: project.path } : null,
      ...current,
      catalog,
      contextCap: CONTEXT_CAP,
      app: await this.appModels(current.document),
    };
  }

  /**
   * Escribe el archivo del proyecto abierto si es válido y nadie lo cambió desde que se leyó. Un documento con
   * errores no toca el disco: vuelve con sus errores.
   */
  async save(input: unknown): Promise<ModelsSaveResult> {
    const shape = z.object({ document: z.unknown(), revision: z.string().nullable() }).strict().safeParse(input);
    if (!shape.success) return { saved: false, issues: [], message: 'Petición inválida' };
    const project = this.deps.project();
    if (!project) return { saved: false, issues: [], message: 'Abre un proyecto para guardar sus modelos' };
    const issues = validateModelsFile(shape.data.document);
    const errors = issues.filter(issue => issue.level === 'error');
    if (errors.length) return { saved: false, issues: errors, message: `${MODELS_FILE} tiene ${errors.length === 1 ? 'un error' : `${errors.length} errores`}; no se guardó` };
    const document = modelsFileSchema.parse(shape.data.document);
    const current = await this.readFile(project);
    if (current.revision !== shape.data.revision) return { saved: false, issues: [], message: `${MODELS_FILE} cambió fuera de la app desde que abriste Ajustes. Vuelve a abrirlos para ver la versión nueva.` };
    const file = join(project.path, MODELS_FILE);
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`, { flag: 'wx' });
      await rename(temporary, file);
    } catch (error) {
      await unlink(temporary).catch(() => {});
      return { saved: false, issues: [], message: `No se pudo escribir ${MODELS_FILE}: ${message(error)}` };
    }
    return { saved: true, snapshot: await this.read() };
  }
}

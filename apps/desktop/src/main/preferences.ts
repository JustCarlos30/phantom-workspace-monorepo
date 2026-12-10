/**
 * Preferencias del perfil de Electron: un JSON en `userData`, del que el main es dueño. Aquí vive lo que solo
 * afecta a esta app (escala de la interfaz, atajos, avisos, voz). Se lee una vez al arrancar, se valida entero
 * y cada cambio se escribe de forma atómica. Sin Electron: se prueba con Node.
 */
import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { DEFAULT_INTERFACE_SCALE, INTERFACE_SCALES, type DesktopPreferences, type NoticePreferences, type PreferencesPatch } from '../shared/settings';

const commandId = z.string().regex(/^[a-z]+(\.[a-z0-9]+)+$/).max(60);
/** «Ctrl K», «G, N», «Shift ArrowUp»: uno o dos pasos, sin controles. */
const shortcut = z.string().min(1).max(40).regex(/^[^\p{Cc},]+(, [^\p{Cc},]+)?$/u);
const until = z.enum(['hour', 'tomorrow', 'manual']);
const muted = z.array(z.object({ id: z.string().regex(/^[\w:-]{1,200}$/), title: z.string().max(200) }).strict()).max(500);
const language = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/);
const word = z.string().min(1).max(60).regex(/^[^\p{Cc}]+$/u);
const vocabulary = z.array(word).max(100);
/** Un id de modelo: alias de Claude (`haiku`) o `proveedor/modelo` de OpenCode. */
const modelId = z.string().min(1).max(200).regex(/^[A-Za-z0-9][\w./:@-]*$/);
const coordinator = z.object({ provider: z.enum(['claude', 'opencode']), model: modelId }).strict();
const models = z.object({ coordinator: coordinator.nullable(), titleModel: modelId.regex(/^openrouter\//, 'Debe ser un modelo de OpenRouter').nullable() }).strict();
const scale = z.number().refine(value => (INTERFACE_SCALES as readonly number[]).includes(value), 'Escala no válida');

const stored = z.object({
  version: z.literal(1),
  interfaceScale: scale,
  shortcuts: z.record(commandId, shortcut),
  notices: z.object({
    sound: z.boolean(),
    systemNotice: z.boolean(),
    doNotDisturb: z.object({ until, expiresAt: z.string().datetime().nullable() }).strict().nullable(),
    muted,
  }).strict(),
  voice: z.object({ language: language.nullable(), vocabulary }).strict(),
  lastExport: z.string().datetime().nullable(),
  // Ausente en perfiles anteriores al configurador de modelos: vale el predeterminado.
  models: models.default({ coordinator: null, titleModel: null }),
}).strict();

/** Lo que el renderer puede pedir cambiar. Estricto: una clave desconocida se rechaza, no se guarda. */
export const preferencesPatchSchema = z.object({
  interfaceScale: scale.optional(),
  shortcuts: z.record(commandId, shortcut).refine(value => Object.keys(value).length <= 100, 'Demasiados atajos').optional(),
  notices: z.object({ sound: z.boolean().optional(), systemNotice: z.boolean().optional(), doNotDisturb: z.object({ until }).strict().nullable().optional(), muted: muted.optional() }).strict().optional(),
  voice: z.object({ language: language.nullable().optional(), vocabulary: vocabulary.optional() }).strict().optional(),
  models: z.object({ coordinator: coordinator.nullable().optional(), titleModel: models.shape.titleModel.optional() }).strict().optional(),
}).strict();

export const defaultPreferences = (): DesktopPreferences => ({
  version: 1,
  interfaceScale: DEFAULT_INTERFACE_SCALE,
  shortcuts: {},
  notices: { sound: true, systemNotice: true, doNotDisturb: null, muted: [] },
  voice: { language: null, vocabulary: [] },
  lastExport: null,
  models: { coordinator: null, titleModel: null },
});

/** Cuándo caduca un «no molestar»: en una hora, mañana a las 9:00 o nunca (hasta quitarlo). */
export function doNotDisturbExpiry(kind: 'hour' | 'tomorrow' | 'manual', now: Date): string | null {
  if (kind === 'manual') return null;
  if (kind === 'hour') return new Date(now.getTime() + 60 * 60_000).toISOString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow.toISOString();
}

type Listener = (preferences: DesktopPreferences) => void;

export class Preferences {
  private current: DesktopPreferences;
  private readonly listeners = new Set<Listener>();
  private writing: Promise<unknown> = Promise.resolve();
  /** Qué pasó si el archivo guardado no se pudo usar; nulo si todo bien. */
  readonly problem: string | null = null;

  constructor(readonly file: string, private readonly clock: () => Date = () => new Date()) {
    let raw: string | undefined;
    try { raw = readFileSync(file, 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.problem = `No se pudieron leer las preferencias (${(error as Error).message}). Se usan las predeterminadas.`;
    }
    this.current = defaultPreferences();
    if (raw === undefined) return;
    try { this.current = stored.parse(JSON.parse(raw)); }
    catch {
      /* Un archivo dañado no se pisa en silencio: se aparta para poder recuperarlo a mano. */
      const aside = `${file}.invalido`;
      try { renameSync(file, aside); this.problem = `Las preferencias guardadas no eran válidas. Se usan las predeterminadas; el archivo anterior quedó en ${aside}.`; }
      catch { this.problem = 'Las preferencias guardadas no eran válidas. Se usan las predeterminadas.'; }
    }
  }

  get(): DesktopPreferences { return this.current; }

  /** La preferencia de avisos ya resuelta, para quien los emite. */
  notices(): NoticePreferences {
    const { sound, systemNotice, doNotDisturb, muted } = this.current.notices;
    const active = doNotDisturb !== null && (doNotDisturb.expiresAt === null || Date.parse(doNotDisturb.expiresAt) > this.clock().getTime());
    return { sound, systemNotice, doNotDisturb: active, muted: muted.map(item => item.id) };
  }

  /** Idioma y vocabulario para el motor de voz. `language` nulo: lo decide el motor (variable de entorno o español). */
  voice(): { language: string | null; vocabulary: string[] } {
    return { language: this.current.voice.language?.slice(0, 2) ?? null, vocabulary: this.current.voice.vocabulary };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Aplica un cambio validado y lo deja escrito antes de resolver. Las escrituras van de una en una. */
  update(input: unknown): Promise<DesktopPreferences> {
    const patch: PreferencesPatch = preferencesPatchSchema.parse(input);
    const work = this.writing.then(() => this.commit(current => {
      const dnd = patch.notices?.doNotDisturb;
      return {
        ...current,
        ...(patch.interfaceScale !== undefined ? { interfaceScale: patch.interfaceScale } : {}),
        ...(patch.shortcuts !== undefined ? { shortcuts: patch.shortcuts } : {}),
        notices: {
          sound: patch.notices?.sound ?? current.notices.sound,
          systemNotice: patch.notices?.systemNotice ?? current.notices.systemNotice,
          doNotDisturb: dnd === undefined ? current.notices.doNotDisturb : dnd === null ? null : { until: dnd.until, expiresAt: doNotDisturbExpiry(dnd.until, this.clock()) },
          muted: patch.notices?.muted ?? current.notices.muted,
        },
        voice: {
          language: patch.voice?.language === undefined ? current.voice.language : patch.voice.language,
          vocabulary: patch.voice?.vocabulary ?? current.voice.vocabulary,
        },
        models: {
          coordinator: patch.models?.coordinator === undefined ? current.models.coordinator : patch.models.coordinator,
          titleModel: patch.models?.titleModel === undefined ? current.models.titleModel : patch.models.titleModel,
        },
      };
    }));
    this.writing = work.catch(() => {});
    return work;
  }

  /** Deja de vigilar una sesión (o vuelve a vigilarla). Lo usa el menú de la sesión. */
  watchSession(id: string, title: string, watch: boolean): Promise<DesktopPreferences> {
    const rest = this.current.notices.muted.filter(item => item.id !== id);
    return this.update({ notices: { muted: watch ? rest : [...rest, { id, title }] } });
  }

  /** Anota la última exportación guardada. */
  exported(at: Date): Promise<DesktopPreferences> {
    const work = this.writing.then(() => this.commit(current => ({ ...current, lastExport: at.toISOString() })));
    this.writing = work.catch(() => {});
    return work;
  }

  private async commit(change: (current: DesktopPreferences) => DesktopPreferences): Promise<DesktopPreferences> {
    const next = stored.parse(change(this.current));
    mkdirSync(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, this.file);
    this.current = next;
    for (const listener of this.listeners) listener(next);
    return next;
  }
}

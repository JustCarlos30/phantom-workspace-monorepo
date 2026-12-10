/**
 * Adaptador de una conversación del host (`chat.get`) a la `Session` del sistema de diseño. Puro: no llama
 * al host ni guarda estado. Lo que el host no publica no se inventa.
 */
import type { AgentPart, Session, SessionMessage, SessionPart, SessionProvider, SessionQuestion, SessionTreeData, StepStatus, SubagentLaunch } from '@ds/patterns/session';
// El módulo puro del modelo, no el índice del patrón: el adaptador no arrastra componentes.
import { SESSION_PROVIDER_LABEL } from '@ds/patterns/session/model';
import type { SessionDocument, WorkspaceSnapshot } from '../../shared/workspace';
import type { SessionExtras } from '../../shared/session';
import { placeDelegations, type TaskLookup } from './delegations';

const string = (value: unknown) => typeof value === 'string' ? value : '';
const requiredString = (value: unknown): string => { if (typeof value !== 'string') throw new Error('El host envió una parte de mensaje no soportada'); return value; };
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const status = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw new Error('El host envió un estado de mensaje no soportado');
  return value as T;
};
const STEP_STATUS = ['done', 'error', 'stopped', 'running'] as const;

/** Una llamada a Agent/Task llega como herramienta con `agent`: el subagente, sus pasos (los últimos 40) y lo último que dijo. */
function agentPart(id: string, detail: string, state: StepStatus, agent: Record<string, unknown>): AgentPart {
  const steps = (Array.isArray(agent['steps']) ? agent['steps'] : []).map((raw) => {
    const step = object(raw);
    return { id: requiredString(step['id']), name: requiredString(step['name']), detail: string(step['detail']), status: status(step['status'], STEP_STATUS) };
  });
  const total = typeof agent['total'] === 'number' ? Math.max(agent['total'], steps.length) : steps.length;
  return {
    type: 'agent', id, kind: string(agent['type']) || 'Subagente', prompt: string(agent['prompt']) || detail, status: state, steps, total,
    ...(string(agent['text']) ? { text: string(agent['text']) } : {}),
    ...(string(agent['model']) ? { model: string(agent['model']) } : {}),
  };
}

export function part(value: Record<string, unknown>): SessionPart {
  const type = value['type'];
  if (type === 'text' || type === 'thinking' || type === 'notice') return { type, text: requiredString(value['text']) };
  if (type === 'tool') {
    const id = requiredString(value['id']), detail = requiredString(value['detail']);
    const state = status(value['status'], STEP_STATUS);
    if (value['agent'] && typeof value['agent'] === 'object') return agentPart(id, detail, state, object(value['agent']));
    const diff = object(value['diff']), added = diff['added'], removed = diff['removed'];
    return {
      type, id, name: requiredString(value['name']), detail, status: state,
      ...(typeof value['output'] === 'string' ? { output: value['output'] } : {}),
      ...(typeof added === 'number' && typeof removed === 'number' ? { diff: { added, removed } } : {}),
    };
  }
  if (type === 'permission') {
    if (value['danger'] !== undefined && typeof value['danger'] !== 'boolean') throw new Error('El host envió una clasificación de permiso no soportada');
    return {
      type, id: requiredString(value['id']), tool: requiredString(value['tool']), detail: requiredString(value['detail']), reason: string(value['reason']), danger: value['danger'] === true,
      status: status(value['status'], ['allowed', 'always', 'denied', 'cancelled', 'pending'] as const),
    };
  }
  if (type === 'question') return {
    type, id: string(value['id']), status: status(value['status'], ['answered', 'skipped', 'cancelled', 'pending'] as const),
    questions: (Array.isArray(value['questions']) ? value['questions'] : []).map((raw): SessionQuestion => {
      const question = object(raw);
      return { question: requiredString(question['question']), header: string(question['header']), multiSelect: question['multiSelect'] === true, options: (Array.isArray(question['options']) ? question['options'] : []).map(raw => ({ label: requiredString(object(raw)['label']), description: string(object(raw)['description']) })) };
    }),
  };
  return { type: 'notice', text: `Parte del host aún no representada: ${string(type)}` };
}

/** Hora local de un instante ISO («19:04»). Sin fecha válida, nada. */
const clock = (iso: string | undefined): string | undefined => {
  const at = iso ? new Date(iso) : undefined;
  return at && !Number.isNaN(at.getTime()) ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : undefined;
};

/** Duración de un turno: «42 s», «3 min 12 s». */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const rest = seconds % 60;
  return rest ? `${Math.floor(seconds / 60)} min ${rest} s` : `${Math.floor(seconds / 60)} min`;
}

/** Coste en dólares tal como lo informa el proveedor. Menos de un centavo no se redondea a cero. */
export function formatCost(usd: number): string {
  return usd > 0 && usd < 0.01 ? '< 0.01 USD' : `${usd.toFixed(2)} USD`;
}

/**
 * La última compactación, si falló y el hilo no ha seguido después. El host la deja en `compactions` con
 * `status: 'error'`: la orden ya respondió (o caducó) cuando llega, así que solo se ve aquí. Un mensaje posterior
 * al fallo la da por vista; sin fechas para comparar, se enseña.
 */
export function compactionFailure(chat: SessionDocument['chat']): { reason: string; at?: string } | undefined {
  const last = chat.compactions?.at(-1);
  if (!last || last.status !== 'error') return undefined;
  const failedAt = last.finishedAt ? Date.parse(last.finishedAt) : NaN, latest = chat.messages.at(-1)?.createdAt;
  const spokenAt = latest ? Date.parse(latest) : NaN;
  if (!Number.isNaN(failedAt) && !Number.isNaN(spokenAt) && spokenAt > failedAt) return undefined;
  const at = clock(last.finishedAt);
  return { reason: (last.error ?? '').trim().replace(/\.$/, '') || 'el host no dio el motivo', ...(at ? { at } : {}) };
}

const providerWord = (id: string) => SESSION_PROVIDER_LABEL[id as SessionProvider] ?? id;

type HostMessage = SessionDocument['chat']['messages'][number];
/**
 * Un mensaje del host ya convertido. Los documentos no se modifican: el mismo objeto da siempre el mismo
 * resultado, y devolver el mismo mensaje deja al hilo saltarse los que no cambiaron (una sesión larga que
 * transmite solo cambia el último).
 */
const converted = new WeakMap<HostMessage, SessionMessage>();
const convertedParts = new WeakMap<Record<string, unknown>, SessionPart>();
function toPart(value: Record<string, unknown>): SessionPart {
  let known = convertedParts.get(value);
  if (!known) { known = part(value); convertedParts.set(value, known); }
  return known;
}
function toMessage(message: HostMessage): SessionMessage {
  const known = converted.get(message);
  if (known) return known;
  const usage = message.usage, at = clock(message.createdAt);
  const duration = typeof usage?.durationMs === 'number' ? formatDuration(usage.durationMs) : undefined;
  const cost = typeof usage?.costUsd === 'number' ? formatCost(usage.costUsd) : undefined;
  const value: SessionMessage = {
    id: message.id, role: message.role, status: message.status ?? 'done', parts: message.parts.map(toPart),
    ...(message.error ? { error: message.error } : {}), ...(at ? { at } : {}),
    ...(duration || cost ? { usage: { ...(duration ? { duration } : {}), ...(cost ? { cost } : {}) } } : {}),
  };
  converted.set(message, value);
  return value;
}

/** Archivada en el host (`node.data.hidden`): sigue viva, pero no se pinta en el lienzo. */
export const isArchived = (document: SessionDocument) => document.side?.hidden === true;

export function toSession(document: SessionDocument, project?: WorkspaceSnapshot['project'], taskOf: TaskLookup = () => undefined): Session {
  const chat = document.chat, side = document.side, meta = chat.meta, relay = side?.relay, failure = compactionFailure(chat);
  return {
    id: document.id, title: document.title, provider: chat.provider, view: 'chat', running: chat.running,
    permissionMode: chat.mode,
    ...(project ? { project: { name: project.name, branch: project.branch } } : {}),
    model: { ...(chat.model ? { requested: chat.model } : {}), ...(chat.meta?.model ? { observed: chat.meta.model } : {}), ...(chat.reasoning?.[chat.provider] ? { effort: chat.reasoning[chat.provider] } : {}) },
    messages: placeDelegations(chat.messages.map(toMessage), document, taskOf),
    queue: chat.queue,
    // Con el turno parado y mensajes en espera, la cola no avanza sola: espera a que la reanudes.
    ...(!chat.running && chat.queue.length > 0 ? { queuePaused: true } : {}),
    ...(chat.operation === 'compact' ? { compacting: true } : {}),
    ...(chat.operation !== 'compact' && failure ? { compactionFailed: failure } : {}),
    // El medidor solo existe con tokens medidos por el motor; la ventana, si el proveedor la informó.
    ...(typeof meta?.contextTokens === 'number' && meta.contextTokens > 0 ? { context: { tokens: meta.contextTokens, ...(typeof meta.contextWindow === 'number' ? { window: meta.contextWindow } : {}) } } : {}),
    // La curva y el tope que lleva `main/context-guard.ts`: el estado de la compactación automática, en palabras de la UI.
    ...(document.context ? { contextCurve: {
      samples: document.context.samples, compactions: document.context.compactions, cap: document.context.cap,
      ...(document.context.auto ? { auto: document.context.auto.state === 'compacting' ? 'compacting' as const : { failed: document.context.auto.reason } } : {}),
    } } : {}),
    ...(typeof meta?.costUsd === 'number' && meta.costUsd > 0 ? { cost: formatCost(meta.costUsd) } : {}),
    ...(side?.plan?.phases.length ? { plan: side.plan.phases.map(phase => ({ id: phase.key, title: phase.title, status: phase.status })) } : {}),
    // Relevo por cuota ya hecho: la sesión siguió con otro agente. Uno pendiente o fallido no se pinta como hecho.
    ...(relay?.status === 'done' ? { quota: { state: 'rerouted' as const, to: providerWord(relay.to) } } : {}),
  };
}

const TRACE_STATUS: Record<string, StepStatus> = { running: 'running', working: 'running', completed: 'done', done: 'done', failed: 'error', error: 'error' };

/**
 * El árbol de la sesión con lo que el host publica: el plan del nodo y los subagentes de `agent.traces.list`
 * (los agentes con padre). Tareas, procesos y servicios no llegan por este camino. Sin nada que enseñar, no hay árbol.
 */
export function toSessionTree(document: SessionDocument): SessionTreeData | undefined {
  const plan = document.side?.plan;
  const launches = (document.side?.agents ?? []).filter(agent => agent.parentId).map((agent): SubagentLaunch => ({
    kind: 'subagent', id: agent.id, title: agent.name || 'Subagente', agent: agent.name || 'Subagente',
    // Un estado que no se conoce (interrumpido, desconocido) no se pinta como hecho ni como en curso.
    status: TRACE_STATUS[agent.status] ?? 'stopped',
    ...(agent.activity ? { activity: agent.activity } : {}), ...(agent.model ? { model: agent.model } : {}),
  }));
  if (!plan?.phases.length && launches.length === 0) return undefined;
  return {
    ...(plan ? { planTitle: plan.title, chain: plan.chain, phases: plan.phases.map(phase => ({ id: phase.key, title: phase.title, status: phase.status, ...(phase.taskId ? { taskId: phase.taskId } : {}), ...(phase.note ? { note: phase.note } : {}) })) } : {}),
    launches,
  };
}

/**
 * Esfuerzos que se ofrecen a una sesión. OpenCode no tiene una lista fija: son las variantes del modelo elegido
 * (`chat.models`); sin modelo elegido o sin variantes no hay control. Para los demás, `undefined`: los del proveedor.
 */
export function effortsFor(session: Pick<Session, 'provider' | 'model'>, extras: SessionExtras | undefined): readonly string[] | undefined {
  if (session.provider !== 'opencode') return undefined;
  const catalog = extras?.catalogs.opencode, model = session.model?.requested;
  return catalog && 'variants' in catalog && model ? catalog.variants[model] ?? [] : [];
}

/** Por qué una sesión no ofrece elegir modelo: el motivo literal del host, si `chat.models` falló. */
export function modelsNote(provider: SessionProvider, extras: SessionExtras | undefined): string | undefined {
  const catalog = provider === 'terminal' ? undefined : extras?.catalogs[provider];
  return catalog && 'error' in catalog ? catalog.error : undefined;
}

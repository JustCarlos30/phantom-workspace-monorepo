/**
 * La conversación con el coordinador vista desde la mesa: envía el pedido con el estado de la mesa, sigue la
 * respuesta real del host y la entrega como pasos de Phantom (herramientas que usó y órdenes de mesa).
 * No fabrica texto del agente: si no está conectado o la respuesta se pierde, lo dice.
 */
import { withoutMemoryNoop } from '@ds/patterns/session/model';
import type { AttentionSnapshot, CoordinatorSnapshot } from '../../shared/coordinator';
import { parseReply } from '../../shared/mesa-orders';
import type { ChatDocument } from '../../shared/workspace';
import type { PhantomPlanStep, PhantomReplySink } from '../data/source';
import { deskBlock, planOrder, type MesaOrderPort } from './desk';
import { createOutcomeLedger } from './outcomes';

type Bridge = NonNullable<Window['phantom']>;
export interface DeskBridge {
  coordinator: Bridge['coordinator'];
  attention: Bridge['attention'];
  workspace: Pick<Bridge['workspace'], 'openProject'>;
}

/** Lo que la mesa observa del coordinador: avisos de todos los proyectos y el estado de la conversación. */
export interface DeskFeed {
  attention: AttentionSnapshot | null;
  coordinator: CoordinatorSnapshot | null;
}

/** La parte de la fuente que conecta la mesa con el coordinador. Solo existe con el host. */
export interface CoordinatorDesk {
  /** La mesa entrega su puerto de órdenes. Devuelve la baja. */
  attach(port: MesaOrderPort): () => void;
  /** Observa avisos y conversación. Devuelve la baja. */
  watch(listener: (feed: DeskFeed) => void): () => void;
  openProject(id: string): Promise<void>;
  answerPermission(requestId: string, decision: 'allow' | 'always' | 'deny'): Promise<void>;
  /** Conversación nueva: el host olvida el hilo; la memoria de Phantom se conserva. */
  reset(): Promise<void>;
  /** Detiene el turno en curso de Phantom. La respuesta se cierra como detenida. */
  stop(): Promise<void>;
  ask(text: string, reply: PhantomReplySink): void;
}

type Message = ChatDocument['messages'][number];
const textOf = (message: Message) => message.parts.flatMap((part) => part['type'] === 'text' && typeof part['text'] === 'string' ? [part['text']] : []).join('\n');
const short = (text: string, max = 70) => { const flat = text.replace(/\s+/g, ' ').trim(); return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat; };
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

/** La primera decisión que el propio coordinador espera de Carlos (un permiso o una pregunta). */
export function coordinatorPending(snapshot: CoordinatorSnapshot | null): { type: 'permission' | 'question'; id: string; ask: string; danger: boolean; question?: string } | undefined {
  const chat = snapshot?.chat;
  if (!chat?.running) return undefined;
  for (const part of chat.messages.findLast((message) => message.role === 'assistant')?.parts ?? []) {
    if (part['status'] !== 'pending' || typeof part['id'] !== 'string') continue;
    if (part['type'] === 'permission') return { type: 'permission', id: part['id'], ask: short(`${String(part['tool'] ?? '')}: ${String(part['detail'] ?? part['reason'] ?? '')}`, 140), danger: part['danger'] === true };
    if (part['type'] === 'question') {
      const [first] = Array.isArray(part['questions']) ? part['questions'] as Record<string, unknown>[] : [];
      const question = typeof first?.['question'] === 'string' ? first['question'] : '';
      return { type: 'question', id: part['id'], ask: short(question || 'Te hace una pregunta', 140), danger: false, question };
    }
  }
  return undefined;
}

interface Watcher {
  turn: string;
  reply: PhantomReplySink;
  sent: boolean;
  steps: number;
  tools: Map<string, { index: number; settled: boolean }>;
  compactions: number;
  projectId: string | null;
  /** Se pidió detener: si el host deja de correr sin respuesta, el pedido se cierra en vez de esperar. */
  stopped?: boolean;
}

export function createCoordinatorDesk(bridge: DeskBridge): CoordinatorDesk {
  const feed: DeskFeed = { attention: null, coordinator: null };
  const listeners = new Set<(feed: DeskFeed) => void>();
  const watchers = new Set<Watcher>();
  let port: MesaOrderPort | undefined;
  let connected = false, sequence = 0;
  const outcomes = createOutcomeLedger();
  const leave: (() => void)[] = [];

  const finish = (watcher: Watcher, text: string) => {
    if (!watchers.delete(watcher)) return;
    watcher.reply.close(text);
  };

  /** Avanza un pedido con la última foto: pasos de herramientas mientras llega y, al terminar, texto y órdenes. */
  const advance = (watcher: Watcher) => {
    const now = feed.coordinator, chat = now?.chat;
    // Hasta que el main confirma el envío, solo vale encontrar la respuesta: su ausencia aún no significa nada.
    if (!now || now.phase === 'off' || !chat) { if (watcher.sent) finish(watcher, `Phantom se desconectó antes de responder: ${now?.message ?? 'sin conexión'}.`); return; }
    const mark = `turno="${watcher.turn}"`;
    const at = chat.messages.findIndex((message) => message.role === 'user' && textOf(message).includes(mark));
    if (at < 0) {
      if (!watcher.sent) return;
      const waiting = chat.queue.some((item) => item.text.includes(mark)) || now.phase === 'compacting' || chat.running;
      if (!waiting) finish(watcher, 'La conversación se reinició antes de que Phantom respondiera. Vuelve a pedirlo.');
      return;
    }
    const answer = chat.messages.slice(at + 1).find((message) => message.role === 'assistant');
    if (!answer) {
      if (watcher.sent && watcher.stopped && !chat.running) finish(watcher, 'Phantom se detuvo antes de responder.');
      return;
    }
    for (const part of answer.parts) {
      if (part['type'] !== 'tool' || typeof part['id'] !== 'string') continue;
      let tool = watcher.tools.get(part['id']);
      if (!tool) {
        tool = { index: watcher.steps++, settled: false };
        watcher.tools.set(part['id'], tool);
        watcher.reply.step(tool.index, { label: short(`${String(part['name'] ?? 'Herramienta')} · ${String(part['detail'] ?? '')}`) });
      }
      if (!tool.settled && part['status'] !== 'running') { tool.settled = true; watcher.reply.settle(tool.index, part['status'] === 'done' ? 'done' : 'error'); }
    }
    const last = chat.messages.at(-1) === answer;
    if (answer.status === 'streaming' || (answer.status === undefined && chat.running && last)) return;

    const parsed = parseReply(withoutMemoryNoop(textOf(answer))), problems = [...parsed.problems];
    // Cada orden queda anotada con lo que le pase: el agente lo lee en su siguiente turno (`outcomes`).
    for (const problem of parsed.problems) outcomes.add(watcher.projectId, watcher.turn, 'invalid', undefined, problem);
    const desk = port;
    for (const order of parsed.orders) {
      if (!desk) { problems.push('La mesa no está lista para ejecutar órdenes'); outcomes.add(watcher.projectId, watcher.turn, 'invalid', order, 'la mesa no estaba lista'); continue; }
      let step: PhantomPlanStep;
      try { step = planOrder(order, desk, feed.attention?.projects); }
      catch (error) { problems.push(messageOf(error)); outcomes.add(watcher.projectId, watcher.turn, 'invalid', order, messageOf(error)); continue; }
      const outcome = outcomes.add(watcher.projectId, watcher.turn, step.confirm ? 'approval' : 'running', order);
      const run = step.run;
      const tracked: PhantomPlanStep = {
        ...step,
        run: async () => {
          outcome.set('running');
          try { await run?.(); outcome.set('done'); } catch (error) { outcome.set('error', messageOf(error)); throw error; }
        },
        reject: () => outcome.set('rejected'),
      };
      const index = watcher.steps++;
      watcher.reply.step(index, tracked);
      watcher.reply.settle(index, step.confirm ? 'approval' : 'done');
    }
    const notes = [
      ...(answer.status === 'error' ? ['La respuesta terminó con error.'] : answer.status === 'stopped' ? ['La respuesta se detuvo.'] : []),
      ...(problems.length ? [`No ejecuté parte de lo pedido: ${problems.join('; ')}.`] : []),
      ...(now.compactions > watcher.compactions ? ['El hilo llegó al límite de contexto: guardé lo importante en la memoria de Phantom y seguí con un resumen.'] : []),
      ...(now.compactionError ? [`No pude compactar el hilo (${now.compactionError}); sigue completo.`] : []),
    ];
    finish(watcher, [parsed.text || (parsed.orders.length || notes.length ? '' : 'Phantom terminó sin texto.'), ...notes].filter(Boolean).join('\n\n'));
  };

  const publish = () => {
    for (const watcher of [...watchers]) advance(watcher);
    for (const listener of listeners) listener({ ...feed });
  };
  let attentionRevision = -1, coordinatorRevision = -1;
  const attention = (snapshot: AttentionSnapshot | null) => { if (snapshot && snapshot.revision > attentionRevision) { attentionRevision = snapshot.revision; feed.attention = snapshot; publish(); } };
  const coordinator = (snapshot: CoordinatorSnapshot | null) => { if (snapshot && snapshot.revision > coordinatorRevision) { coordinatorRevision = snapshot.revision; feed.coordinator = snapshot; publish(); } };
  const connect = () => {
    if (connected) return;
    connected = true;
    leave.push(bridge.attention.onUpdate(attention), bridge.coordinator.onUpdate(coordinator));
    void bridge.attention.snapshot().then(attention).catch(() => {});
    void bridge.coordinator.snapshot().then(coordinator).catch(() => {});
  };
  const disconnect = () => {
    if (listeners.size || port || watchers.size) return;
    connected = false;
    for (const off of leave.splice(0)) off();
  };

  return {
    attach(next) {
      port = next; connect();
      return () => { if (port === next) port = undefined; disconnect(); };
    },
    watch(listener) {
      listeners.add(listener); connect(); listener({ ...feed });
      return () => { listeners.delete(listener); disconnect(); };
    },
    openProject: (id) => bridge.workspace.openProject(id),
    answerPermission: (requestId, decision) => bridge.coordinator.permission(requestId, decision),
    reset: () => bridge.coordinator.reset(),
    async stop() {
      for (const watcher of watchers) watcher.stopped = true;
      await bridge.coordinator.stop();
      coordinator(await bridge.coordinator.snapshot());
      for (const watcher of [...watchers]) advance(watcher);
    },
    ask(text, reply) {
      connect();
      reply.open();
      const now = feed.coordinator;
      if (!port) return reply.close('La mesa aún no terminó de cargar; vuelve a pedirlo en un momento.');
      if (!now || now.phase === 'off') return reply.close(`Phantom no está conectado: ${now?.message ?? 'el proceso principal aún no entregó su estado'}`);
      const pending = coordinatorPending(now);
      if (pending?.type === 'question') {
        void bridge.coordinator.question(pending.id, { [pending.question ?? '']: text }).then(() => reply.close('Respuesta enviada a Phantom.'), (error) => reply.close(`No pude enviar la respuesta: ${messageOf(error)}`));
        return;
      }
      const watcher: Watcher = { turn: `${Date.now().toString(36)}-${(++sequence).toString(36)}`, reply, sent: false, steps: 0, tools: new Map(), compactions: now.compactions, projectId: now.projectId };
      watchers.add(watcher);
      const told = outcomes.pending(now.projectId);
      // Tras el envío se pide la foto: decidir con una anterior daría el pedido por perdido.
      bridge.coordinator.send(`${deskBlock(watcher.turn, port.state(), feed.attention, told.rows)}\n\n${text}`)
        .then(() => { told.confirm(); return bridge.coordinator.snapshot(); })
        .then(
          (snapshot) => { coordinator(snapshot); watcher.sent = true; advance(watcher); },
          (error) => finish(watcher, `No pude enviar el pedido a Phantom: ${messageOf(error)}`),
        );
    },
  };
}

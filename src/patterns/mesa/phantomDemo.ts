/**
 * Phantom de maqueta para Storybook: lee el prompt con reglas simples y responde con pasos del registro de
 * comandos. No es el agente: sirve para ver la mesa entera (pedir, ver los pasos, aprobar) con fixtures.
 */
import type { CommandId } from './commands';
import type { PhantomAlert, PhantomTurn } from './PhantomSheet';
import type { SidebarSession } from './model';

export interface DemoStep {
  command?: CommandId;
  label: string;
  /** Paso libre: llevar la vista a una tarea del lienzo. */
  flyTo?: string;
  /** Lo que destruye o corta espera aprobación (el `confirm` del registro). */
  confirm?: boolean;
}

export interface DemoReply {
  text: string;
  steps: DemoStep[];
}

const has = (text: string, pattern: RegExp) => pattern.test(text.toLowerCase());

/** Tareas del lienzo a las que Phantom sabe llevarte, por palabra. */
const PLACES: { match: RegExp; id: string; label: string }[] = [
  { match: /canvas|lienzo|viewport/, id: 'canvas-v0', label: 'Canvas v0' },
  { match: /foco/, id: 'foco-controles', label: 'Anillo de foco en controles' },
  { match: /movimiento|motion/, id: 'movimiento-docs', label: 'Movimiento' },
];

export function demoReply(prompt: string, working?: { id: string; title: string }): DemoReply {
  const steps: DemoStep[] = [];
  if (has(prompt, /terminal|consola|shell/)) steps.push({ command: 'canvas.terminal', label: 'zsh · phantom_workspace_refactor' });
  if (has(prompt, /navegador|browser|storybook|localhost/)) steps.push({ command: 'canvas.browser', label: 'localhost:6006 · Storybook' });
  if (has(prompt, /nota|apunta/)) steps.push({ command: 'canvas.note', label: 'Notas de Phantom' });
  if (has(prompt, /sesi[oó]n|claude|agente/)) steps.push({ command: 'session.new', label: 'Claude · ' + prompt.slice(0, 40) });
  const place = PLACES.find((item) => has(prompt, item.match));
  if (place && has(prompt, /ll[eé]vame|ve a|ir a|mu[eé]strame|enfoca|canvas|lienzo/)) steps.push({ label: place.label, flyTo: place.id });
  if (working && has(prompt, /det[eé]n|para |frena|stop/)) steps.push({ command: 'session.stop', label: working.title, confirm: true });

  if (steps.length === 0) {
    return {
      text: 'Puedo crear terminales, navegadores, notas y sesiones, o llevarte a una tarea del lienzo. Prueba «abre una terminal y una nota» o escribe / para ver los comandos.',
      steps,
    };
  }
  const asks = steps.some((step) => step.confirm);
  return { text: asks ? 'Hecho lo que no rompe nada. Detener corta su trabajo: ¿lo hago?' : 'Listo, ya está en la mesa.', steps };
}

/** Qué pide cada sesión bloqueada, en una frase, y el verbo que la desbloquea. Maqueta. */
const ASKS: Record<string, { detail: string; action: string }> = {
  s2: { detail: 'Quiere ejecutar npm run tokens:build en phantom-workspace.', action: 'Permitir' },
  s4: { detail: 'typecheck: 2 errores en pty/resize.ts.', action: 'Ver' },
  s7: { detail: '¿Subo el coste de la caballería o bajo su ataque?', action: 'Responder' },
  s5: { detail: 'Quiere instalar firebase-admin.', action: 'Permitir' },
};

export function alertOf(session: SidebarSession): PhantomAlert {
  const ask = ASKS[session.id] ?? { detail: undefined, action: session.status === 'error' ? 'Ver' : 'Responder' };
  return {
    id: `a-${session.id}`,
    sessionId: session.id,
    title: session.title,
    status: session.status === 'error' ? 'error' : 'attention',
    word: session.word ?? (session.status === 'error' ? 'Error' : 'Te necesita'),
    detail: ask.detail,
    action: ask.action,
  };
}

/** Lo primero que dice Phantom al abrir la mesa: lo que ya estaba bloqueado. */
export function digestTurn(blocked: SidebarSession[]): PhantomTurn {
  if (blocked.length === 0) return { id: 'digest', role: 'phantom', at: 'al abrir', text: 'Nada bloqueado. Te aviso aquí en cuanto algo te necesite.' };
  const n = blocked.length;
  return {
    id: 'digest',
    role: 'phantom',
    at: 'al abrir',
    text: n === 1 ? 'Una cosa te espera:' : `${n} cosas te esperan:`,
    alerts: blocked.map(alertOf),
  };
}

/** Una conversación ya empezada, para la story que abre con historia. */
export const demoHistory: PhantomTurn[] = [
  { id: 'h1', role: 'user', text: 'Abre Storybook en un navegador y llévame al canvas' },
  {
    id: 'h2',
    role: 'phantom',
    text: 'Listo, ya está en la mesa.',
    steps: [
      { id: 'h2a', command: 'canvas.browser', label: 'localhost:6006 · Storybook', status: 'done' },
      { id: 'h2b', icon: 'eye', label: 'Canvas v0', status: 'done', revealable: true },
    ],
  },
  { id: 'h3', role: 'user', text: 'Detén la sesión de la barra lateral' },
  {
    id: 'h4',
    role: 'phantom',
    text: 'Detener corta su trabajo: ¿lo hago?',
    steps: [{ id: 'h4a', command: 'session.stop', label: 'Barra lateral con primitivas', status: 'approval' }],
  },
];

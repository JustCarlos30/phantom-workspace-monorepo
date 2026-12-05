import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import * as demo from '../../session/__stories__/fixtures';
import { sessionAlert } from '../../session/mesa';
import { SESSION_PROVIDER_ICON, sessionState, type Session, type SessionNotice, type SessionState } from '../../session/model';
import { Composer } from '../Composer';
import { onMesa } from './Mesa.decorators';
import { Phantom, type PhantomAlert, type PhantomGroup, type PhantomRow, type PhantomTurn } from '../Phantom';

/*
 * Titi organiza (ADR 0008), con los datos de la prueba de la organizadora del 2026-12-03 (INVENTARIO §2):
 * agrupar, resolver comentarios, cerrar lo que sobra, los deberes pendientes y el resumen al volver.
 * El estado de cada sesión sale de `sessionState`; los avisos, de su `notice`. Nada se deduce aquí.
 */

/** La mesa de la prueba: lo que bloquea, lo que espera, lo que trabaja, lo que dejó. */
const mesa: Session[] = [
  demo.permission,
  demo.question,
  demo.review,
  demo.stalled,
  demo.loop,
  demo.awaitingTask,
  demo.awaitingProcess,
  demo.coordinating,
  demo.idle,
  demo.pendingClose,
  { ...demo.pendingClose, id: 'pending-close-2', title: 'Tipos de Phantom en móvil', chores: [{ kind: 'task-review', title: 'task_ccd4 · Storybook por sesión', age: '1 día' }] },
  demo.integrated,
  { ...demo.finished, unseen: false },
];

const states = new Map<string, SessionState>(mesa.map((session) => [session.id, sessionState(session)]));
const stateOf = (session: Session) => states.get(session.id)!;
const by = (notice: SessionNotice) => mesa.filter((session) => stateOf(session).notice === notice);

const row = (session: Session): PhantomRow => {
  const state = stateOf(session);
  return { id: session.id, title: session.title, icon: SESSION_PROVIDER_ICON[session.provider], status: state.tone, meta: state.word };
};

/**
 * Te esperan: lo que interrumpe (bloquea y solo Carlos destraba) y lo que espera sin interrumpir. Cada aviso
 * lleva su `notice` y su acción; la línea solo enseña los `interrupt`.
 */
const alerts: PhantomAlert[] = [...by('interrupt'), ...by('waits')].flatMap((session) => sessionAlert(session) ?? []);
const interrupts = alerts.filter((alert) => alert.notice === 'interrupt');

/** Lo demás no te espera: trabaja, está quieta dentro del tope, queda para el resumen o reposa. */
const groups: PhantomGroup[] = [
  { id: 'working', label: 'Trabajando', rows: mesa.filter((session) => stateOf(session).tone === 'working').map(row) },
  /* «Sin actividad» debería estar trabajando: no es reposo. Pasado el tope sube como «Sin avances». */
  { id: 'idle', label: 'Sin actividad', rows: mesa.filter((session) => stateOf(session).kind === 'idle').map(row) },
  { id: 'chores', label: 'Pendiente de cerrar', rows: mesa.filter((session) => stateOf(session).kind === 'pending-close').map(row) },
  { id: 'rest', label: 'En reposo', rows: mesa.filter((session) => ['finished', 'rest'].includes(stateOf(session).kind)).map(row) },
];

const chores = mesa.flatMap((session) => session.chores ?? []);

/* ---------- La conversación de la prueba ---------- */

const resumen: PhantomTurn = {
  id: 'resumen',
  role: 'phantom',
  text: `Al volver: 1 integrada, 1 se arregló sola, ${alerts.length} te esperan (${interrupts.length} bloqueadas) y ${chores.length} deberes sin cerrar.`,
  steps: [
    { id: 'r1', icon: 'check', label: 'Integrada · Iconos con Hugeicons', status: 'done' },
    { id: 'r2', icon: 'refresh', label: 'Cuota de Claude · se reanudó sola a las 14:30', status: 'done' },
    { id: 'r3', icon: 'clock', label: `${chores.length} deberes sin cerrar · el más viejo, 16 días`, status: 'done' },
  ],
};

const agrupar: PhantomTurn[] = [
  { id: 'u-agrupar', role: 'user', text: 'Agrúpame todo esto' },
  {
    id: 'p-agrupar',
    role: 'phantom',
    text: 'Así quedaría: los 3 paneles de terminal en una zona «Terminales». Agrupar por sesión aún no se puede; por tipo, sí. ¿Lo aplico?',
    steps: [
      { id: 'a1', command: 'canvas.zone', label: 'Terminales · vista previa', status: 'done' },
      { id: 'a2', command: 'canvas.arrange', label: 'Por tipo · 3 paneles', status: 'approval' },
    ],
  },
];

const comentarios: PhantomTurn[] = [
  { id: 'u-comentarios', role: 'user', text: 'Resuelve los comentarios' },
  {
    id: 'p-comentarios',
    role: 'phantom',
    text: 'No hay hilos abiertos en el lienzo. Cuando los haya, cierro sola los ya resueltos y te pido el sí para encargar los demás.',
    steps: [{ id: 'c1', command: 'comment.resolve', label: '0 hilos abiertos', status: 'done' }],
  },
];

const cerrar: PhantomTurn[] = [
  { id: 'u-cerrar', role: 'user', text: 'Cierra lo que sobra' },
  {
    id: 'p-cerrar',
    role: 'phantom',
    text: 'Sigue vivo un Storybook de una rama ya integrada. No es mío: ¿lo cierro? Los 34 worktrees sin terminal son restos de corridas del harness; no los rescato.',
    steps: [
      { id: 'x1', icon: 'info', label: '34 worktrees de corridas · no son ramas', status: 'done' },
      { id: 'x2', command: 'process.stop', label: 'Storybook revisión visor · 6066', status: 'approval' },
    ],
  },
];

const deberes: PhantomTurn[] = [
  { id: 'u-deberes', role: 'user', text: '¿Qué queda pendiente?' },
  {
    id: 'p-deberes',
    role: 'phantom',
    text: `${chores.length} deberes sin cerrar. No te interrumpo por ellos: cada sesión cierra los suyos y yo te los cuento al volver.`,
    steps: chores.map((chore, i) => ({ id: `d${i}`, icon: 'clock' as const, label: `${chore.title}${chore.age ? ` · ${chore.age}` : ''}`, status: 'done' as const })),
  },
];

const all: PhantomTurn[] = [resumen, ...agrupar, ...comentarios, ...cerrar, ...deberes];

const meta = {
  title: 'Examples/Titi organiza',
  component: Phantom,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: {
    alerts,
    groups,
    composer: <Composer onSend={fn()} onCommand={fn()} />,
    onVoice: fn(),
    onAlert: fn(),
    onSnooze: fn(),
    onDismiss: fn(),
    onApprove: fn(),
    onReject: fn(),
    onReveal: fn(),
    onSelect: fn(),
  },
  argTypes: { composer: { control: false }, footer: { control: false }, doing: { control: 'text' } },
} satisfies Meta<typeof Phantom>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Abierta al volver: el resumen, los avisos que bloquean y la mesa ordenada por lo que pide cada sesión. */
export const Default: Story = { args: { defaultOpen: true, turns: all } };
export const Playground: Story = { args: { defaultOpen: true, turns: all } };

/** Recogida: solo los bloqueos (`interrupt`) suben a la línea, cada uno con su acción; lo que espera, al abrir. */
export const Avisos: Story = { args: { turns: [] } };

/** El resumen al volver, en la línea. */
export const Resumen: Story = { args: { alerts: [], turns: [resumen], focusId: 'resumen' } };

/** Agrupar: propone con vista previa y aplicar pide tu sí. */
export const Agrupar: Story = { args: { alerts: [], turns: agrupar, focusId: 'u-agrupar' } };

/** Resolver comentarios: lo hace sola; en la prueba no había hilos abiertos. */
export const Comentarios: Story = { args: { alerts: [], turns: comentarios, focusId: 'u-comentarios' } };

/** Cerrar lo que sobra: el proceso no es suyo, así que pide tu sí. */
export const CerrarLoQueSobra: Story = { args: { alerts: [], turns: cerrar, focusId: 'u-cerrar' } };

/** Los deberes pendientes: van al resumen, no interrumpen. */
export const Deberes: Story = {
  args: { alerts: [], defaultOpen: true, turns: deberes, groups: groups.filter((group) => group.id === 'chores') },
};

/** Cada sesión de la mesa, por hasta dónde sube su estado. */
export const Matrix: Story = {
  args: {
    alerts: [],
    defaultOpen: true,
    turns: [],
    groups: [
      { id: 'interrupt', label: 'Interrumpe', rows: by('interrupt').map(row) },
      { id: 'waits', label: 'Espera sin interrumpir', rows: by('waits').map(row) },
      { id: 'digest', label: 'Al resumen', rows: by('digest').map(row) },
      { id: 'none', label: 'No sube', rows: by('none').map(row) },
    ],
  },
};

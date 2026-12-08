import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState, type CSSProperties } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import type { CanvasDetail } from '../../canvas/types';
import { answerPermission, answerQuestion, configure, removeQueued, send, stop } from './demo';
import * as fixtures from './fixtures';
import type { Session } from '../model';
import { SESSION_NODE_SIZE, SessionNode, type AttachableObject, type SessionPresence } from '../SessionNode';

/** Lo que hay en el lienzo para colgar con `@`: las notas e imágenes de `canvas/objectFixtures`. */
const ATTACHABLE: AttachableObject[] = [
  { id: 'note-vista', kind: 'note', title: 'Antes de integrar la vista por sesión' },
  { id: 'note-titi', kind: 'note', title: 'Para Titi' },
  { id: 'image-topbar', kind: 'image', title: 'Captura de pantalla 2026-12-04 08-50.png' },
  { id: 'image-permission', kind: 'image', title: 'Captura de pantalla 2026-12-04 08-50-2.png' },
  { id: 'image-link', kind: 'image', title: 'patterns-session-sessionnode--docs' },
];

/* La entrega como la haría el host: se escribe, el hook la confirma un momento después en el turno siguiente. */
const turnOf = (session: Session) => session.messages.filter((message) => message.role === 'user').length + 1;
const confirm = (session: Session, id: string): Session => ({
  ...session,
  attachments: session.attachments?.map((a) => (a.id === id && a.sending ? { ...a, sending: undefined, received: { version: a.sending.version, turn: turnOf(session), age: 'ahora' } } : a)),
});
const deliver = (session: Session, id: string): Session => ({
  ...session,
  attachments: session.attachments?.map((a) => (a.id === id ? { ...a, failed: undefined, sending: { version: a.version } } : a)),
});

const SESSIONS = {
  working: fixtures.working,
  permission: fixtures.permission,
  question: fixtures.question,
  delegated: fixtures.delegated,
  verifying: fixtures.verifying,
  coordinating: fixtures.coordinating,
  blocked: fixtures.blocked,
  waiting: fixtures.waiting,
  failed: fixtures.failed,
  review: fixtures.review,
  finished: fixtures.finished,
  markdown: fixtures.markdown,
  memoryClosing: fixtures.memoryClosing,
  stalled: fixtures.stalled,
  idle: fixtures.idle,
  loop: fixtures.loop,
  awaitingTask: fixtures.awaitingTask,
  awaitingProcess: fixtures.awaitingProcess,
  pendingClose: fixtures.pendingClose,
  compacting: fixtures.compacting,
  compactionFailed: fixtures.compactionFailed,
  offline: fixtures.offline,
  terminal: fixtures.terminal,
  terminalAsking: fixtures.terminalAsking,
  fresh: fixtures.fresh,
  withContext: fixtures.withContext,
  contextEmpty: fixtures.contextEmpty,
  contextSending: fixtures.contextSending,
  contextReceived: fixtures.contextReceived,
} satisfies Record<string, Session>;

type SessionKey = keyof typeof SESSIONS;

/** Zoom con el que se enseña cada banda: lejos < 60 % ≤ media < 120 % ≤ cerca. */
const ZOOM: Record<CanvasDetail, number> = { far: 0.4, mid: 0.8, near: 1 };
const CLAUDE_MODELS = ['fable', 'opus', 'sonnet', 'haiku'];

interface FrameProps {
  state: SessionKey;
  /** Un objeto encima, a punto de colgarse. */
  dropping?: { kind: 'note' | 'image'; title: string };
  detail: CanvasDetail;
  /** Escala del lienzo. Sin ella, la típica de la banda. */
  zoom?: number;
  listening?: boolean;
  selected?: boolean;
  presence?: SessionPresence;
  onExited?: () => void;
}

/** El nodo en su caja del plano, a la escala del lienzo, y vivo: responde como lo haría el host. */
function Frame({ state, detail, zoom = ZOOM[detail], listening = false, selected = false, presence, onExited, dropping }: FrameProps) {
  const [session, setSession] = useState<Session>(SESSIONS[state]);
  useEffect(() => setSession(SESSIONS[state]), [state]);
  const box: CSSProperties = { width: SESSION_NODE_SIZE.width * zoom, height: SESSION_NODE_SIZE.height * zoom, flex: 'none' };
  const plane: CSSProperties = { ...SESSION_NODE_SIZE, transform: `scale(${zoom})`, transformOrigin: '0 0' };
  return (
    <div style={box}>
      <div style={plane}>
        <SessionNode
          session={session}
          detail={detail}
          listening={listening}
          transcript={listening ? 'usa el daño, no el coste' : undefined}
          selected={selected}
          presence={presence}
          onExited={onExited}
          dropping={dropping}
          models={session.provider === 'claude' ? CLAUDE_MODELS : undefined}
          providers={['claude', 'codex', 'opencode']}
          onPermission={(id, decision) => setSession((current) => answerPermission(current, id, decision))}
          onQuestion={(id, answers) => setSession((current) => answerQuestion(current, id, answers))}
          onSend={(text) => setSession((current) => send(current, text))}
          onStop={() => setSession(stop)}
          onConfigure={(patch) => setSession((current) => configure(current, patch))}
          onQueueRemove={(id) => setSession((current) => removeQueued(current, id))}
          attachable={ATTACHABLE.filter((item) => !session.attachments?.some((a) => a.id === item.id))}
          onAttach={(id, via) => {
            const item = ATTACHABLE.find((candidate) => candidate.id === id);
            if (!item) return;
            setSession((current) => ({ ...current, attachments: [...(current.attachments ?? []), { ...item, via, version: 1 }] }));
            if (!session.running) {
              setSession((current) => deliver(current, id));
              window.setTimeout(() => setSession((current) => confirm(current, id)), 1200);
            }
          }}
          onDetach={(id) => setSession((current) => ({ ...current, attachments: current.attachments?.filter((a) => a.id !== id) }))}
          onRedeliver={(id) => {
            setSession((current) => deliver(current, id));
            window.setTimeout(() => setSession((current) => confirm(current, id)), 1200);
          }}
        />
      </div>
    </div>
  );
}

const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 32, padding: 32 };

const meta = {
  title: 'Patterns/Session/SessionNode',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: { state: 'working', detail: 'near', listening: false, selected: false },
  argTypes: {
    state: { control: 'select', options: Object.keys(SESSIONS) },
    detail: { control: 'inline-radio', options: ['far', 'mid', 'near'] },
    zoom: { control: { type: 'range', min: 0.2, max: 1.6, step: 0.05 } },
    listening: { control: 'boolean' },
    selected: { control: 'boolean' },
    presence: { table: { disable: true } },
    dropping: { table: { disable: true } },
    onExited: { table: { disable: true } },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Trabajando: turno en curso, una herramienta y un subagente vivos, un mensaje en espera. */
export const Default: Story = {};
export const Playground: Story = {};

/**
 * Modelo y esfuerzo son dos controles: cada uno abre su lista y marca lo elegido. La lista de modelos es la que
 * publica el proveedor (`models`); sin ella, el nodo solo dice qué modelo usa (y por qué no hay lista, con
 * `modelsNote`). Las dos listas ofrecen volver al predeterminado; con más de 12 modelos, la de modelos es un
 * buscador (`ModelPicker`). Con el turno en marcha no se cambian.
 */
export const ModelMenu: Story = {
  args: { state: 'fresh' },
  play: async ({ canvasElement }) => {
    const node = within(canvasElement);
    const menus = within(canvasElement.ownerDocument.body);
    await userEvent.click(node.getByRole('button', { name: /^Modelo:/ }));
    await expect(menus.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual(['Predeterminado del proveedor', ...CLAUDE_MODELS]);
    await userEvent.click(menus.getByRole('menuitemradio', { name: 'haiku' }));
    await expect(node.getByRole('button', { name: /^Modelo: haiku/ })).toBeVisible();
    await userEvent.click(node.getByRole('button', { name: /^Esfuerzo:/ }));
    await userEvent.click(menus.getByRole('menuitemradio', { name: 'máximo' }));
    await expect(node.getByRole('button', { name: 'Esfuerzo: máximo' })).toBeVisible();
  },
};
/** Permiso: la conversación se detiene. Una decisión a la vez («1 de 2»); sin «siempre» si puede romper algo. */
export const Permission: Story = { args: { state: 'permission' } };
/** Pregunta: opciones del agente o tu respuesta libre en el campo. */
export const Question: Story = { args: { state: 'question' } };
/** Delegó en Phantom: la tarjeta de la tarea en el hilo, con sus tramos, y el detalle en la franja de arriba. */
export const Delegated: Story = { args: { state: 'delegated' } };
/** Ejecución del harness: fase, ronda, checks con conteos y presupuesto. Abre la franja para verlos. */
export const Verifying: Story = { args: { state: 'verifying' } };
/** Card coordinada: una marca por hijo. */
export const Coordinating: Story = { args: { state: 'coordinating' } };
/** Bloqueo que solo tú resuelves: el motivo literal del harness, su remedio y los comandos. */
export const Blocked: Story = { args: { state: 'blocked' } };
/** Se arregla sola (cuota): neutro, con la hora. */
export const Waiting: Story = { args: { state: 'waiting' } };
/** El turno falló: el error del proveedor, tal cual. */
export const Failed: Story = { args: { state: 'failed' } };
/** Terminó y dejó cambios: lo único que te espera es revisarlos. */
export const Review: Story = { args: { state: 'review' } };
/** Terminó sin nada pendiente: neutro, sin amarillo. */
/** El texto del agente se pinta como Markdown: negrita, listas, tareas, código, cita y enlace. */
export const Markdown: Story = { args: { state: 'markdown' } };
/**
 * El cierre `memoria: noop (motivo)` no se pinta: la segunda respuesta acaba en «`npm run verify` pasa» y el
 * resumen del nodo tampoco lo trae. `memoria: add <key>` y `memoria: edit <key>` se quedan como texto.
 */
export const MemoryClosing: Story = { args: { state: 'memoryClosing' } };

export const Finished: Story = { args: { state: 'finished' } };
/** Su turno terminó y espera a la tarea que delegó (ADR 0008). */
export const AwaitingTask: Story = { args: { state: 'awaitingTask' } };

/** Quieta dentro del tope: «Sin actividad», no sube. */
export const Idle: Story = { args: { state: 'idle' } };

/** El harness sospecha un bucle. */
export const Loop: Story = { args: { state: 'loop' } };

/** Dejó deberes: va al resumen de Titi. */
export const PendingClose: Story = { args: { state: 'pendingClose' } };

/** La misma caja con la vista de terminal. */
export const Terminal: Story = { args: { state: 'terminal' } };
/** Claude en una terminal que pregunta en pantalla: se responde desde el nodo. */
export const TerminalAsking: Story = { args: { state: 'terminalAsking' } };
/** Recién creada: el agente se elige ahora y solo ahora. */
export const Fresh: Story = { args: { state: 'fresh' } };
/** Titi te escucha y lo que digas va a esta sesión: el campo escribe lo que oye. */
export const Listening: Story = { args: { state: 'question', listening: true, selected: true } };

/**
 * «Contexto»: lo colgado y en qué va cada pieza. La nota cambió después de leerla en el turno 1; la captura
 * del permiso llegó en el turno 2; «Para Titi» sale al terminar el turno; la otra captura no llegó (el hook
 * no la confirmó) y se reintenta desde aquí. Escribe `@` en el campo para colgar otra.
 */
export const Context: Story = { args: { state: 'withContext' } };
/** Sin nada colgado: la sección dice cómo se cuelga. */
export const ContextEmpty: Story = { args: { state: 'contextEmpty' } };
/** Escrita en la sesión y esperando a que el hook `UserPromptSubmit` la confirme. */
export const ContextSending: Story = { args: { state: 'contextSending' } };
/** A media distancia, lo colgado es una cifra más junto a archivos y cola. */
export const ContextMid: Story = { args: { state: 'withContext', detail: 'mid' } };
/** Una nota encima de la sesión, a punto de soltarse: el nodo entero es la diana. */
export const Dropping: Story = { args: { state: 'contextReceived', dropping: { kind: 'note', title: 'Para Titi' } } };

/** Las tres bandas de la misma sesión, a su escala: lo que te pide se resuelve desde cualquiera. */
export const Bands: Story = {
  args: { state: 'permission' },
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={{ ...row, alignItems: 'flex-end' }}>
      <Frame {...args} detail="far" zoom={0.4} />
      <Frame {...args} detail="mid" zoom={0.8} />
      <Frame {...args} detail="near" zoom={1} />
    </div>
  ),
};

/** Entrada y salida: nace desde abajo (280 ms) y se recoge más deprisa (140 ms). */
export const EnterExit: Story = {
  render: (args) => {
    const [presence, setPresence] = useState<SessionPresence | 'gone'>('entering');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, minHeight: SESSION_NODE_SIZE.height * 0.8 + 60 }}>
        <Button variant="secondary" onPress={() => setPresence((current) => (current === 'gone' ? 'entering' : 'leaving'))}>
          {presence === 'gone' ? 'Crear sesión' : 'Cerrar sesión'}
        </Button>
        {presence !== 'gone' ? <Frame {...args} detail="mid" presence={presence} onExited={() => setPresence('gone')} /> : null}
      </div>
    );
  },
};

/** Lo que más se ve trabajando: archivos modificados, delegación, bloqueo, cola y permiso, en la banda cercana. */
export const Situations: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={row}>
      {(['working', 'delegated', 'blocked', 'permission'] as SessionKey[]).map((state) => (
        <Frame key={state} {...args} state={state} detail="near" zoom={1} />
      ))}
    </div>
  ),
};

/** Todos los estados en la banda lejana: el mapa entero de un vistazo. */
export const Matrix: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={row}>
      {(Object.keys(SESSIONS) as SessionKey[]).map((state) => (
        <Frame key={state} {...args} state={state} detail="far" zoom={0.4} />
      ))}
    </div>
  ),
};

/** Todos los estados en la banda media. */
export const MatrixMid: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={row}>
      {(Object.keys(SESSIONS) as SessionKey[]).map((state) => (
        <Frame key={state} {...args} state={state} detail="mid" zoom={0.7} />
      ))}
    </div>
  ),
};

/** La compactación falló: el hilo lo dice al final, con el motivo del host, y la conversación sigue entera. */
export const CompactionFailed: Story = { args: { state: 'compactionFailed' } };

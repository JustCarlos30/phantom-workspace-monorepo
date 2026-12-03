import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import type { TitiMood } from '../../components/Titi/Titi';
import { Canvas, type CanvasHandle } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import { commandOf } from './commands';
import { CommandProvider, type CommandHandlers } from './CommandProvider';
import { Composer, PHANTOM_TARGET } from './Composer';
import { Dock } from './Dock';
import { busySessions, mapItems as someMapItems, projects, providers, sessions as someSessions, type MapItem } from './fixtures';
import type { Material, Tone } from './Mesa.decorators';
import styles from './Mesa.stories.module.css';
import { needsYou, type SidebarSession } from './model';
import { alertOf, demoHistory, demoReply, digestTurn, type DemoStep } from './phantomDemo';
import { PhantomSheet, type PhantomStep, type PhantomTurn } from './PhantomSheet';
import { SessionRail } from './SessionRail';
import { bindCanvasView, TopBar } from './TopBar';

type Scene = 'vacia' | 'trabajando' | 'cargada';

interface MesaProps {
  scene: Scene;
  material: Material;
  /** Tono del satín. */
  tone?: Tone;
  /** Abre con una conversación ya empezada y la hoja de Phantom a la vista. */
  conversation?: boolean;
  /**
   * Prueba de profundidad (solo de esta story, no toca los tokens): lo que flota es más claro que lo que
   * hay debajo, proyecta sombra que se ve sobre oscuro, y el lienzo retrocede cuando Phantom habla.
   */
  depth?: boolean;
}

const SESSIONS: Record<Scene, SidebarSession[]> = { vacia: [], trabajando: someSessions, cargada: busySessions };

/** Ritmo de la maqueta: cuánto tarda Phantom en pensar y en cada paso. */
const THINK_MS = 700;
const STEP_MS = 550;
/** Cuándo se bloquea algo nuevo en la maqueta, para ver el aviso llegar sin preguntar. */
const LIVE_BLOCK_MS = 8000;

function moodOf(list: SidebarSession[]): TitiMood {
  if (list.some(needsYou)) return 'attention';
  if (list.some((session) => session.status === 'working')) return 'working';
  return 'idle';
}

/** La voz dice qué se hace ahora; la cuenta de lo que te necesita ya está en la bandeja. */
function voiceOf(list: SidebarSession[]): string {
  const working = list.find((session) => session.status === 'working');
  if (working) return `Escribiendo · ${working.title}`;
  return list.some(needsYou) ? 'Esperándote' : 'Todo en orden';
}

let seq = 0;
const uid = (prefix: string) => `${prefix}${++seq}`;

/**
 * La mesa: el lienzo ocupa toda la ventana y es el único fondo. Encima flotan tres instrumentos, cada
 * uno con una sola pregunta: sesiones (¿quién trabaja y quién me necesita?), barra superior (¿dónde
 * estoy?) y dock (¿qué hago ahora?). El dock es el centro de mandos: lo que escribes va a Phantom, que
 * actúa en la mesa con los mismos comandos que tú. Un solo Titi por escena.
 */
function Mesa({ scene, material, tone = 'deep', conversation = false, depth = false }: MesaProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>();
  const [list, setList] = useState<SidebarSession[]>(SESSIONS[scene]);
  const [created, setCreated] = useState<MapItem[]>([]);
  /* Phantom abre con lo que ya estaba bloqueado: la conversación es también la bandeja. */
  const [turns, setTurns] = useState<PhantomTurn[]>(() => {
    const digest = digestTurn(SESSIONS[scene].filter(needsYou).slice(0, 3));
    return conversation ? [digest, ...demoHistory] : [digest];
  });
  const [sheetOpen, setSheetOpen] = useState(conversation);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const composer = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  /** Lo que hará cada paso que espera aprobación. */
  const approvals = useRef(new Map<string, () => void>(conversation ? [['h4a', () => stopSession('s1')]] : []));

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  /* Algo se bloquea mientras trabajas: Phantom lo cuenta sin que preguntes. La hoja no se abre sola (no
     roba la atención); lo dicen la cara de Titi y la voz del dock. */
  useEffect(() => {
    if (scene === 'vacia') return;
    const t = window.setTimeout(() => {
      let blocked: SidebarSession | undefined;
      setList((all) =>
        all.map((session) => {
          if (session.id !== 's5' || session.status !== 'working') return session;
          blocked = { ...session, status: 'attention', word: 'Permiso', updated: 'ahora' };
          return blocked;
        }),
      );
      window.setTimeout(() => {
        if (blocked) setTurns((all) => [...all, { id: uid('b'), role: 'phantom', at: 'ahora', alerts: [alertOf(blocked!)] }]);
      });
    }, LIVE_BLOCK_MS);
    return () => window.clearTimeout(t);
  }, [scene]);
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const workspace = scene === 'vacia' ? emptyWorkspace : defaultWorkspace;
  const empty = workspace.tasks.length === 0;
  const pending = useMemo(() => list.filter(needsYou), [list]);
  const selected = list.find((session) => session.id === selectedId);

  function stopSession(id: string) {
    setList((all) => all.map((session) => (session.id === id ? { ...session, status: 'paused', word: 'Detenida' } : session)));
  }

  const create = useCallback(
    (kind: MapItem['kind'], title: string) =>
      setCreated((items) => [...items, { id: uid('c'), kind, title, projectId: activeProjectId }]),
    [activeProjectId],
  );
  const newSession = useCallback(
    (title = 'Nueva sesión') => {
      const id = uid('n');
      setList((all) => [{ id, projectId: activeProjectId, title, agent: 'claude', status: 'working', updated: 'ahora', duration: '0 min' }, ...all]);
      setSelectedId(id);
    },
    [activeProjectId],
  );

  /* Lo que hace cada comando en esta escena. Lo que la escena no puede simular no tiene manejador y no se
     ofrece. Phantom ejecuta estos mismos. */
  const handlers = useMemo<CommandHandlers>(
    () => ({
      'inbox.next': () => {
        const at = pending.findIndex((session) => session.id === selectedId);
        const next = pending[(at + 1) % pending.length];
        if (next) setSelectedId(next.id);
      },
      'palette.open': () => composer.current?.focus(),
      'session.new': () => newSession(),
      'session.open': (ctx) => ctx.session && setSelectedId(ctx.session.id),
      'canvas.terminal': () => create('terminal', 'zsh'),
      'canvas.browser': () => create('browser', 'Nueva pestaña'),
      'canvas.note': () => create('note', 'Nota sin título'),
    }),
    [pending, selectedId, newSession, create],
  );

  /** Ejecuta un paso de Phantom en la mesa. */
  const perform = (step: DemoStep) => {
    if (step.flyTo) canvas.current?.flyToTask(step.flyTo);
    else if (step.command === 'canvas.terminal') create('terminal', step.label);
    else if (step.command === 'canvas.browser') create('browser', step.label);
    else if (step.command === 'canvas.note') create('note', step.label);
    else if (step.command === 'session.new') newSession(step.label);
  };

  const patchStep = (stepId: string, status: PhantomStep['status']) =>
    setTurns((all) =>
      all.map((turn) => (turn.steps?.some((s) => s.id === stepId) ? { ...turn, steps: turn.steps.map((s) => (s.id === stepId ? { ...s, status } : s)) } : turn)),
    );

  const send = (text: string) => {
    setSheetOpen(true);
    setBusy(true);
    setTurns((all) => [...all, { id: uid('u'), role: 'user', text }]);
    /* Sin sesión elegida, Phantom. Con una, el prompt iría a ella; la maqueta responde igual. */
    const working = selected ?? list.find((session) => session.status === 'working');
    const reply = demoReply(text, working);
    const turnId = uid('p');
    const steps: PhantomStep[] = reply.steps.map((step) => ({
      id: uid('s'),
      command: step.command,
      icon: step.flyTo ? 'eye' : undefined,
      label: step.label,
      status: 'running',
      revealable: step.flyTo != null,
    }));

    later(THINK_MS, () => setTurns((all) => [...all, { id: turnId, role: 'phantom', steps: [] }]));
    reply.steps.forEach((step, i) => {
      const view = steps[i]!;
      if (step.flyTo) approvals.current.set(`reveal:${view.id}`, () => canvas.current?.flyToTask(step.flyTo!));
      later(THINK_MS + i * STEP_MS, () => {
        setDoing(`${step.command ? commandOf(step.command).label : 'Yendo a'} · ${step.label}`);
        setTurns((all) => all.map((turn) => (turn.id === turnId ? { ...turn, steps: [...(turn.steps ?? []), view] } : turn)));
      });
      later(THINK_MS + i * STEP_MS + STEP_MS * 0.8, () => {
        if (step.confirm) {
          const target = working;
          approvals.current.set(view.id, () => target && stopSession(target.id));
          patchStep(view.id, 'approval');
        } else {
          perform(step);
          patchStep(view.id, 'done');
        }
      });
    });
    later(THINK_MS + Math.max(reply.steps.length, 1) * STEP_MS, () => {
      setTurns((all) =>
        all.some((turn) => turn.id === turnId)
          ? all.map((turn) => (turn.id === turnId ? { ...turn, text: reply.text } : turn))
          : [...all, { id: turnId, role: 'phantom', text: reply.text }],
      );
      setBusy(false);
      setDoing(null);
    });
  };

  const approve = (stepId: string) => {
    patchStep(stepId, 'running');
    later(STEP_MS, () => {
      approvals.current.get(stepId)?.();
      approvals.current.delete(stepId);
      patchStep(stepId, 'done');
    });
  };

  const openAlerts = turns.flatMap((turn) => turn.alerts ?? []).filter((alert) => !alert.resolved);
  const resolveAlert = (sessionId: string) =>
    setTurns((all) =>
      all.map((turn) =>
        turn.alerts?.some((a) => a.sessionId === sessionId && !a.resolved)
          ? { ...turn, alerts: turn.alerts.map((a) => (a.sessionId === sessionId ? { ...a, resolved: true } : a)) }
          : turn,
      ),
    );
  const unblock = (sessionId: string) => {
    setList((all) => all.map((session) => (session.id === sessionId ? { ...session, status: 'working', word: undefined, updated: 'ahora' } : session)));
    resolveAlert(sessionId);
  };
  /* La acción del aviso: permitir desbloquea ahí mismo; responder o ver lleva a la sesión y el campo pasa a
     hablarle a ella. */
  const onAlert = (alertId: string) => {
    const alert = openAlerts.find((a) => a.id === alertId);
    if (!alert) return;
    if (alert.action === 'Permitir') return unblock(alert.sessionId);
    setSelectedId(alert.sessionId);
    composer.current?.focus();
  };
  /* Con una sesión bloqueada como destino, lo que escribes es su respuesta. */
  const sendTo = (text: string) => {
    if (selected && openAlerts.some((a) => a.sessionId === selected.id)) {
      setSheetOpen(true);
      setTurns((all) => [...all, { id: uid('u'), role: 'user', text: `${selected.title} · ${text}` }, { id: uid('p'), role: 'phantom', text: 'Se lo paso. Sigue trabajando.' }]);
      unblock(selected.id);
      setSelectedId(null);
      return;
    }
    send(text);
  };

  const items = scene === 'vacia' ? created : [...someMapItems, ...created];
  const mood: TitiMood = busy ? 'working' : moodOf(list);
  const voice =
    doing ??
    (openAlerts.length > 0
      ? `${openAlerts.length} te ${openAlerts.length === 1 ? 'espera' : 'esperan'}`
      : voiceOf(list));

  return (
    <CommandProvider handlers={handlers}>
      <div
        className={styles.mesa}
        data-ambient={project.ambient} data-material={material} data-satin={tone}
        data-canvas={tone === 'deep' ? 'deep' : undefined}
        data-depth={depth ? '' : undefined}
        data-phantom={sheetOpen ? 'open' : undefined}
      >
        <Canvas
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          onZoomChange={setZoom}
          workspace={{ ...workspace, name: project.name, branch: project.branch }}
          emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
        />
        <SessionRail
          className={styles.rail}
          projects={projects}
          sessions={list}
          mapItems={items}
          providers={providers}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <TopBar
          className={styles.top}
          projects={projects}
          activeProjectId={activeProjectId}
          onProjectChange={setActiveProjectId}
          onOpenFolder={() => {}}
          zoom={zoom}
          onViewAction={bindCanvasView(canvas)}
        />
        <div className={styles.command}>
          {sheetOpen && (
            <PhantomSheet
              turns={turns}
              busy={busy}
              onCollapse={() => setSheetOpen(false)}
              onAlert={onAlert}
              onApprove={approve}
              onReject={(stepId) => patchStep(stepId, 'rejected')}
              onReveal={(stepId) => (approvals.current.get(`reveal:${stepId}`) ?? (() => canvas.current?.flyToTask('canvas-v0')))()}
            />
          )}
          <Dock
            titi={!empty}
            mood={mood}
            voice={voice}
            pending={pending.length}
            onPresencePress={() => setSheetOpen((open) => !open)}
            presenceExpanded={sheetOpen}
            composer={
              <Composer
                inputRef={composer}
                busy={busy}
                onSend={sendTo}
                target={selected ? { label: selected.title, icon: 'bot' } : PHANTOM_TARGET}
                onClearTarget={selected ? () => setSelectedId(null) : undefined}
              />
            }
          />
        </div>
      </div>
    </CommandProvider>
  );
}

const meta = {
  title: 'Examples/Mesa',
  component: Mesa,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { scene: 'trabajando', material: 'satin', tone: 'deep', conversation: false, depth: false },
  argTypes: {
    scene: { control: 'inline-radio', options: ['vacia', 'trabajando', 'cargada'] },
    material: { control: 'inline-radio', options: ['glass', 'satin', 'solid'] },
    tone: { control: 'inline-radio', options: ['deep', 'titi', 'ambient', 'neutral'] },
    conversation: { control: 'boolean' },
    depth: { control: 'boolean' },
  },
} satisfies Meta<typeof Mesa>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Trabajando, en satín profundo. Escribe en el dock: «abre una terminal y una nota», o `/`. */
export const Default: Story = {};
export const Playground: Story = { args: { scene: 'cargada' } };
/** Conversación con Phantom ya empezada: pasos hechos y uno que espera tu aprobación. */
export const Phantom: Story = { args: { conversation: true } };
/** La misma conversación con la prueba de profundidad: compárala con `Phantom`. */
export const Profundidad: Story = { args: { conversation: true, depth: true } };
/** Proyecto recién abierto: el Titi grande es el de la escena; el dock no lleva otro. */
export const Vacia: Story = { args: { scene: 'vacia' } };
/** Más de veinte sesiones: cada sección muestra unas filas y lo que no cabe se desplaza en la barra. */
export const Cargada: Story = { args: { scene: 'cargada' } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import { Canvas, type CanvasHandle } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import { commandOf } from './commands';
import { CommandProvider, type CommandHandlers } from './CommandProvider';
import { Composer, PHANTOM_TARGET } from './Composer';
import { Dock } from './Dock';
import { busySessions, MAP_KIND, mapItems as someMapItems, projects, providers, sessions as someSessions, type MapItem } from './fixtures';
import type { Material, Tone } from './Mesa.decorators';
import styles from './Mesa.stories.module.css';
import { needsYou, SIDEBAR_AGENT_ICON, type SidebarSession } from './model';
import { Phantom, type PhantomAlert, type PhantomGroup, type PhantomStep, type PhantomTurn } from './Phantom';
import { alertOf, demoHistory, demoReply, type DemoStep } from './phantomDemo';
import { bindCanvasView, TopBar } from './TopBar';
import { useVoice } from './useVoice';
import { VoiceAura } from './VoiceAura';

type Scene = 'vacia' | 'trabajando' | 'cargada';
/** Con qué abre Phantom: lo que te espera, una respuesta en curso o nada. */
type Start = 'avisos' | 'respuesta' | 'calma';

interface MesaProps {
  scene: Scene;
  material: Material;
  /** Tono del satín de los instrumentos. Neutro: el índigo es solo de Phantom. */
  tone?: Tone;
  start?: Start;
  /** Abre con la conversación a la vista. */
  open?: boolean;
  /** Abre ya escuchando, con un texto fijo: para ver el aura sin micrófono. */
  listening?: boolean;
}

const SESSIONS: Record<Scene, SidebarSession[]> = { vacia: [], trabajando: someSessions, cargada: busySessions };

/** Ritmo de la maqueta: cuánto tarda Phantom en pensar y en cada paso. */
const THINK_MS = 700;
const STEP_MS = 550;
/** Cuándo se bloquea algo nuevo en la maqueta, para ver el aviso llegar sin preguntar. */
const LIVE_BLOCK_MS = 8000;

let seq = 0;
const uid = (prefix: string) => `${prefix}${++seq}`;

const calm = (list: SidebarSession[]): SidebarSession[] =>
  list.map((session) => (needsYou(session) ? { ...session, status: 'working', word: undefined } : session));

/**
 * La mesa: el lienzo ocupa toda la ventana y es el único fondo. Arriba, la barra superior en neutro (¿dónde
 * estoy?). Abajo, en el centro, Phantom: el corazón, lo único con el índigo de Titi. Sin barra lateral: quién
 * trabaja y qué te espera vive dentro de la conversación. Lo que escribes va a él, actúa en la mesa con los
 * mismos comandos que tú y te cuenta lo que se bloquea sin que preguntes.
 */
function Mesa({ scene, material, tone = 'neutral', start = 'avisos', open = false, listening = false }: MesaProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>();
  const [list, setList] = useState<SidebarSession[]>(() => (start === 'calma' ? calm(SESSIONS[scene]) : SESSIONS[scene]));
  const [created, setCreated] = useState<MapItem[]>([]);
  /* Lo que te espera, en el orden en que lo verás. «Luego» manda uno al fondo. */
  const [alerts, setAlerts] = useState<PhantomAlert[]>(() => list.filter(needsYou).slice(0, 4).map(alertOf));
  const [turns, setTurns] = useState<PhantomTurn[]>(start === 'respuesta' ? demoHistory : []);
  const [focusId, setFocusId] = useState<string | null>(start === 'respuesta' ? 'h3' : null);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const composer = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const mesa = useRef<HTMLDivElement>(null);
  const voice = useVoice(mesa, listening ? 'abre una terminal y llévame al canvas' : undefined);

  /* El vórtice cae hacia Titi: al empezar a escuchar se anota dónde está. */
  useEffect(() => {
    const root = mesa.current;
    const origin = root?.querySelector('[data-voice-origin]');
    if (!voice.listening || !root || !origin) return;
    const box = root.getBoundingClientRect();
    const at = origin.getBoundingClientRect();
    root.style.setProperty('--voice-x', `${at.left + at.width / 2 - box.left}px`);
    root.style.setProperty('--voice-y', `${at.top + at.height / 2 - box.top}px`);
  }, [voice.listening]);
  /** Lo que hará cada paso que espera aprobación o que lleva a un sitio del lienzo. */
  const pendingActions = useRef(new Map<string, () => void>(start === 'respuesta' ? [['h4a', () => stopSession('s1')]] : []));

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

  /* Algo se bloquea mientras trabajas: Phantom lo cuenta sin que preguntes. */
  useEffect(() => {
    if (scene === 'vacia') return;
    const t = window.setTimeout(() => {
      const session = SESSIONS[scene].find((item) => item.id === 's5');
      if (!session) return;
      const blocked: SidebarSession = { ...session, status: 'attention', word: 'Permiso', updated: 'ahora' };
      setList((all) => all.map((item) => (item.id === blocked.id ? blocked : item)));
      setAlerts((all) => (all.some((a) => a.sessionId === blocked.id) ? all : [alertOf(blocked), ...all]));
    }, LIVE_BLOCK_MS);
    return () => window.clearTimeout(t);
  }, [scene]);

  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const workspace = scene === 'vacia' ? emptyWorkspace : defaultWorkspace;
  const pending = useMemo(() => list.filter(needsYou), [list]);
  const selected = list.find((session) => session.id === selectedId);

  function stopSession(id: string) {
    setList((all) => all.map((session) => (session.id === id ? { ...session, status: 'paused', word: 'Detenida' } : session)));
  }

  const create = useCallback(
    (kind: MapItem['kind'], title: string) => setCreated((items) => [...items, { id: uid('c'), kind, title, projectId: activeProjectId }]),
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
      'voice.toggle': voice.toggle,
      'session.new': () => newSession(),
      'session.open': (ctx) => ctx.session && setSelectedId(ctx.session.id),
      'canvas.terminal': () => create('terminal', 'zsh'),
      'canvas.browser': () => create('browser', 'Nueva pestaña'),
      'canvas.note': () => create('note', 'Nota sin título'),
    }),
    [pending, selectedId, newSession, create, voice.toggle],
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

  const unblock = (sessionId: string) => {
    setList((all) => all.map((session) => (session.id === sessionId ? { ...session, status: 'working', word: undefined, updated: 'ahora' } : session)));
    setAlerts((all) => all.filter((alert) => alert.sessionId !== sessionId));
  };

  const ask = (text: string) => {
    const userId = uid('u');
    setFocusId(userId);
    setBusy(true);
    setTurns((all) => [...all, { id: userId, role: 'user', text }]);
    const working = list.find((session) => session.status === 'working');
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
      if (step.flyTo) pendingActions.current.set(`reveal:${view.id}`, () => canvas.current?.flyToTask(step.flyTo!));
      later(THINK_MS + i * STEP_MS, () => {
        setDoing(`${step.command ? commandOf(step.command).label : 'Yendo a'} · ${step.label}`);
        setTurns((all) => all.map((turn) => (turn.id === turnId ? { ...turn, steps: [...(turn.steps ?? []), view] } : turn)));
      });
      later(THINK_MS + i * STEP_MS + STEP_MS * 0.8, () => {
        if (step.confirm) {
          pendingActions.current.set(view.id, () => working && stopSession(working.id));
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

  /* Con una sesión bloqueada como destino, lo que escribes es su respuesta. */
  const send = (text: string) => {
    if (selected && alerts.some((alert) => alert.sessionId === selected.id)) {
      const userId = uid('u');
      setTurns((all) => [...all, { id: userId, role: 'user', text: `${selected.title} · ${text}` }, { id: uid('p'), role: 'phantom', text: 'Se lo paso. Sigue trabajando.' }]);
      setFocusId(userId);
      unblock(selected.id);
      setSelectedId(null);
      return;
    }
    ask(text);
  };

  /* La acción del aviso: permitir desbloquea ahí mismo; responder o ver lleva a la sesión y el campo pasa a
     hablarle a ella. */
  const onAlert = (alertId: string) => {
    const alert = alerts.find((item) => item.id === alertId);
    if (!alert) return;
    if (alert.action === 'Permitir') return unblock(alert.sessionId);
    setSelectedId(alert.sessionId);
    composer.current?.focus();
  };

  const approve = (stepId: string) => {
    patchStep(stepId, 'running');
    later(STEP_MS, () => {
      pendingActions.current.get(stepId)?.();
      pendingActions.current.delete(stepId);
      patchStep(stepId, 'done');
    });
  };

  const items = scene === 'vacia' ? created : [...someMapItems, ...created];
  /* Lo que vivía en la barra lateral, dentro de la conversación. Lo que te necesita no va aquí: son los avisos. */
  const sessionRow = (session: SidebarSession) => ({
    id: session.id,
    title: session.title,
    icon: SIDEBAR_AGENT_ICON[session.agent],
    status: session.status,
    meta: session.plan ? `${session.plan.done} de ${session.plan.total}` : session.duration,
  });
  const groups: PhantomGroup[] = [
    { id: 'working', label: 'Trabajando', rows: list.filter((session) => session.status === 'working').slice(0, 6).map(sessionRow) },
    { id: 'rest', label: 'En reposo', rows: list.filter((session) => !needsYou(session) && session.status !== 'working').slice(0, 6).map(sessionRow) },
    { id: 'map', label: 'En el lienzo', rows: items.map((item) => ({ id: item.id, title: item.title, icon: MAP_KIND[item.kind].icon })) },
  ];
  const usage = providers.map((provider) => (provider.connected && provider.percent != null ? `${provider.label} ${provider.percent} %` : `${provider.label} sin conectar`)).join(' · ');

  return (
    <CommandProvider handlers={handlers}>
      <div
        ref={mesa}
        className={styles.mesa}
        data-ambient={project.ambient} data-material={material} data-satin={tone}
        data-canvas={tone === 'deep' ? 'deep' : undefined}
        data-listening={voice.listening ? '' : undefined}
      >
        <Canvas
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          onZoomChange={setZoom}
          workspace={{ ...workspace, name: project.name, branch: project.branch }}
          emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
        />
        <VoiceAura active={voice.listening} />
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
          <Phantom
            onVoice={voice.toggle}
            listening={voice.listening}
            defaultOpen={open}
            alerts={alerts}
            turns={turns}
            focusId={focusId}
            busy={busy}
            doing={doing}
            groups={groups}
            selectedId={selectedId}
            onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
            footer={usage}
            onAlert={onAlert}
            onSnooze={(id) => setAlerts((all) => [...all.filter((a) => a.id !== id), ...all.filter((a) => a.id === id)])}
            onDismiss={() => setFocusId(null)}
            onApprove={approve}
            onReject={(stepId) => patchStep(stepId, 'rejected')}
            onReveal={(stepId) => (pendingActions.current.get(`reveal:${stepId}`) ?? (() => canvas.current?.flyToTask('canvas-v0')))()}
            composer={
              <Composer
                inputRef={composer}
                busy={busy}
                onSend={send}
                listening={voice.listening}
                transcript={voice.transcript}
                target={selected ? { label: selected.title, icon: 'bot' } : PHANTOM_TARGET}
                onClearTarget={selected ? () => setSelectedId(null) : undefined}
              />
            }
          />
          <Dock />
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
  args: { scene: 'trabajando', material: 'satin', tone: 'neutral', start: 'avisos', open: false, listening: false },
  argTypes: {
    scene: { control: 'inline-radio', options: ['vacia', 'trabajando', 'cargada'] },
    material: { control: 'inline-radio', options: ['glass', 'satin', 'solid'] },
    tone: { control: 'inline-radio', options: ['neutral', 'ambient', 'deep', 'titi'] },
    start: { control: 'inline-radio', options: ['avisos', 'respuesta', 'calma'] },
    open: { control: 'boolean' },
    listening: { control: 'boolean', description: 'Enciende el aura de voz sin micrófono, a media voz y con un texto fijo.' },
  },
} satisfies Meta<typeof Mesa>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Algo te espera: una línea sobre la píldora con el aviso y su botón. A los 8 s se bloquea otra. Titi abre la conversación. */
export const Default: Story = {};
export const Playground: Story = { args: { scene: 'cargada' } };
/** Titi abre la conversación: lo que te espera, quién trabaja, qué está en reposo, qué hay en el lienzo y lo que has pedido. */
export const Conversacion: Story = { args: { open: true, start: 'respuesta' } };
/** Hablando con Phantom (pulsa a Titi o la tecla V): un vórtice de luz cae desde el borde de la mesa hacia Titi y el campo escribe lo que oye. Con micrófono real sigue tu volumen. */
export const Escuchando: Story = { args: { start: 'calma', listening: true } };
/** Nada bloqueado: Phantom reposa como un campo con Titi. Escribe «abre una terminal y una nota», o `/`. */
export const Calma: Story = { args: { start: 'calma' } };
/** Una respuesta en curso: pasos en la mesa y uno que espera tu aprobación. */
export const Respuesta: Story = { args: { start: 'respuesta' } };
/** Proyecto recién abierto. */
export const Vacia: Story = { args: { scene: 'vacia' } };
/** Más de veinte sesiones. */
export const Cargada: Story = { args: { scene: 'cargada' } };

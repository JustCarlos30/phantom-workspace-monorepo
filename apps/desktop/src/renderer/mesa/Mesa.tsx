/**
 * La mesa de la app: el lienzo ocupa la ventana y los instrumentos flotan encima. Arriba, la barra superior
 * (¿dónde estoy?); abajo a la derecha, la barra del lienzo con el minimapa; abajo en el centro, Phantom y el
 * dock. Ajustes y Contexto se abren como ventanas sobre la mesa.
 *
 * Sin harness todavía: los datos salen de `../data` y las acciones de las sesiones las simula la demo
 * (`sessionDemo`, `reviewDemo`). Al conectar el harness, esas llamadas pasan a ser órdenes reales.
 */
import { Button } from '@ds/components/Button';
import { IconButton } from '@ds/components/IconButton';
import type { StatusKey } from '@ds/components/Status';
import { Canvas, type CanvasDetail, type CanvasFreeNode, type CanvasHandle } from '@ds/patterns/canvas';
import { ContextSheet } from '@ds/patterns/context';
import {
  bindCanvasView,
  CanvasBar,
  commandOf,
  CommandProvider,
  Composer,
  Dock,
  MAP_KIND,
  Minimap,
  needsYou,
  Phantom,
  PHANTOM_TARGET,
  SIDEBAR_AGENT_ICON,
  SPACE_COMMANDS,
  TopBar,
  useCanvasMinimap,
  useTranscript,
  useVoice,
  VoiceAura,
  type CanvasTool,
  type CommandHandlers,
  type MapItem,
  type MinimapMeta,
  type PhantomAlert,
  type PhantomGroup,
  type PhantomStep,
  type PhantomTurn,
  type SidebarSession,
  type TranscriptSource,
} from '@ds/patterns/mesa';
import { fileName, ReviewSheet, reviewTotals, type Review, type ReviewComment } from '@ds/patterns/review';
import {
  pendingDecisions,
  railSession,
  sessionAlert,
  sessionAttention,
  sessionSlot,
  SessionNode,
  sessionState,
  type PermissionPart,
  type Session,
  type SessionPart,
  type SessionPresence,
} from '@ds/patterns/session';
import { SettingsWindow, type SettingsFacts, type SettingsValues } from '@ds/patterns/settings';
import { themeStore } from '@ds/theme';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  context,
  defaultWorkspace,
  demoReply,
  mapItems,
  projects,
  providers,
  pushConflictReview,
  reviewDemo,
  sessionDemo,
  sessions,
  settingsDemo,
  spacesOf,
  typographyReview,
  type DemoStep,
} from '../data';
import * as styles from './Mesa.css';

const { answerPermission, answerQuestion, configure, finish, removeQueued, send: sendTo, stop } = sessionDemo;
const { afterChanges, afterResolving, remainingChanges } = reviewDemo;

/** Lo que tapan la barra superior y el centro de mandos: «Ajustar» deja ese aire. */
const FIT_PADDING = 112;
const CLAUDE_MODELS = ['fable', 'opus', 'sonnet', 'haiku'];
/** Ritmo de la demo: cuánto tarda Phantom en pensar y en cada paso, y una sesión en volver o integrarse. */
const THINK_MS = 700;
const STEP_MS = 550;
const FIX_MS = 6000;
const MERGE_MS = 4000;
/** Cuándo se bloquea algo nuevo, para ver el aviso llegar sin preguntar. */
const LIVE_BLOCK_MS = 8000;
const LIVE_PERMISSION: PermissionPart = { type: 'permission', id: 'live-perm', tool: 'Bash', detail: 'npm install react-markdown', reason: 'Instala una dependencia nueva', status: 'pending' };

/** Las revisiones por sesión: la de Claude con su historia y la de Codex que choca con main. */
const REVIEWS: Record<string, Review> = { review: typographyReview, push: pushConflictReview };

const SETTINGS_FACTS: SettingsFacts = {
  providers: settingsDemo.providerInfo,
  engines: settingsDemo.engineOptions,
  skills: settingsDemo.skills,
  verifyJob: null,
  phoneCode: { code: '482 913', url: 'http://phantom.local:7420/emparejar', expiresIn: '4:32' },
  voiceInstalled: true,
  version: { ...settingsDemo.appVersion, electron: window.phantom?.versions.electron ?? settingsDemo.appVersion.electron },
};

/** Ajustes guardados: la apariencia sale del tema actual, que es quien manda. */
function initialSettings(): SettingsValues {
  const { theme, density } = themeStore.get();
  const choice = theme === 'light' || theme === 'dark' ? theme : 'system';
  return { ...settingsDemo.savedSettings, appearance: { ...settingsDemo.savedSettings.appearance, theme: choice, density } };
}

interface ReviewRound extends reviewDemo.ReviewPass {
  review: Review;
  /** Sube con cada vuelta: la hoja empieza de cero con lo que trae la nueva. */
  round: number;
  /** La vuelta que llegó con la hoja abierta: entra al cerrarla. */
  next?: Review;
}
const roundOf = (review: Review, round = 0): ReviewRound => ({ review, round, viewed: review.viewed ?? [], discardedFiles: [], discardedHunks: [] });

let seq = 0;
const uid = (prefix: string) => `${prefix}${++seq}`;

/** Lee el texto dictado: solo este trozo re-renderiza con cada palabra. */
function Heard({ source, children }: { source: TranscriptSource | undefined; children: (transcript: string | undefined) => ReactNode }) {
  const transcript = useTranscript(source);
  return children(source ? transcript : undefined);
}

export function Mesa() {
  const [activeProjectId, setActiveProjectId] = useState(projects[0]!.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>();
  const [tool, setTool] = useState<CanvasTool>('select');
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState(initialSettings);
  const [contextOpen, setContextOpen] = useState(false);
  const [spaceByProject, setSpaceByProject] = useState<Record<string, string>>({});
  const projectSpaces = spacesOf(activeProjectId);
  const activeSpaceId = spaceByProject[activeProjectId] ?? projectSpaces[0]?.id;
  const goToSpace = useCallback((id: string) => setSpaceByProject((all) => ({ ...all, [activeProjectId]: id })), [activeProjectId]);
  const [live, setLive] = useState<Session[]>(() => sessions.allSessions);
  const [presence, setPresence] = useState<Record<string, SessionPresence>>({});
  const [created, setCreated] = useState<MapItem[]>([]);
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const patch = useCallback((id: string, change: (session: Session) => Session) => setLive((all) => all.map((session) => (session.id === id ? change(session) : session))), []);
  const list = useMemo<SidebarSession[]>(() => live.map((session) => railSession(session, activeProjectId)), [live, activeProjectId]);
  const alerts = useMemo<PhantomAlert[]>(() => {
    const all = live.flatMap((session) => sessionAlert(session) ?? []);
    const ordered = [...all.filter((alert) => !snoozed.includes(alert.id)), ...snoozed.flatMap((id) => all.find((alert) => alert.id === id) ?? [])];
    return [...ordered.filter((alert) => alert.notice === 'interrupt'), ...ordered.filter((alert) => alert.notice !== 'interrupt')];
  }, [live, snoozed]);
  const [turns, setTurns] = useState<PhantomTurn[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const composer = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const mesa = useRef<HTMLDivElement>(null);
  const voice = useVoice(mesa);
  const [rounds, setRounds] = useState<Record<string, ReviewRound>>(() => Object.fromEntries(Object.entries(REVIEWS).map(([id, review]) => [id, roundOf(review)])));
  const [reviewing, setReviewing] = useState<{ id: string; origin: DOMRect | null; openAt?: string; readOnly?: { tone: StatusKey; word: string; reason?: string } } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  const reviewingRef = useRef(reviewing);
  reviewingRef.current = reviewing;
  const pendingActions = useRef(new Map<string, () => void>());

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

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

  /* Algo se bloquea mientras trabajas: Phantom lo cuenta sin que preguntes. */
  useEffect(() => {
    const t = window.setTimeout(
      () =>
        patch('working', (session) => ({
          ...session,
          updated: 'ahora',
          messages: session.messages.map((message, index) =>
            index === session.messages.length - 1 && !message.parts.includes(LIVE_PERMISSION) ? { ...message, parts: [...message.parts, LIVE_PERMISSION] } : message,
          ),
        })),
      LIVE_BLOCK_MS,
    );
    return () => window.clearTimeout(t);
  }, [patch]);

  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const pending = useMemo(() => list.filter(needsYou), [list]);
  const selected = list.find((session) => session.id === selectedId);
  const hearsPhantom = voice.listening && !selected;

  const stopSession = (id: string) => patch(id, stop);

  const create = useCallback(
    (kind: MapItem['kind'], title: string) => setCreated((items) => [...items, { id: uid('c'), kind, title, projectId: activeProjectId }]),
    [activeProjectId],
  );
  const newSession = useCallback((title = 'Nueva sesión') => {
    const id = uid('n');
    setLive((all) => [...all, { ...sessions.fresh, id, title }]);
    setPresence((all) => ({ ...all, [id]: 'entering' }));
    setSelectedId(id);
    window.requestAnimationFrame(() => canvas.current?.flyToTask(id));
  }, []);
  const closeSession = (id: string) => setPresence((all) => ({ ...all, [id]: 'leaving' }));
  const removeSession = (id: string) => {
    setLive((all) => all.filter((session) => session.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  };

  const handlers = useMemo<CommandHandlers>(
    () => ({
      'inbox.next': () => {
        const at = pending.findIndex((session) => session.id === selectedId);
        const next = pending[(at + 1) % pending.length];
        if (next) setSelectedId(next.id);
      },
      'palette.open': () => composer.current?.focus(),
      'settings.open': () => setSettingsOpen(true),
      'context.open': () => setContextOpen(true),
      'voice.toggle': voice.toggle,
      'session.new': () => newSession(),
      'session.open': (ctx) => ctx.session && setSelectedId(ctx.session.id),
      'canvas.terminal': () => create('terminal', 'zsh'),
      'canvas.browser': () => create('browser', 'Nueva pestaña'),
      'canvas.note': () => create('note', 'Nota sin título'),
      'tool.select': () => setTool('select'),
      'tool.hand': () => setTool('hand'),
      'tool.comment': () => setTool('comment'),
      'view.minimap': () => setMinimapOpen((open) => !open),
      'help.shortcuts': () => setHelpOpen((open) => !open),
      ...Object.fromEntries(SPACE_COMMANDS.slice(0, projectSpaces.length).map((id, index) => [id, () => goToSpace(projectSpaces[index]!.id)])),
    }),
    [pending, selectedId, newSession, create, voice.toggle, projectSpaces, goToSpace],
  );

  const perform = (step: DemoStep) => {
    if (step.flyTo) canvas.current?.flyToTask(step.flyTo);
    else if (step.command === 'canvas.terminal') create('terminal', step.label);
    else if (step.command === 'canvas.browser') create('browser', step.label);
    else if (step.command === 'canvas.note') create('note', step.label);
    else if (step.command === 'session.new') newSession(step.label);
    else if (step.command === 'settings.open') setSettingsOpen(true);
  };

  const patchStep = (stepId: string, status: PhantomStep['status']) =>
    setTurns((all) => all.map((turn) => (turn.steps?.some((s) => s.id === stepId) ? { ...turn, steps: turn.steps.map((s) => (s.id === stepId ? { ...s, status } : s)) } : turn)));

  const goTo = (sessionId: string) => {
    setSelectedId(sessionId);
    canvas.current?.flyToTask(sessionId);
  };

  /* ---------- Revisar: la hoja nace del nodo y lo que decides vuelve a la sesión ---------- */

  const openReview = (id: string, openAt?: string) => {
    const session = liveRef.current.find((item) => item.id === id);
    const state = session ? sessionState(session) : undefined;
    const decides = state?.kind === 'review' || session?.integration === 'conflict';
    const node = mesa.current?.querySelector(`[data-task-id="${CSS.escape(id)}"]`);
    setSelectedId(id);
    setReviewing({ id, origin: node?.getBoundingClientRect() ?? null, openAt, readOnly: decides || !state ? undefined : { tone: state.tone, word: state.word, reason: state.reason } });
  };

  const flyToReview = (id: string) => {
    setSelectedId(id);
    canvas.current?.flyToTask(id, () => window.requestAnimationFrame(() => openReview(id)));
  };

  const deliver = (id: string, next: Review) =>
    setRounds((all) => {
      const round = all[id];
      if (!round) return all;
      return { ...all, [id]: reviewingRef.current?.id === id ? { ...round, next } : roundOf(next, round.round + 1) };
    });

  const closeReview = () => {
    const id = reviewingRef.current?.id;
    setReviewing(null);
    if (id) setRounds((all) => (all[id]?.next ? { ...all, [id]: roundOf(all[id]!.next!, all[id]!.round + 1) } : all));
  };

  const edits = (review: Review, ids: Iterable<string>): SessionPart[] =>
    [...new Set(ids)].flatMap((id) => {
      const file = review.files.find((item) => item.id === id);
      return file ? [{ type: 'tool', id: uid('t'), name: 'Edit', detail: file.path, status: 'done' } satisfies SessionPart] : [];
    });

  const requestChanges = (id: string, comments: ReviewComment[], message: string) => {
    patch(id, (session) => sendTo(session, message));
    later(FIX_MS, () => {
      const round = roundsRef.current[id];
      if (!round) return;
      const next = afterChanges(round.review, round, comments);
      const files = [...new Set(comments.map((comment) => comment.fileId))].map((fileId) => fileName(next.files.find((file) => file.id === fileId)?.path ?? fileId));
      const said = `Listo: ${comments.length === 1 ? 'atendí tu comentario' : `atendí tus ${comments.length} comentarios`} en ${files.join(', ')}. Te lo dejo para revisar.`;
      patch(id, (session) => ({ ...finish(session, said, edits(next, comments.map((comment) => comment.fileId))), changes: reviewTotals(next) }));
      deliver(id, next);
    });
  };

  const askToResolve = (id: string) => {
    const base = roundsRef.current[id]?.review.base ?? 'main';
    patch(id, (session) => ({ ...sendTo(session, `Resuelve el conflicto con ${base} y vuelve a pasar las pruebas.`), integration: undefined }));
    later(FIX_MS, () => {
      const round = roundsRef.current[id];
      if (!round) return;
      const clashing = round.review.files.filter((file) => file.conflict);
      const next = afterResolving(round.review, round);
      const said = `Resuelto: ${clashing.map((file) => fileName(file.path)).join(', ') || 'la rama'} ya no choca con ${base}. Las pruebas pasan.`;
      patch(id, (session) => ({ ...finish(session, said, edits(round.review, clashing.map((file) => file.id))), integration: 'ready', changes: reviewTotals(next) }));
      deliver(id, next);
    });
  };

  const integrate = (id: string) => {
    patch(id, (session) => ({ ...session, declared: undefined, unseen: false, integration: 'queued', updated: 'ahora' }));
    later(MERGE_MS, () => patch(id, (session) => (session.integration === 'queued' ? { ...session, integration: 'integrated', updated: 'ahora' } : session)));
  };

  const discard = (id: string, target: { fileId: string; hunkId?: string }) => {
    const round = rounds[id];
    if (!round) return;
    const pass: ReviewRound = target.hunkId ? { ...round, discardedHunks: [...round.discardedHunks, target.hunkId] } : { ...round, discardedFiles: [...round.discardedFiles, target.fileId] };
    setRounds((all) => ({ ...all, [id]: pass }));
    patch(id, (session) => ({ ...session, changes: remainingChanges(round.review, pass) }));
  };

  /* ---------- Phantom ---------- */

  const ask = (text: string) => {
    const userId = uid('u');
    setFocusId(userId);
    setBusy(true);
    setTurns((all) => [...all, { id: userId, role: 'user', text }]);
    const working = list.find((session) => session.status === 'working' && session.agent !== 'terminal');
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
        all.some((turn) => turn.id === turnId) ? all.map((turn) => (turn.id === turnId ? { ...turn, text: reply.text } : turn)) : [...all, { id: turnId, role: 'phantom', text: reply.text }],
      );
      setBusy(false);
      setDoing(null);
    });
  };

  const tell = (id: string, text: string) =>
    patch(id, (session) => {
      const [first] = pendingDecisions(session);
      const question = first?.type === 'question' ? first.questions[0] : undefined;
      return first && question ? answerQuestion(session, first.id, { [question.question]: text }) : sendTo(session, text);
    });

  const send = (text: string) => (selected ? tell(selected.id, text) : ask(text));

  const onAlert = (alertId: string) => {
    const alert = alerts.find((item) => item.id === alertId);
    const session = live.find((item) => item.id === alert?.sessionId);
    if (!alert || !session) return;
    const [first] = pendingDecisions(session);
    if (first?.type === 'permission' && !first.danger) return patch(session.id, (current) => answerPermission(current, first.id, 'allow'));
    if (REVIEWS[session.id] && sessionState(session).action?.id === 'review') return flyToReview(session.id);
    goTo(session.id);
  };

  const approve = (stepId: string) => {
    patchStep(stepId, 'running');
    later(STEP_MS, () => {
      pendingActions.current.get(stepId)?.();
      pendingActions.current.delete(stepId);
      patchStep(stepId, 'done');
    });
  };

  /* ---------- El lienzo ---------- */

  const nodes = useMemo<CanvasFreeNode[]>(
    () =>
      live.map((session, index) => ({
        id: session.id,
        ...sessionSlot(index, live.length > 6 ? 4 : 3),
        attention: sessionAttention(session),
        hold: voice.listening && session.id === selectedId,
      })),
    [live, selectedId, voice.listening],
  );
  const renderNode = useCallback(
    (id: string, detail: CanvasDetail, onscreen: boolean) => {
      const session = live.find((item) => item.id === id);
      if (!session) return null;
      const hearing = voice.listening && session.id === selectedId;
      return (
        <Heard source={hearing ? voice.transcript : undefined}>
          {(transcript) => (
            <SessionNode
              session={session}
              detail={detail}
              onscreen={onscreen}
              selected={session.id === selectedId}
              listening={hearing}
              transcript={transcript}
              presence={presence[session.id]}
              onExited={() => removeSession(session.id)}
              models={session.provider === 'claude' ? CLAUDE_MODELS : undefined}
              providers={['claude', 'codex', 'opencode']}
              onClick={() => setSelectedId(session.id)}
              onPermission={(permissionId, decision) => patch(session.id, (current) => answerPermission(current, permissionId, decision))}
              onQuestion={(questionId, answers) => patch(session.id, (current) => answerQuestion(current, questionId, answers))}
              onAction={(action) => {
                if (action === 'allow' || action === 'deny') return patch(session.id, (current) => ({ ...current, terminal: current.terminal && { ...current.terminal, screen: 'working' } }));
                if (action === 'review' && REVIEWS[session.id]) return openReview(session.id);
                if (action === 'resolve' && REVIEWS[session.id] && sessionState(session).kind === 'review') return integrate(session.id);
                if (action === 'close') return patch(session.id, (current) => ({ ...current, chores: undefined }));
                goTo(session.id);
              }}
              onSend={(text) => patch(session.id, (current) => sendTo(current, text))}
              onStop={() => stopSession(session.id)}
              onConfigure={(change) => patch(session.id, (current) => configure(current, change))}
              onQueueRemove={(queuedId) => patch(session.id, (current) => removeQueued(current, queuedId))}
              onOpenChanges={REVIEWS[session.id] ? (path) => openReview(session.id, path) : undefined}
              actions={<IconButton icon="x" size="sm" aria-label={`Cerrar ${session.title}`} onPress={() => closeSession(session.id)} />}
            />
          )}
        </Heard>
      );
    },
    // Sin el texto dictado: cada palabra solo re-renderiza el <Heard> del nodo que escucha.
    [live, selectedId, presence, voice.listening],
  );

  const minimapMeta = useMemo(
    () =>
      new Map<string, MinimapMeta>(
        live.map((session) => [
          session.id,
          {
            kind: 'session',
            tone: projects.find((item) => item.name === session.project?.name)?.ambient ?? project.ambient,
            status: sessionState(session).tone,
            label: session.title,
          },
        ]),
      ),
    [live, project.ambient],
  );
  const minimap = useCanvasMinimap(canvas, minimapMeta);

  const items = [...mapItems, ...created];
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

  /* Guardar la apariencia cambia el tema de verdad: el resto de ajustes vive solo en la demo. */
  const saveSettings = (values: SettingsValues) => {
    setSettings(values);
    themeStore.set({ theme: values.appearance.theme, density: values.appearance.density });
  };

  return (
    <CommandProvider handlers={handlers}>
      <div ref={mesa} className={styles.mesa} data-ambient={project.ambient} data-material="satin" data-satin="neutral" data-listening={voice.listening ? 'border' : undefined}>
        <Canvas
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          onZoomChange={setZoom}
          workspace={{ ...defaultWorkspace, name: project.name, branch: project.branch }}
          nodes={nodes}
          renderNode={renderNode}
          fitPadding={FIT_PADDING}
          defaultCamera="fit-width"
          tool={tool}
          emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
        />
        <VoiceAura variant="border" active={voice.listening && !selected} />
        <TopBar
          className={styles.top}
          projects={projects}
          activeProjectId={activeProjectId}
          onProjectChange={setActiveProjectId}
          onOpenFolder={() => {}}
          zoom={zoom}
          onViewAction={bindCanvasView(canvas)}
          spaces={projectSpaces}
          activeSpaceId={activeSpaceId}
          onSpaceChange={goToSpace}
        />
        <CanvasBar
          className={styles.tools}
          tool={tool}
          minimap={<Minimap {...minimap} name={projectSpaces.find((space) => space.id === activeSpaceId)?.name ?? project.name} />}
          minimapOpen={minimapOpen}
          helpOpen={helpOpen}
          onHelpOpenChange={setHelpOpen}
        />
        <div className={styles.command}>
          <Phantom
            onVoice={voice.toggle}
            listening={hearsPhantom}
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
            onSnooze={(id) => setSnoozed((all) => [...all.filter((item) => item !== id), id])}
            onDismiss={() => setFocusId(null)}
            onApprove={approve}
            onReject={(stepId) => patchStep(stepId, 'rejected')}
            onReveal={(stepId) => pendingActions.current.get(`reveal:${stepId}`)?.()}
            composer={
              <Heard source={hearsPhantom ? voice.transcript : undefined}>
                {(transcript) => (
                  <Composer
                    inputRef={composer}
                    busy={busy}
                    onSend={send}
                    listening={hearsPhantom}
                    transcript={transcript}
                    target={selected ? { label: selected.title, icon: SIDEBAR_AGENT_ICON[selected.agent] } : PHANTOM_TARGET}
                    onClearTarget={selected ? () => setSelectedId(null) : undefined}
                  />
                )}
              </Heard>
            }
          />
          <Dock />
        </div>
        {live.map((session) => {
          const round = rounds[session.id];
          if (!round) return null;
          const open = reviewing?.id === session.id;
          return (
            <ReviewSheet
              key={`${session.id}-${round.round}`}
              review={round.review}
              isOpen={open}
              origin={open ? reviewing.origin : null}
              openAt={open ? reviewing.openAt : undefined}
              readOnly={open ? reviewing.readOnly : undefined}
              onClose={closeReview}
              onRequestChanges={(comments, message) => requestChanges(session.id, comments, message)}
              onAskToResolve={() => askToResolve(session.id)}
              onIntegrate={() => integrate(session.id)}
              onDiscard={(target) => discard(session.id, target)}
              onViewedChange={(viewed) => setRounds((all) => (all[session.id] ? { ...all, [session.id]: { ...all[session.id]!, viewed } } : all))}
            />
          );
        })}
        <SettingsWindow isOpen={settingsOpen} onOpenChange={setSettingsOpen} values={settings} facts={SETTINGS_FACTS} onSave={saveSettings} />
        <ContextSheet
          data={context}
          isOpen={contextOpen}
          onClose={() => setContextOpen(false)}
          onOpenAgentSettings={() => {
            setContextOpen(false);
            setSettingsOpen(true);
          }}
        />
      </div>
    </CommandProvider>
  );
}

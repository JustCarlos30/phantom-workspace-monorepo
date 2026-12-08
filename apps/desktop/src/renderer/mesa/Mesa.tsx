/**
 * La mesa de la app: el lienzo ocupa la ventana y los instrumentos flotan encima. Arriba, la barra superior
 * (¿dónde estoy?); abajo a la derecha, la barra del lienzo con el minimapa; abajo en el centro, Phantom y el
 * dock. Ajustes y Contexto se abren como ventanas sobre la mesa.
 *
 * Los datos y las órdenes pasan por un `MesaSource` (`../data`), real en Electron y demo en Storybook.
 * Aquí vive el estado de la vista: selección, hojas abiertas, turnos de
 * Phantom, lo que llevas visto en cada revisión.
 */
import { Button } from '@ds/components/Button';
import { IconButton } from '@ds/components/IconButton';
import { Notice } from '@ds/components/Notice';
import type { StatusKey } from '@ds/components/Status';
import { Canvas, type CanvasDetail, type CanvasFreeNode, type CanvasHandle, type CanvasTask } from '@ds/patterns/canvas';
import {
  bindCanvasView,
  CanvasBar,
  commandOf,
  CommandProvider,
  Composer,
  Dock,
  Minimap,
  needsYou,
  Phantom,
  providerLine,
  PHANTOM_TARGET,
  MAP_KIND,
  type PaletteItem,
  SessionRail,
  sessionRailOcclusion,
  SIDEBAR_AGENT_ICON,
  SPACE_COMMANDS,
  TopBar,
  useCanvasMinimap,
  useTranscript,
  useVoice,
  VoiceAura,
  type CanvasTool,
  type CommandHandlers,
  type MinimapMeta,
  type PhantomAlert,
  type PhantomStep,
  type PhantomTurn,
  type RailBlock,
  type SidebarSession,
  type SidebarProject,
  type TranscriptSource,
} from '@ds/patterns/mesa';
import { ReviewSheet, type Review, type ReviewComment } from '@ds/patterns/review';
import {
  pendingDecisions,
  railSession,
  sessionAlert,
  sessionAttention,
  sessionSlot,
  SessionNode,
  sessionState,
  type Session,
  type SessionPresence,
} from '@ds/patterns/session';
import { SettingsWindow } from '@ds/patterns/settings';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGlobalDictation } from './dictation/useGlobalDictation';
import { paletteItems, placeOf } from './palette';
import { STATUS_WORD as TASK_STATUS_WORD } from '@ds/patterns/task/model';
import { createMesaSource, createVoiceEngine, harnessLine, type HarnessStatus, type MesaSink, type PhantomPlanStep, type PhantomReplySink, type ReviewPass } from '../data';
import * as styles from './Mesa.css';
import type { CanvasObjectDocument } from '../../shared/canvas-objects';
import type { CanvasCommentDocument } from '../../shared/canvas-comments';
import { useCanvasDesk } from './canvas/useCanvasDesk';
import type { HostStatus } from '../../shared/workspace';
import { useCanvasObjects } from './objects/useCanvasObjects';
import { AgentPagesLayer } from './agent-browser/AgentPages';
import { RenameDialog, type RenameTarget } from './RenameDialog';
import { EnvironmentPanel } from './sheets/EnvironmentPanel';
import { HistoryPanel } from './sheets/HistoryPanel';
import { TaskInspector } from './TaskInspector';
import { ContextInspector } from './ContextInspector';
import { useTerminals } from './terminal/useTerminals';
import { useSetups } from './setup/useSetups';
import { useCoordinatorDesk } from './useCoordinatorDesk';
import { createCells } from './cells';
import { sameList, shallowEqual, useStable } from './stable';
import { useHostStart, useShellNavigation } from './shell';
import { useLayout } from './useLayout';
import { useOcclusion } from './useOcclusion';
import { useCloseGuard } from './session/useCloseGuard';
import { useSettingsDesk } from './settings/useSettingsDesk';
import { useSessionDesk } from './session/useSessionDesk';

/** La fuente de datos de la app: una sola, viva mientras la ventana. */
const data = createMesaSource();

/** Secciones de la barra abiertas al montar: también «En reposo» (una mesa sin nada urgente no parece vacía) y «En el mapa» (los objetos del lienzo). */
const RAIL_OPEN: RailBlock[] = ['attention', 'working', 'rest', 'map'];
/** El motor de voz: el local del main en Electron; sin puente, el reconocimiento del navegador. */
const voiceEngine = createVoiceEngine();

/** Lo que tapan la barra superior y el centro de mandos: «Ajustar» deja ese aire. */
const FIT_PADDING = 112;

/** Al abrir, la vista va a lo que te necesita (las sesiones con aviso), a un zoom que se lea. */
const FOCUS = { nodes: data.sessions.filter((session) => sessionAlert(session)).map((session) => session.id) };

interface ReviewRound extends ReviewPass {
  review: Review;
  /** Sube con cada vuelta: la hoja empieza de cero con lo que trae la nueva. */
  round: number;
  /** La vuelta que llegó con la hoja abierta: entra al cerrarla. */
  next?: Review;
  /** Ya no hay cambios que revisar y la hoja sigue abierta: la vuelta se retira al cerrarla. */
  gone?: boolean;
}
const roundOf = (review: Review, round = 0): ReviewRound => ({ review, round, viewed: review.viewed ?? [], discardedFiles: [], discardedHunks: [] });

const sameNodes = sameList<CanvasFreeNode>(shallowEqual);

let seq = 0;
const uid = (prefix: string) => `${prefix}${++seq}`;

/** Lee el texto dictado: solo este trozo re-renderiza con cada palabra. */
function Heard({ source, children }: { source: TranscriptSource | undefined; children: (transcript: string | undefined) => ReactNode }) {
  const transcript = useTranscript(source);
  return children(source ? transcript : undefined);
}

export function Mesa() {
  const [projects, setProjects] = useState(data.projects);
  const [activeProjectId, setActiveProjectId] = useState(data.projects[0]?.id ?? '');
  const [host, setHost] = useState<HostStatus>();
  /* Uso de proveedores: en el host lo da el harness (puede no haber dato); la demo trae el suyo. */
  const [providers, setProviders] = useState(data.providers);
  const [models, setModels] = useState(data.models);
  const [error, setError] = useState<string>();
  const fail = useCallback((error: unknown) => setError(error instanceof Error ? error.message : String(error)), []);
  const act = useCallback((work: Promise<unknown>) => { void work.catch(fail); }, [fail]);
  const [taskId, setTaskId] = useState<string | null>(null);
  const closeTask = useCallback(() => setTaskId(null), []);
  const [taskReview, setTaskReview] = useState<Review>();
  const projectIdRef = useRef('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingSessionFocus, setPendingSessionFocus] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>();
  const [tool, setTool] = useState<CanvasTool>('select');
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  /* Ajustes: lectura, guardado y atajos reasignados viven en `./settings`. */
  const settings = useSettingsDesk(data, providers, fail);
  const [contextOpen, setContextOpen] = useState(false);
  const closeContext = useCallback(() => setContextOpen(false), []);
  /* Hojas de la barra superior: Entorno (Docker del host) e Historial (Git del proyecto). */
  const [sheet, setSheet] = useState<'environment' | 'history' | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);
  /* Tareas del lienzo y conexión con el harness: las cambia la fuente (foto inicial y actividad en vivo). */
  const [tasks, setTasks] = useState<CanvasTask[]>(() => data.workspace.tasks);
  const [harness, setHarness] = useState<HarnessStatus | undefined>(data.harness);
  const [live, setLive] = useState<Session[]>(() => data.sessions);
  const [presence, setPresence] = useState<Record<string, SessionPresence>>({});
  /* Objetos del lienzo (notas, imágenes, navegadores, grupos): los guarda la fuente; la lógica vive en `./objects`. */
  const [objectDocs, setObjectDocs] = useState<readonly CanvasObjectDocument[]>([]);
  const [commentDocs, setCommentDocs] = useState<readonly CanvasCommentDocument[]>([]);
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const patch = useCallback((id: string, change: (session: Session) => Session) => setLive((all) => all.map((session) => (session.id === id ? change(session) : session))), []);
  /* La sesión completa (menú, cola, borradores, árbol, archivadas): la lógica vive en `./session`. */
  const sessionDesk = useSessionDesk({ source: data, live, act, fail, watchingEpoch: settings.isOpen });
  const list = useMemo<SidebarSession[]>(() => live.map((session) => railSession(session, activeProjectId)), [live, activeProjectId]);
  const alerts = useMemo<PhantomAlert[]>(() => {
    /* Una sesión sin vigilar no avisa; su estado sigue a la vista en el nodo y en la barra. */
    const all = live.flatMap((session) => (sessionDesk.muted.includes(session.id) ? [] : sessionAlert(session) ?? []));
    const ordered = [...all.filter((alert) => !snoozed.includes(alert.id)), ...snoozed.flatMap((id) => all.find((alert) => alert.id === id) ?? [])];
    return [...ordered.filter((alert) => alert.notice === 'interrupt'), ...ordered.filter((alert) => alert.notice !== 'interrupt')];
  }, [live, snoozed, sessionDesk.muted]);
  const [turns, setTurns] = useState<PhantomTurn[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  /* Posiciones, cámara, espacios y proyectos: los guarda el host; la lógica vive en `./useLayout`. */
  /* La caja con la que llega una terminal, mientras la foto del layout aún no la trae. */
  const terminalPlace = useCallback((id: string) => data.terminals?.documents().find((item) => item.id === id)?.place ?? undefined, []);
  const layout = useLayout({ source: data.layout, placeHint: terminalPlace, demoSpaces: data.spacesOf(activeProjectId), projectId: activeProjectId, project: projects.find((item) => item.id === activeProjectId), sessions: live, objects: objectDocs, canvas, createSession: (title, place) => data.createSession(title, place), fail });
  const { spaces: projectSpaces, activeSpaceId, goToSpace } = layout;
  const [renaming, setRenaming] = useState<RenameTarget>();
  const composer = useRef<HTMLTextAreaElement>(null);
  const mesa = useRef<HTMLDivElement>(null);
  /* Lo que tapan la barra superior y el centro de mandos: volar a un nodo lo deja en lo que queda libre. */
  const topBar = useRef<HTMLElement>(null);
  const commandCenter = useRef<HTMLDivElement>(null);
  const occlusion = useOcclusion(mesa, topBar, commandCenter);
  const microphone = useVoice(mesa, undefined, voiceEngine);
  /* Ctrl+Shift+M dicta al campo con foco con el mismo micrófono; mientras dura, la isla y la sesión no lo toman como suyo. */
  const dictation = useGlobalDictation(microphone, fail);
  const voice = useMemo(() => dictation.active ? { ...microphone, listening: false, transcribing: false } : microphone, [dictation.active, microphone]);
  /* El campo sigue al dictado mientras se escucha y hasta que el motor entrega el texto definitivo. */
  const dictating = voice.listening || voice.transcribing;
  /* El destino queda fijado cuando empieza el dictado (la sesión elegida o la isla): cambiar de selección a mitad no lo pasa a otro campo. */
  const dictationOwner = useRef<string | null>(null), wasDictating = useRef(false);
  if (dictating && !wasDictating.current) dictationOwner.current = selectedId ?? null;
  wasDictating.current = dictating;
  /* Sin motor, sin micrófono o con el motor caído: se dice, no se finge que se escucha. */
  useEffect(() => { if (voice.problem) fail(new Error(voice.problem)); }, [voice.problem, fail]);
  const [rounds, setRounds] = useState<Record<string, ReviewRound>>(() => Object.fromEntries(Object.entries(data.reviews).map(([id, review]) => [id, roundOf(review)])));
  const [reviewing, setReviewing] = useState<{ id: string; origin: DOMRect | null; openAt?: string; readOnly?: { tone: StatusKey; word: string; reason?: string } } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  const reviewingRef = useRef(reviewing);
  reviewingRef.current = reviewing;
  const pendingActions = useRef(new Map<string, () => void>());
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;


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

  /* La fuente cuenta lo que pasa (eventos del host o de la demo) y pregunta por la revisión vigente. */
  useEffect(() => {
    const sink: MesaSink = {
      patchSession: patch,
      deliverReview: (id, next) => deliver(id, next),
      dropReview: (id) => dropReview(id),
      reviewOf: (id) => {
        const round = roundsRef.current[id];
        return round ? { review: round.review, pass: round } : undefined;
      },
      tasks: setTasks,
      harness: setHarness,
      providers: next => setProviders(next ?? []),
      objects: setObjectDocs,
      comments: setCommentDocs,
      layout: layout.accept,
      sessionsView: sessionDesk.sink,
      workspace: (project, sessions, status, models) => {
        setHost(status); setLive(sessions); setModels(models);
        setProjects(project ? [{ id: project.id, name: project.name, branch: project.branch, ambient: 'blue' }] : []);
        if (projectIdRef.current !== (project?.id ?? '')) {
          projectIdRef.current = project?.id ?? ''; setActiveProjectId(project?.id ?? ''); setSelectedId(null); setPendingSessionFocus(null); setTaskId(null); setTaskReview(undefined);
        }
      },
    };
    return data.connect(sink);
  }, [patch]);

  const project: SidebarProject = projects.find((item) => item.id === activeProjectId) ?? projects[0] ?? { id: '', name: 'Sin proyecto', branch: '', ambient: 'blue' };
  const pending = useMemo(() => list.filter(needsYou), [list]);
  const selected = list.find((session) => session.id === selectedId);
  const hearsPhantom = dictating && dictationOwner.current === null;
  /* Al terminar un dictado a Phantom, el campo toma el foco: Enter envía lo dicho. */
  useEffect(() => { if (!dictating && dictationOwner.current === null && voice.transcript.get()) composer.current?.focus(); }, [dictating]);

  const stopSession = (id: string) => act(data.stop(id));

  const openSession = useCallback(async (title: string, at?: { x: number; y: number }) => {
    const session = await layout.createSession(title, at);
    setLive((all) => all.some(item => item.id === session.id) ? all : [...all, session]);
    setPresence((all) => ({ ...all, [session.id]: 'entering' })); setSelectedId(session.id);
    setPendingSessionFocus(session.id);
    return session;
  }, [layout.createSession]);
  const newSession = useCallback((title = 'Nueva sesión') => { act(openSession(title)); }, [act, openSession]);
  /* Cerrar pregunta antes si la sesión deja copia y rama en disco (`./session/useCloseGuard`). */
  const closeGuard = useCloseGuard({
    check: data.closeCheck,
    close: (id) => data.closeSession!(id),
    titleOf: (id) => liveRef.current.find((session) => session.id === id)?.title ?? 'la sesión',
    review: (id) => (data.loadReview && liveRef.current.find((session) => session.id === id)?.provider !== 'terminal' ? () => act(data.loadReview!(id).then((found) => { if (found) flyToReview(id); })) : undefined),
  });
  const closeSession = (id: string) => data.closeSession ? act(closeGuard.request(id)) : setPresence((all) => ({ ...all, [id]: 'leaving' }));
  const closeSessionRef = useRef(closeSession);
  closeSessionRef.current = closeSession;
  const removeTerminal = useCallback((id: string) => closeSessionRef.current(id), []);
  const removeSession = (id: string) => {
    setLive((all) => all.filter((session) => session.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  };

  const sessionNodesNow = useMemo<CanvasFreeNode[]>(
    () =>
      layout.sessions.map((session, index) => ({
        id: session.id,
        /* La caja real del host; en la demo (sin layout guardado), la rejilla. */
        ...(layout.boxes.get(session.id) ?? sessionSlot(index, layout.sessions.length > 6 ? 4 : 3)),
        attention: sessionAttention(session),
        hold: voice.listening && session.id === dictationOwner.current,
      })),
    [layout.sessions, layout.boxes, selectedId, voice.listening],
  );
  /* Rendimiento: las mismas cajas y avisos son la misma lista (`./stable`); el lienzo no recalcula por una foto que solo trae texto. */
  const sessionNodes = useStable(sessionNodesNow, sameNodes);
  /* Volar a un nodo; si es una sesión de otro espacio, primero se cambia a él y se vuela cuando su nodo existe. */
  const flyTo = useCallback((id: string) => {
    if (live.some((session) => session.id === id) && !layout.sessions.some((session) => session.id === id)) { layout.reveal(id); setPendingSessionFocus(id); }
    else canvas.current?.flyToTask(id);
  }, [live, layout.sessions, layout.reveal]);
  const goToSession = useCallback((id: string) => { setSelectedId(id); flyTo(id); }, [flyTo]);
  const sendTo = useCallback((id: string, text: string) => data.send(id, text), []);
  const objects = useCanvasObjects({ source: data.objects, docs: layout.objects, sessions: live, sessionNodes, canvas, projectId: activeProjectId, spaceId: activeSpaceId, send: sendTo, goToSession, fail, ...(layout.real ? { plane: true, moveSessions: layout.moveSessions } : {}) });
  const sessionTitles = useMemo(() => Object.fromEntries(live.map((session) => [session.id, session.title])), [live]);
  const nodes = useStable(useMemo(() => [...sessionNodes, ...objects.nodes], [sessionNodes, objects.nodes]), sameNodes);
  /* Terminales (PTY del host): su comando y su nodo viven en `./terminal`. */
  const terminalCreated = useCallback((session: Session) => {
    setLive((all) => all.some(item => item.id === session.id) ? all : [...all, session]);
    setSelectedId(session.id); setPendingSessionFocus(session.id);
  }, []);
  /* Banda de preparación de la copia de trabajo (worktree e instalación): vive en `./setup`. */
  const setups = useSetups({ source: data.setups, fail });
  const terminals = useTerminals({ source: data.terminals, spot: layout.spot, band: setups.band, onCreated: terminalCreated, onSelect: setSelectedId, onOpen: goToSession, onRemove: removeTerminal, fail });
  /* Selección múltiple, menú contextual, comentarios y espacios: la lógica vive en `./canvas` y `./comments`. */
  const resetTool = useCallback(() => setTool('select'), []);
  const canvasDesk = useCanvasDesk({ canvas, layout, objects, sessions: live, nodes, comments: data.comments, commentDocs, paste: data.objects?.paste, canCreate: data.objects !== undefined, resetTool, newSession: (at) => act(openSession('Nueva sesión', at)), newTerminal: terminals.handlers['canvas.terminal'] ? () => terminals.handlers['canvas.terminal']!({}) : undefined, closeSession, fail });

  const handlers = useMemo<CommandHandlers>(
    () => ({
      'inbox.next': () => {
        const at = pending.findIndex((session) => session.id === selectedId);
        const next = pending[(at + 1) % pending.length];
        if (next) setSelectedId(next.id);
      },
      'palette.open': () => composer.current?.focus(),
      'settings.open': settings.open,
      'context.open': () => setContextOpen(true),
      /* Sin fuente (la demo) no hay manejador: la barra superior no ofrece la hoja. */
      ...(data.environment ? { 'environment.open': () => setSheet('environment') } : {}),
      ...(data.history ? { 'history.open': () => setSheet('history') } : {}),
      'voice.toggle': voice.toggle,
      'session.new': () => newSession(),
       'session.open': (ctx) => ctx.session && setSelectedId(ctx.session.id),
       'session.close': (ctx) => ctx.session && closeSession(ctx.session.id),
      'session.stop': (ctx) => ctx.session && act(data.stop(ctx.session.id)),
      /* Nota, navegador y grupo: de los objetos. La terminal, de `./terminal`; sin PTY detrás el dock no la ofrece. */
      ...objects.handlers,
      ...sessionDesk.handlers,
      ...terminals.handlers,
      'tool.select': () => setTool('select'),
      'tool.hand': () => setTool('hand'),
      /* Sin dónde guardarlos (la demo) no hay manejador: la barra no ofrece la herramienta. */
      ...(canvasDesk.canComment ? { 'tool.comment': () => setTool('comment') } : {}),
      'view.minimap': () => setMinimapOpen((open) => !open),
      'help.shortcuts': () => setHelpOpen((open) => !open),
      ...Object.fromEntries(SPACE_COMMANDS.slice(0, projectSpaces.length).map((id, index) => [id, () => goToSpace(projectSpaces[index]!.id)])),
    }),
    [pending, selectedId, newSession, objects.handlers, sessionDesk.handlers, terminals.handlers, voice.toggle, projectSpaces, goToSpace, settings.open, canvasDesk.canComment],
  );

  const perform = (step: PhantomPlanStep) => {
    if (step.flyTo) canvas.current?.flyToTask(step.flyTo);
    else if (step.command === 'canvas.browser') objects.create('browser', step.label);
    else if (step.command === 'canvas.note') objects.create('note', step.label);
    else if (step.command === 'session.new') newSession(step.label);
    else if (step.command === 'settings.open') settings.open();
  };

  const patchStep = (stepId: string, status: PhantomStep['status']) =>
    setTurns((all) => all.map((turn) => (turn.steps?.some((s) => s.id === stepId) ? { ...turn, steps: turn.steps.map((s) => (s.id === stepId ? { ...s, status } : s)) } : turn)));

  /* Un paso con acción propia (una orden de mesa del coordinador): se hace de verdad y, si falla, se ve. */
  const runStep = (stepId: string, run: () => Promise<void>) => {
    patchStep(stepId, 'running');
    void run().then(() => patchStep(stepId, 'done'), (error: unknown) => { patchStep(stepId, 'error'); fail(error); });
  };

  const goTo = goToSession;

  /* ---------- Revisar: la hoja nace del nodo y lo que decides vuelve a la sesión ---------- */

  const openReview = (id: string, openAt?: string) => {
    const session = liveRef.current.find((item) => item.id === id);
    const state = session ? sessionState(session) : undefined;
    /* Decides mientras espera tu revisión, dejó cambios sin registrar o su rama no entró (conflicto, pruebas, rechazo). */
    const decides = state?.kind === 'review' || state?.kind === 'pending-close' || ['conflict', 'failed', 'rejected'].includes(session?.integration ?? '');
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
      /* La primera revisión de una sesión (la fuente real las descubre sobre la marcha) abre su vuelta. */
      if (!round) return { ...all, [id]: roundOf(next) };
      return { ...all, [id]: reviewingRef.current?.id === id ? { ...round, next, gone: false } : roundOf(next, round.round + 1) };
    });

  const dropReview = (id: string) =>
    setRounds((all) => {
      const round = all[id];
      if (!round) return all;
      if (reviewingRef.current?.id === id) return { ...all, [id]: { ...round, next: undefined, gone: true } };
      const { [id]: _gone, ...rest } = all;
      return rest;
    });

  const closeReview = () => {
    const id = reviewingRef.current?.id;
    setReviewing(null);
    if (id) setRounds((all) => {
      const round = all[id];
      if (round?.gone) { const { [id]: _gone, ...rest } = all; return rest; }
      return round?.next ? { ...all, [id]: roundOf(round.next, round.round + 1) } : all;
    });
  };

  /* Con el host cada decisión es una orden real que puede fallar: el motivo sale en el aviso de la mesa. */
  /* Si la orden falla, la hoja abierta ya pintó «enviado», «en cola» o «descartado»: se monta de nuevo para que no lo afirme. */
  const decide = (id: string, work: () => void | Promise<void>) =>
    act(Promise.resolve().then(work).catch((error: unknown) => {
      setRounds((all) => (all[id] ? { ...all, [id]: { ...all[id]!, review: { ...all[id]!.review, viewed: [...all[id]!.viewed] }, discardedFiles: [], discardedHunks: [], round: all[id]!.round + 1 } } : all));
      throw error;
    }));
  const requestChanges = (id: string, comments: ReviewComment[], message: string) => decide(id, () => data.requestChanges(id, comments, message));
  const askToResolve = (id: string) => decide(id, () => data.askToResolve(id));
  const integrate = (id: string) => decide(id, () => data.integrate(id));
  const closeChores = (id: string) => (data.closeChores ? act(data.closeChores(id)) : patch(id, (current) => ({ ...current, chores: undefined })));

  const discard = (id: string, target: { fileId: string; hunkId?: string }) => {
    const round = rounds[id];
    if (!round) return;
    const pass: ReviewRound = target.hunkId ? { ...round, discardedHunks: [...round.discardedHunks, target.hunkId] } : { ...round, discardedFiles: [...round.discardedFiles, target.fileId] };
    setRounds((all) => ({ ...all, [id]: pass }));
    decide(id, () => data.discard(id, round.review, pass, target));
  };

  /* ---------- Phantom ---------- */

  const ask = (text: string) => {
    const userId = uid('u');
    setFocusId(userId);
    setBusy(true);
    setTurns((all) => [...all, { id: userId, role: 'user', text }]);
    const working = list.find((session) => session.status === 'working' && session.agent !== 'terminal');
    const turnId = uid('p');
    const views: PhantomStep[] = [];
    const plan: PhantomPlanStep[] = [];

    const reply: PhantomReplySink = {
      open: () => setTurns((all) => [...all, { id: turnId, role: 'phantom', steps: [] }]),
      step: (index, step) => {
        const view: PhantomStep = {
          id: uid('s'),
          command: step.command,
          icon: step.flyTo ? 'eye' : undefined,
          label: step.label,
          status: 'running',
          revealable: step.flyTo != null,
        };
        views[index] = view;
        plan[index] = step;
        if (step.flyTo) pendingActions.current.set(`reveal:${view.id}`, () => canvas.current?.flyToTask(step.flyTo!));
        setDoing(`${step.command ? commandOf(step.command).label : 'Yendo a'} · ${step.label}`);
        setTurns((all) => all.map((turn) => (turn.id === turnId ? { ...turn, steps: [...(turn.steps ?? []), view] } : turn)));
      },
      settle: (index, outcome) => {
        const view = views[index];
        const step = plan[index];
        if (!view || !step) return;
        if (outcome === 'error') patchStep(view.id, 'error');
        else if (outcome === 'approval') {
          pendingActions.current.set(view.id, step.run ? () => runStep(view.id, step.run!) : () => working && stopSession(working.id));
          if (step.reject) pendingActions.current.set(`reject:${view.id}`, step.reject);
          patchStep(view.id, 'approval');
        } else if (step.run) runStep(view.id, step.run);
        else {
          perform(step);
          patchStep(view.id, 'done');
        }
      },
      close: (said) => {
        setTurns((all) =>
          all.some((turn) => turn.id === turnId) ? all.map((turn) => (turn.id === turnId ? { ...turn, text: said } : turn)) : [...all, { id: turnId, role: 'phantom', text: said }],
        );
        setBusy(false);
        setDoing(null);
      },
    };
    data.ask(text, working, reply);
  };

  const tell = (id: string, text: string) => {
      const session = liveRef.current.find(item => item.id === id);
      if (!session) return;
      const [first] = pendingDecisions(session);
      const question = first?.type === 'question' ? first.questions[0] : undefined;
      act(first && question ? data.answerQuestion(id, first.id, { [question.question]: text }) : data.send(id, text));
    };

  // La barra es del coordinador, no de una sesión: sin sesión seleccionada no crea ninguna (ADR 0008).
  const send = (text: string) => (selected ? tell(selected.id, text) : ask(text));

  const onAlert = (alertId: string) => {
    if (desk.onAlert(alertId)) return;
    const alert = alerts.find((item) => item.id === alertId);
    const session = live.find((item) => item.id === alert?.sessionId);
    if (!alert || !session) return;
    const [first] = pendingDecisions(session);
    if (first?.type === 'permission' && !first.danger) return act(data.answerPermission(session.id, first.id, 'allow'));
    if (roundsRef.current[session.id] && sessionState(session).action?.id === 'review') return flyToReview(session.id);
    goTo(session.id);
  };

  const onAlertChoice = (alertId: string, choice: string) => {
    if (desk.onAlertChoice(alertId, choice)) return;
    const alert = alerts.find((item) => item.id === alertId);
    const session = live.find((item) => item.id === alert?.sessionId);
    const [first] = session ? pendingDecisions(session) : [];
    if (!session || first?.type !== 'permission' || (choice !== 'always' && choice !== 'deny')) return;
    if (choice === 'always' && first.danger) return;
    act(data.answerPermission(session.id, first.id, choice));
  };

  const approve = (stepId: string) => {
    patchStep(stepId, 'running');
    data.approveStep(() => {
      const action = pendingActions.current.get(stepId);
      pendingActions.current.delete(stepId);
      /* Sin acción no hay nada que dar por hecho; la de una orden de mesa marca su propio final. */
      if (!action) return patchStep(stepId, 'error');
      patchStep(stepId, 'done');
      action();
    });
  };

  /* ---------- El coordinador: órdenes de mesa y avisos de todos los proyectos (lógica en ../coordinator) ---------- */

  const desk = useCoordinatorDesk(data.desk, {
    state: () => ({
      project: project.id ? { id: project.id, name: project.name, branch: project.branch } : null,
      sessions: liveRef.current.map((session) => ({ id: session.id, title: session.title, agent: session.provider, state: sessionState(session).word })),
      tasks: tasksRef.current.map((task) => ({ id: task.id, goal: task.goal, status: task.status })),
      spaces: projectSpaces.map((space, index) => ({ index: index + 1, name: space.name })),
    }),
    fit: () => canvas.current?.fit(),
    flyTo,
    openSession: goTo,
    newSession: openSession,
    openTask: setTaskId,
    openReview: async (id) => {
      if (roundsRef.current[id]) return flyToReview(id);
      if (data.loadReview && liveRef.current.some((session) => session.id === id)) {
        if (await data.loadReview(id)) return flyToReview(id);
        throw new Error('Esa sesión no tiene cambios que revisar');
      }
      if (!data.reviewTask || !tasksRef.current.some((task) => task.id === id)) throw new Error('La revisión de esa sesión aún no está conectada');
      setTaskReview(await data.reviewTask(id));
    },
    goToSpace: (index) => { const space = projectSpaces[index - 1]; if (space) goToSpace(space.id); },
    switchProject: (id) => data.desk!.openProject(id),
    sendTo: (id, text) => data.send(id, text),
    stopSession: (id) => data.stop(id),
    closeSession: async (id) => {
      if (!data.closeSession) throw new Error('Cerrar sesiones no está conectado');
      if (!(await closeGuard.request(id))) throw new Error('No se cerró: tiene cambios sin incorporar y se decidió conservarla');
    },
  }, { activeProjectId, liveIds: live.map((session) => session.id) }, act);
  /* Al abrir la app o cambiar de proyecto, la isla enseña lo que el host guarda de ese hilo. */
  useEffect(() => { if (desk.history) { setTurns(desk.history.turns); setFocusId(null); } }, [desk.history]);
  useShellNavigation(desk.onAlert);
  const hostStart = useHostStart(host?.state === 'off', fail);
  const allAlerts = useMemo(() => {
    const watchedAlerts = desk.alerts.filter((alert) => !sessionDesk.muted.includes(alert.sessionId));
    const merged = [...alerts, ...watchedAlerts.filter((alert) => !snoozed.includes(alert.id)), ...watchedAlerts.filter((alert) => snoozed.includes(alert.id))];
    return [...merged.filter((alert) => alert.notice === 'interrupt'), ...merged.filter((alert) => alert.notice !== 'interrupt')];
  }, [alerts, desk.alerts, snoozed, sessionDesk.muted]);

  /* ---------- El lienzo ---------- */

  // La identidad llega por RPC: enfocar solo después de que el nodo exista en el layout del Canvas.
  useLayoutEffect(() => {
    if (pendingSessionFocus && nodes.some(node => node.id === pendingSessionFocus) && canvas.current) {
      canvas.current.flyToTask(pendingSessionFocus); setPendingSessionFocus(null);
    }
  }, [pendingSessionFocus, nodes]);
  /* Rendimiento: el nodo de una sesión que no cambió se reutiliza (`./cells`). Lo que su pintado lea y pueda cambiar va en la lista. */
  const [cells] = useState(createCells);
  useEffect(() => cells.keep(new Set(live.map((session) => session.id))), [cells, live]);
  const renderNode = useCallback(
    (id: string, detail: CanvasDetail, onscreen: boolean) => {
      const session = live.find((item) => item.id === id);
      if (!session) return objects.render(id, detail, onscreen) ?? null;
      const terminal = terminals.render(session, detail, onscreen, session.id === selectedId);
      if (terminal !== undefined) return layout.frame(session, terminal);
      return cells(id, [session, detail, onscreen, session.id === selectedId, dictating && session.id === dictationOwner.current, presence[session.id], models[session.provider], Boolean(rounds[session.id]), voice.transcript, voice.toggle, objects.sessionProps, layout.frame, sessionDesk.nodeProps, sessionDesk.menu, setups.band], () => {
      const hearing = dictating && session.id === dictationOwner.current;
      return layout.frame(session,
        <Heard source={hearing ? voice.transcript : undefined}>
          {(transcript) => (
            <SessionNode
              {...objects.sessionProps(session)}
              detail={detail}
              onscreen={onscreen}
              selected={session.id === selectedId}
              listening={hearing}
              onVoice={() => { setSelectedId(session.id); voice.toggle(); }}
              transcript={transcript}
              presence={presence[session.id]}
              onExited={() => removeSession(session.id)}
              models={models[session.provider]}
              providers={['claude', 'codex', 'opencode']}
              {...sessionDesk.nodeProps(session)}
              band={setups.band(session.id)}
              onClick={() => setSelectedId(session.id)}
              onPermission={(permissionId, decision) => act(data.answerPermission(session.id, permissionId, decision))}
              onQuestion={(questionId, answers) => act(data.answerQuestion(session.id, questionId, answers))}
              onAction={(action) => {
                if (action === 'allow' || action === 'deny') return patch(session.id, (current) => ({ ...current, terminal: current.terminal && { ...current.terminal, screen: 'working' } }));
                if (action === 'review' && roundsRef.current[session.id]) return openReview(session.id);
                if (action === 'resolve' && roundsRef.current[session.id] && sessionState(session).kind === 'review') return integrate(session.id);
                if (action === 'close') return closeChores(session.id);
                goTo(session.id);
              }}
              onSend={(text) => act(data.send(session.id, text))}
              onStop={() => stopSession(session.id)}
              onConfigure={(change) => act(data.configure(session.id, change))}
              onQueueRemove={(queuedId) => act(data.removeQueued(session.id, queuedId))}
              onOpenChanges={rounds[session.id] ? (path) => openReview(session.id, path) : undefined}
              actions={<>{sessionDesk.menu(session)}<IconButton icon="x" size="sm" aria-label={`Cerrar ${session.title}`} onPress={() => closeSession(session.id)} /></>}
            />
          )}
        </Heard>,
      );
      });
    },
    // Sin el texto dictado: cada palabra solo re-renderiza el <Heard> del nodo que escucha.
    [cells, models, voice.transcript, voice.toggle, live, selectedId, presence, dictating, objects.render, objects.sessionProps, rounds, layout.frame, sessionDesk.nodeProps, sessionDesk.menu, terminals.render, setups.band],
  );

  const minimapMeta = useMemo(
    () =>
      new Map<string, MinimapMeta>([
        ...objects.meta,
        ...live.map((session): [string, MinimapMeta] => [
          session.id,
          {
            kind: 'session',
            status: sessionState(session).tone,
            label: session.title,
          },
        ]),
      ]),
    [live, objects.meta],
  );
  const minimap = useCanvasMinimap(canvas, minimapMeta);

  const items = [...data.mapItems, ...objects.mapItems];
  /* El campo de Phantom como paleta: sugiere a dónde ir con lo que la mesa ya tiene, sin pedir nada al agente. */
  const places = useMemo(() => paletteItems({
    sessions: list.map((session) => ({ id: session.id, title: session.title, icon: SIDEBAR_AGENT_ICON[session.agent], ...(session.word ? { word: session.word } : {}) })),
    objects: items.filter((item) => item.projectId === activeProjectId).map((item) => ({ id: item.id, title: item.title, type: MAP_KIND[item.kind].label, icon: MAP_KIND[item.kind].icon })),
    tasks: tasks.map((task) => ({ id: task.id, goal: task.goal, state: TASK_STATUS_WORD[task.status] })),
    projects: layout.projects ?? projects, activeProjectId,
  }),
    // `items` se recompone en cada pintado; lo que cambia son sus dos fuentes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, data.mapItems, objects.mapItems, tasks, projects, layout.projects, activeProjectId]);
  const goPlace = (place: PaletteItem) => {
    const id = placeOf(place);
    if (place.kind === 'session') goTo(id);
    else if (place.kind === 'object') { setSelectedId(null); if (objects.has(id)) objects.reveal(id); }
    else if (place.kind === 'task') { setSelectedId(null); canvas.current?.flyToTask(id); }
    else if (layout.real) act(layout.openProject(id)); else setActiveProjectId(id);
  };
  const usage = [...(harness ? [harnessLine(harness)] : []), ...providers.map(providerLine)].join(' · ');

  return (
    <CommandProvider handlers={handlers} shortcuts={settings.shortcuts}>
      <div ref={mesa} className={styles.mesa} data-ambient={project.ambient} data-rail={railCollapsed ? 'collapsed' : 'open'} data-material="satin" data-satin="neutral" data-listening={voice.listening ? 'border' : undefined}>
        {objects.provide(<><Canvas
          key={layout.canvas.key}
          store={layout.canvas.store}
          nodeCoordinates={layout.canvas.nodeCoordinates}
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          onZoomChange={setZoom}
          onTaskOpen={data.task ? setTaskId : undefined}
          workspace={{ ...data.workspace, ...(layout.canvas.id ? { id: layout.canvas.id } : {}), tasks, name: project.name, branch: project.branch }}
          nodes={nodes}
          renderNode={renderNode}
          fitPadding={FIT_PADDING}
          occludeLeft={sessionRailOcclusion(railCollapsed)}
          occludeTop={occlusion.top}
          occludeBottom={occlusion.bottom}
          defaultCamera={FOCUS}
          tool={tool}
          {...canvasDesk.canvasProps}
          emptyActions={<><Button variant="ghost" icon="folder" onPress={() => data.openFolder && act(layout.flush().then(() => data.openFolder!()))}>Abrir otra carpeta</Button>{sessionDesk.archivedButton}</>}
        /><AgentPagesLayer /></>)}
        {canvasDesk.overlays}
        {objects.notices}
        <div className={styles.rail}>
        <SessionRail
          className={styles.railInner}
           projects={projects}
          sessions={list}
          mapItems={items}
          providers={providers}
          usageNote={data.mode === 'host' ? 'Sin dato del harness' : undefined}
          defaultExpanded={RAIL_OPEN}
          host={data.mode === 'host' ? host : undefined}
          onNewSession={() => newSession()}
          collapsed={railCollapsed}
          onCollapsedChange={setRailCollapsed}
          selectedId={selectedId}
          onSelect={(id) => { if (live.some((session) => session.id === id)) return goTo(id); setSelectedId(null); if (objects.has(id)) objects.reveal(id); }}
        />
        </div>
        <VoiceAura variant="border" active={voice.listening && !selected} />
        {dictation.status}
        <TopBar
          ref={topBar}
          className={styles.top}
          projects={layout.projects ?? projects}
          activeProjectId={activeProjectId}
          onProjectChange={layout.real ? (id) => act(layout.openProject(id)) : setActiveProjectId}
          onOpenFolder={data.openFolder ? () => act(layout.flush().then(() => data.openFolder!())) : undefined}
          onRenameProject={layout.renameProject && project.id ? () => setRenaming({ what: 'proyecto', name: project.name, save: layout.renameProject! }) : undefined}
          onNewSpace={layout.newSpace}
          onRenameSpace={layout.renameSpace ? () => setRenaming({ what: 'espacio', name: projectSpaces.find((space) => space.id === activeSpaceId)?.name ?? '', save: layout.renameSpace! }) : undefined}
          {...canvasDesk.topBar}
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
        <div ref={commandCenter} className={styles.command}>
          <Phantom
            onVoice={voice.toggle}
            listening={voice.listening && !selected}
            alerts={allAlerts}
            turns={turns}
            focusId={focusId}
            busy={busy}
            doing={doing}
            selectedId={selectedId}
            onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
            footer={[usage, desk.status].filter(Boolean).join(' · ')}
            onAlert={onAlert}
            onAlertChoice={onAlertChoice}
            onSnooze={(id) => setSnoozed((all) => [...all.filter((item) => item !== id), id])}
            onDismiss={() => setFocusId(null)}
            onApprove={approve}
            onReject={(stepId) => { patchStep(stepId, 'rejected'); pendingActions.current.get(`reject:${stepId}`)?.(); pendingActions.current.delete(`reject:${stepId}`); pendingActions.current.delete(stepId); }}
            onReveal={(stepId) => pendingActions.current.get(`reveal:${stepId}`)?.()}
            composer={
              <Heard source={hearsPhantom ? voice.transcript : undefined}>
                {(transcript) => (
                  <Composer
                    inputRef={composer}
                    busy={busy}
                    onStop={selected ? undefined : desk.stop}
                    onSend={send}
                    places={places}
                    onGo={goPlace}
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
              onIntegrate={data.integrable && !data.integrable(session.id) ? undefined : () => integrate(session.id)}
              onDiscard={(target) => discard(session.id, target)}
              onViewedChange={(viewed) => { setRounds((all) => (all[session.id] ? { ...all, [session.id]: { ...all[session.id]!, viewed } } : all)); data.markViewed?.(session.id, viewed); }}
            />
          );
        })}
        <SettingsWindow isOpen={settings.isOpen} onOpenChange={settings.setOpen} {...settings.window} />
        <ContextInspector
          source={data}
          isOpen={contextOpen}
          onClose={closeContext}
          fail={fail}
          onOpenAgentSettings={() => {
            setContextOpen(false);
            settings.open();
          }}
        />
        {renaming ? <RenameDialog target={renaming} onClose={() => setRenaming(undefined)} /> : null}
        {data.environment ? (
          <EnvironmentPanel
            source={data.environment}
            isOpen={sheet === 'environment'}
            onClose={() => setSheet(null)}
            projectId={activeProjectId}
            onOpenInCanvas={data.objects ? (url, title) => { setSheet(null); objects.create('browser', title, url); } : undefined}
            onOpenExternal={data.objects ? (url) => act(data.objects!.openExternal(url)) : undefined}
          />
        ) : null}
        {data.history ? (
          <HistoryPanel source={data.history} isOpen={sheet === 'history'} onClose={() => setSheet(null)} project={project} sessions={sessionTitles} fail={fail} />
        ) : null}
        {sessionDesk.overlays}
        {closeGuard.overlays}
        {taskId && tasks.find(task => task.id === taskId) ? <TaskInspector task={tasks.find(task => task.id === taskId)!} source={data} close={closeTask} review={setTaskReview} fail={fail} /> : null}
        {taskReview ? <ReviewSheet review={taskReview} isOpen onClose={() => setTaskReview(undefined)} readOnly={{ tone: 'done', word: 'Evidencia del intento', reason: 'Consulta del parche verificado; esta vista no integra ni descarta cambios.' }} /> : null}
        {(error || host?.state === 'off') ? <div className={styles.connection}>
          <Notice tone="danger" urgent title="La operación no pudo completarse" onDismiss={error ? () => setError(undefined) : undefined} actions={hostStart}>{error || (host?.state === 'off' ? host.message : '')}</Notice>
        </div> : null}
      </div>
    </CommandProvider>
  );
}

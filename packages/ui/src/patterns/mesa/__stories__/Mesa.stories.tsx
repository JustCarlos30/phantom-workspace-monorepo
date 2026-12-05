import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../components/Button/Button';
import { IconButton } from '../../../components/IconButton/IconButton';
import type { StatusKey } from '../../../components/Status/Status';
import { Canvas, type CanvasFreeNode, type CanvasHandle } from '../../canvas/Canvas';
import type { CanvasDetail } from '../../canvas/types';
import { defaultWorkspace, emptyWorkspace } from '../../canvas/__stories__/fixtures';
import { afterChanges, afterResolving, remainingChanges, type ReviewPass } from '../../review/__stories__/demo';
import { pushConflictReview, typographyReview } from '../../review/__stories__/fixtures';
import { fileName, reviewTotals, type Review } from '../../review/model';
import { ReviewSheet, type ReviewComment } from '../../review/ReviewSheet';
import { answerPermission, answerQuestion, configure, finish, removeQueued, send as sendTo, stop } from '../../session/__stories__/demo';
import * as demoSessions from '../../session/__stories__/fixtures';
import { railSession, sessionAlert, sessionAttention, sessionSlot } from '../../session/mesa';
import { pendingDecisions, sessionState, type PermissionPart, type Session, type SessionPart } from '../../session/model';
import { SessionNode, type SessionPresence } from '../../session/SessionNode';
import { CanvasBar } from '../CanvasBar';
import { commandOf, SPACE_COMMANDS, type CanvasTool } from '../commands';
import { CommandProvider, type CommandHandlers } from '../CommandProvider';
import { Composer, PHANTOM_TARGET } from '../Composer';
import { Dock } from '../Dock';
import { mapItems as someMapItems, projects, providers, spacesOf } from './fixtures';
import { Minimap, useCanvasMinimap, type MinimapMeta } from '../Minimap';
import type { Material, Tone } from './Mesa.decorators';
import * as styles from './Mesa.stories.css';
import { MAP_KIND, needsYou, SIDEBAR_AGENT_ICON, type MapItem, type SidebarSession } from '../model';
import { SessionRail, sessionRailOcclusion } from '../SessionRail';
import { Phantom, type PhantomAlert, type PhantomGroup, type PhantomStep, type PhantomTurn } from '../Phantom';
import { demoHistory, demoReply, type DemoStep } from './phantomDemo';
import { bindCanvasView, TopBar } from '../TopBar';
import { useTranscript, useVoice, type TranscriptSource } from '../useVoice';
import { VoiceAura } from '../VoiceAura';

type Scene = 'vacia' | 'trabajando' | 'cargada';
/** Con qué abre Phantom: lo que te espera, una respuesta en curso o nada. */
type Start = 'avisos' | 'respuesta' | 'calma';
/** Qué hay sobre el lienzo: las sesiones, el grafo de tareas o las dos cosas. */
type Content = 'sesiones' | 'tareas' | 'todo';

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
  content?: Content;
  /** Sesión a la que hablas al abrir. */
  target?: string;
  /** La luz de la voz: el canto de quien te escucha o el remolino entero. */
  aura?: 'border' | 'vortex';
  /** Barra lateral de sesiones a la izquierda (como la app). Con ella, Phantom no repite quién trabaja. */
  rail?: boolean;
}

const d = demoSessions;
/* Las sesiones son la única fuente: de ellas salen los nodos del lienzo, los avisos de Phantom y sus filas. */
const SESSIONS: Record<Scene, Session[]> = {
  vacia: [],
  trabajando: [d.working, d.permission, d.delegated, d.blocked, d.question, d.review],
  cargada: d.allSessions,
};
/** Lo que tapan la barra superior y el centro de mandos: «Ajustar» deja ese aire. */
const FIT_PADDING = 112;
const CLAUDE_MODELS = ['fable', 'opus', 'sonnet', 'haiku'];

/** Lee el texto dictado y se lo pasa a su hijo: solo este trozo re-renderiza con cada palabra. */
function Heard({ source, children }: { source: TranscriptSource | undefined; children: (transcript: string | undefined) => ReactNode }) {
  const transcript = useTranscript(source);
  return children(source ? transcript : undefined);
}
/** El permiso que llega solo a los 8 s, para ver el aviso entrar sin preguntar. */
const LIVE_PERMISSION: PermissionPart = { type: 'permission', id: 'live-perm', tool: 'Bash', detail: 'npm install react-markdown', reason: 'Instala una dependencia nueva', status: 'pending' };

/** Las revisiones de la maqueta, por sesión: la de Claude con su historia y la de Codex que choca con main. */
const REVIEWS: Record<string, Review> = { review: typographyReview, push: pushConflictReview };
/** Cuánto tarda una sesión en volver con lo que le pediste, y la cola en integrar lo aceptado. */
const FIX_MS = 6000;
const MERGE_MS = 4000;

/** Una vuelta de revisión: lo que trae la sesión y lo que vas haciendo con ello. */
interface ReviewRound extends ReviewPass {
  review: Review;
  /** Sube con cada vuelta: la hoja empieza de cero con lo que trae la nueva. */
  round: number;
  /** La vuelta que llegó con la hoja abierta: entra al cerrarla, no debajo de tus manos. */
  next?: Review;
}

const roundOf = (review: Review, round = 0): ReviewRound => ({ review, round, viewed: review.viewed ?? [], discardedFiles: [], discardedHunks: [] });

/** Ritmo de la maqueta: cuánto tarda Phantom en pensar y en cada paso. */
const THINK_MS = 700;
const STEP_MS = 550;
/** Cuándo se bloquea algo nuevo en la maqueta, para ver el aviso llegar sin preguntar. */
const LIVE_BLOCK_MS = 8000;

let seq = 0;
const uid = (prefix: string) => `${prefix}${++seq}`;

/** Sin nada que te espere: fuera las que dan aviso, interrumpan (`interrupt`) o esperen (`waits`). */
const calm = (list: Session[]): Session[] => list.filter((session) => !sessionAlert(session));

/**
 * La mesa: el lienzo ocupa toda la ventana y es el único fondo. Arriba, la barra superior (¿dónde estoy?);
 * a la izquierda, la barra de sesiones; abajo, en el centro, Phantom. Todos los instrumentos en el mismo
 * satín neutro: el índigo es solo de Titi. Sin barra (`rail: false`), quién trabaja vive en la conversación. Lo que escribes va a él, actúa en la mesa con los
 * mismos comandos que tú y te cuenta lo que se bloquea sin que preguntes.
 */
function Mesa({ scene, material, tone = 'neutral', start = 'avisos', open = false, listening = false, content = 'sesiones', target, aura = 'border', rail = true }: MesaProps) {
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(target ?? null);
  const [zoom, setZoom] = useState<number>();
  /* La barra del lienzo: herramienta del puntero, minimapa, ayuda y el espacio de cada proyecto. */
  const [tool, setTool] = useState<CanvasTool>('select');
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [spaceByProject, setSpaceByProject] = useState<Record<string, string>>({});
  const projectSpaces = spacesOf(activeProjectId);
  const activeSpaceId = spaceByProject[activeProjectId] ?? projectSpaces[0]?.id;
  const goToSpace = useCallback((id: string) => setSpaceByProject((all) => ({ ...all, [activeProjectId]: id })), [activeProjectId]);
  const [live, setLive] = useState<Session[]>(() => (start === 'calma' ? calm(SESSIONS[scene]) : SESSIONS[scene]));
  const [presence, setPresence] = useState<Record<string, SessionPresence>>({});
  const [created, setCreated] = useState<MapItem[]>([]);
  /* «Luego» manda un aviso al fondo: se guarda solo el orden; el aviso sale del estado de la sesión. */
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const patch = useCallback((id: string, change: (session: Session) => Session) => setLive((all) => all.map((session) => (session.id === id ? change(session) : session))), []);
  const list = useMemo<SidebarSession[]>(() => live.map((session) => railSession(session, activeProjectId)), [live, activeProjectId]);
  const alerts = useMemo<PhantomAlert[]>(() => {
    const all = live.flatMap((session) => sessionAlert(session) ?? []);
    const ordered = [...all.filter((alert) => !snoozed.includes(alert.id)), ...snoozed.flatMap((id) => all.find((alert) => alert.id === id) ?? [])];
    /* Lo que interrumpe va delante: es lo que sube a la línea. Lo que espera, detrás, solo en «Te esperan». */
    return [...ordered.filter((alert) => alert.notice === 'interrupt'), ...ordered.filter((alert) => alert.notice !== 'interrupt')];
  }, [live, snoozed]);
  const [turns, setTurns] = useState<PhantomTurn[]>(start === 'respuesta' ? demoHistory : []);
  const [focusId, setFocusId] = useState<string | null>(start === 'respuesta' ? 'h3' : null);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const composer = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);
  const mesa = useRef<HTMLDivElement>(null);
  const voice = useVoice(mesa, listening ? 'abre una terminal y llévame al canvas' : undefined);
  /* La revisión de cada sesión que la tiene, y la que está abierta (con el marco de su nodo al abrir). */
  const [rounds, setRounds] = useState<Record<string, ReviewRound>>(() => Object.fromEntries(Object.entries(REVIEWS).map(([id, review]) => [id, roundOf(review)])));
  const [reviewing, setReviewing] = useState<{ id: string; origin: DOMRect | null; openAt?: string; readOnly?: { tone: StatusKey; word: string; reason?: string } } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  const reviewingRef = useRef(reviewing);
  reviewingRef.current = reviewing;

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
  const pendingActions = useRef(new Map<string, () => void>(start === 'respuesta' ? [['h4a', () => stopSession('working')]] : []));

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

  /* Algo se bloquea mientras trabajas: Phantom lo cuenta sin que preguntes. */
  useEffect(() => {
    if (scene === 'vacia') return;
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
  }, [scene, patch]);

  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const workspace = scene === 'vacia' || content === 'sesiones' ? emptyWorkspace : defaultWorkspace;
  const pending = useMemo(() => list.filter(needsYou), [list]);
  const selected = list.find((session) => session.id === selectedId);
  // Si hablas a una sesión, quien escucha es su nodo: la barra de Phantom no se adelanta ni repite lo dicho.
  const hearsPhantom = voice.listening && !selected;

  function stopSession(id: string) {
    patch(id, stop);
  }

  const create = useCallback(
    (kind: MapItem['kind'], title: string) => setCreated((items) => [...items, { id: uid('c'), kind, title, projectId: activeProjectId }]),
    [activeProjectId],
  );
  const newSession = useCallback(
    (title = 'Nueva sesión') => {
      const id = uid('n');
      setLive((all) => [...all, { ...d.fresh, id, title }]);
      setPresence((all) => ({ ...all, [id]: 'entering' }));
      setSelectedId(id);
      /* El nodo nace y la vista va a él. */
      window.requestAnimationFrame(() => canvas.current?.flyToTask(id));
    },
    [],
  );
  /** Cerrar: el nodo se recoge y, al terminar, deja el lienzo. */
  const closeSession = (id: string) => setPresence((all) => ({ ...all, [id]: 'leaving' }));
  const removeSession = (id: string) => {
    setLive((all) => all.filter((session) => session.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  };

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
      'tool.select': () => setTool('select'),
      'tool.hand': () => setTool('hand'),
      'tool.comment': () => setTool('comment'),
      'view.minimap': () => setMinimapOpen((open) => !open),
      'help.shortcuts': () => setHelpOpen((open) => !open),
      ...Object.fromEntries(
        SPACE_COMMANDS.slice(0, projectSpaces.length).map((id, index) => [id, () => goToSpace(projectSpaces[index]!.id)]),
      ),
    }),
    [pending, selectedId, newSession, create, voice.toggle, projectSpaces, goToSpace],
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

  /** Ir a la sesión: la vista vuela a su nodo y el campo pasa a hablarle a ella. */
  const goTo = (sessionId: string) => {
    setSelectedId(sessionId);
    canvas.current?.flyToTask(sessionId);
  };

  /* ---------- Revisar: la hoja nace del nodo y lo que decides vuelve a la sesión ---------- */

  /**
   * Abre la hoja desde el nodo tal como está en pantalla (sin nodo a la vista, aparece), en un archivo si se
   * pide. Si la sesión no espera tu decisión (trabaja, en cola, integrada), la hoja solo enseña.
   */
  const openReview = (id: string, openAt?: string) => {
    const session = liveRef.current.find((item) => item.id === id);
    const state = session ? sessionState(session) : undefined;
    const decides = state?.kind === 'review' || session?.integration === 'conflict';
    const node = mesa.current?.querySelector(`[data-task-id="${CSS.escape(id)}"]`);
    setSelectedId(id);
    setReviewing({ id, origin: node?.getBoundingClientRect() ?? null, openAt, readOnly: decides || !state ? undefined : { tone: state.tone, word: state.word, reason: state.reason } });
  };

  /** Desde un aviso: la vista vuela al nodo y la hoja nace de él al llegar. */
  const flyToReview = (id: string) => {
    if (content === 'tareas') return openReview(id);
    setSelectedId(id);
    canvas.current?.flyToTask(id, () => window.requestAnimationFrame(() => openReview(id)));
  };

  /** La vuelta nueva entra ya si la hoja está cerrada; si la tienes abierta, al cerrarla. */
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

  /** «Pedir cambios»: los comentarios van a la sesión, que trabaja y vuelve con otra vuelta para revisar. */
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

  /** Con conflicto: la sesión lo resuelve contra la base y vuelve lista para revisar. */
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

  /** «Incorporar»: la rama entra en la cola y, a su turno, en la base. */
  const integrate = (id: string) => {
    patch(id, (session) => ({ ...session, declared: undefined, unseen: false, integration: 'queued', updated: 'ahora' }));
    later(MERGE_MS, () => patch(id, (session) => (session.integration === 'queued' ? { ...session, integration: 'integrated', updated: 'ahora' } : session)));
  };

  /** Descartar vuelve a la base en el worktree: el nodo cuenta lo que queda. */
  const discard = (id: string, target: { fileId: string; hunkId?: string }) => {
    const round = rounds[id];
    if (!round) return;
    const pass: ReviewRound = target.hunkId ? { ...round, discardedHunks: [...round.discardedHunks, target.hunkId] } : { ...round, discardedFiles: [...round.discardedFiles, target.fileId] };
    setRounds((all) => ({ ...all, [id]: pass }));
    patch(id, (session) => ({ ...session, changes: remainingChanges(round.review, pass) }));
  };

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
        all.some((turn) => turn.id === turnId)
          ? all.map((turn) => (turn.id === turnId ? { ...turn, text: reply.text } : turn))
          : [...all, { id: turnId, role: 'phantom', text: reply.text }],
      );
      setBusy(false);
      setDoing(null);
    });
  };

  /** Lo que escribes (o dices) con una sesión como destino va a ella: si pregunta, es tu respuesta. */
  const tell = (id: string, text: string) =>
    patch(id, (session) => {
      const [first] = pendingDecisions(session);
      const question = first?.type === 'question' ? first.questions[0] : undefined;
      return first && question ? answerQuestion(session, first.id, { [question.question]: text }) : sendTo(session, text);
    });

  const send = (text: string) => {
    if (selected) return tell(selected.id, text);
    ask(text);
  };

  /* La acción del aviso: un permiso que no rompe nada se concede ahí mismo; lo demás (lo peligroso, una
     pregunta, un bloqueo) lleva a la sesión, que es donde se ve entero. */
  const onAlert = (alertId: string) => {
    const alert = alerts.find((item) => item.id === alertId);
    const session = live.find((item) => item.id === alert?.sessionId);
    if (!alert || !session) return;
    const [first] = pendingDecisions(session);
    if (first?.type === 'permission' && !first.danger) return patch(session.id, (current) => answerPermission(current, first.id, 'allow'));
    /* Revisar (o ver el conflicto) es ir al nodo y abrir la hoja desde él. */
    if (REVIEWS[session.id] && sessionState(session).action?.id === 'review') return flyToReview(session.id);
    goTo(session.id);
  };

  /* Las sesiones en el lienzo. Con la voz encendida y una sesión elegida, lo que dices va a ella: su nodo
     lo enseña y mantiene su banda mientras hablas. */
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
  /* Los nodos son datos; los pinta un solo `renderNode`, estable mientras no cambie el estado. */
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
              onPermission={(id, decision) => patch(session.id, (current) => answerPermission(current, id, decision))}
              onQuestion={(id, answers) => patch(session.id, (current) => answerQuestion(current, id, answers))}
              onAction={(action) => {
                if (action === 'allow' || action === 'deny') return patch(session.id, (current) => ({ ...current, terminal: current.terminal && { ...current.terminal, screen: 'working' } }));
                /* «Revisar cambios» (o «Ver» un conflicto) abre la hoja desde el nodo; «Incorporar» la manda a la cola. */
                if (action === 'review' && REVIEWS[session.id]) return openReview(session.id);
                if (action === 'resolve' && REVIEWS[session.id] && sessionState(session).kind === 'review') return integrate(session.id);
                /* «Cerrar» los deberes de una sesión que ya no hace nada: en la maqueta, quedan cerrados. */
                if (action === 'close') return patch(session.id, (current) => ({ ...current, chores: undefined }));
                goTo(session.id);
              }}
              onSend={(text) => patch(session.id, (current) => sendTo(current, text))}
              onStop={() => stopSession(session.id)}
              onConfigure={(change) => patch(session.id, (current) => configure(current, change))}
              onQueueRemove={(id) => patch(session.id, (current) => removeQueued(current, id))}
              onOpenChanges={REVIEWS[session.id] ? (path) => openReview(session.id, path) : undefined}
              actions={<IconButton icon="x" size="sm" aria-label={`Cerrar ${session.title}`} onPress={() => closeSession(session.id)} />}
            />
              )}
            </Heard>
      );
    },
    // Sin el texto dictado: cada palabra solo re-renderiza el <Heard> del nodo que escucha, no todas las sesiones.
    [live, selectedId, presence, voice.listening],
  );

  /* El minimapa: cada sesión en el color de su proyecto y con su estado. */
  const minimapMeta = useMemo(
    () =>
      new Map<string, MinimapMeta>(
        live.map((session) => [
          session.id,
          {
            kind: 'session',
            status: sessionState(session).tone,
            label: session.title,
          },
        ]),
      ),
    [live],
  );
  const minimap = useCanvasMinimap(canvas, minimapMeta);
  /* Al abrir, la vista va a lo que te necesita, a un zoom que se lea (sin avisos, encuadra todo). */
  const [focus] = useState(() => ({ nodes: live.filter((session) => sessionAlert(session)).map((session) => session.id) }));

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
  // Con barra lateral, quién trabaja y qué hay en el mapa ya están en ella: Phantom no lo repite.
  const groups: PhantomGroup[] = rail ? [] : [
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
        data-listening={voice.listening ? aura : undefined}
        data-rail={rail ? (railCollapsed ? 'collapsed' : 'open') : undefined}
      >
        <Canvas
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          onZoomChange={setZoom}
          workspace={{ ...workspace, name: project.name, branch: project.branch }}
          nodes={content === 'tareas' ? undefined : nodes}
          renderNode={renderNode}
          fitPadding={FIT_PADDING}
          occludeLeft={rail ? sessionRailOcclusion(railCollapsed) : 0}
          defaultCamera={content === 'tareas' ? 'fit' : focus}
          tool={tool}
          emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
        />
        {rail && (
          <div className={styles.rail}>
            <SessionRail
              className={styles.railInner}
              projects={projects}
              sessions={list}
              mapItems={items}
              providers={providers}
              collapsed={railCollapsed}
              onCollapsedChange={setRailCollapsed}
              selectedId={selectedId}
              onSelect={(id) => (live.some((session) => session.id === id) ? goTo(id) : setSelectedId(null))}
            />
          </div>
        )}
        {/* Te escucha Phantom: la luz recorre el canto de la ventana. Si hablas a una sesión, recorre el de su nodo. */}
        <VoiceAura variant={aura} active={voice.listening && (aura === 'vortex' || !selected)} />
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
            onSnooze={(id) => setSnoozed((all) => [...all.filter((item) => item !== id), id])}
            onDismiss={() => setFocusId(null)}
            onApprove={approve}
            onReject={(stepId) => patchStep(stepId, 'rejected')}
            onReveal={(stepId) => (pendingActions.current.get(`reveal:${stepId}`) ?? (() => canvas.current?.flyToTask('canvas-v0')))()}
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
          return (
            <ReviewSheet
              key={`${session.id}-${round.round}`}
              review={round.review}
              isOpen={reviewing?.id === session.id}
              origin={reviewing?.id === session.id ? reviewing.origin : null}
              openAt={reviewing?.id === session.id ? reviewing.openAt : undefined}
              readOnly={reviewing?.id === session.id ? reviewing.readOnly : undefined}
              onClose={closeReview}
              onRequestChanges={(comments, message) => requestChanges(session.id, comments, message)}
              onAskToResolve={() => askToResolve(session.id)}
              onIntegrate={() => integrate(session.id)}
              onDiscard={(target) => discard(session.id, target)}
              onViewedChange={(viewed) => setRounds((all) => (all[session.id] ? { ...all, [session.id]: { ...all[session.id]!, viewed } } : all))}
            />
          );
        })}
      </div>
    </CommandProvider>
  );
}

const meta = {
  title: 'Examples/Mesa',
  component: Mesa,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { scene: 'trabajando', material: 'satin', tone: 'neutral', start: 'avisos', open: false, listening: false, content: 'sesiones', rail: true },
  argTypes: {
    scene: { control: 'inline-radio', options: ['vacia', 'trabajando', 'cargada'] },
    material: { control: 'inline-radio', options: ['glass', 'satin', 'solid'] },
    tone: { control: 'inline-radio', options: ['neutral', 'ambient', 'deep', 'titi'] },
    start: { control: 'inline-radio', options: ['avisos', 'respuesta', 'calma'] },
    open: { control: 'boolean' },
    content: { control: 'inline-radio', options: ['sesiones', 'tareas', 'todo'], description: 'Qué hay sobre el lienzo.' },
    aura: { control: 'inline-radio', options: ['border', 'vortex'], description: 'La luz de la voz: el canto de quien escucha o el remolino entero.' },
    rail: { control: 'boolean', description: 'Barra lateral de sesiones, como en la app.' },
    target: { table: { disable: true } },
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
/** Hablando a una sesión: con una elegida, lo que dices va a ella. Su nodo lo escribe y no cambia de banda mientras hablas. */
export const EscuchandoSesion: Story = { args: { listening: true, target: 'question' } };
/** El grafo de tareas del harness junto a las sesiones. */
export const ConTareas: Story = { args: { content: 'todo' } };
/** Nada bloqueado: Phantom reposa como un campo con Titi. Escribe «abre una terminal y una nota», o `/`. */
export const Calma: Story = { args: { start: 'calma' } };
/** Una respuesta en curso: pasos en la mesa y uno que espera tu aprobación. */
export const Respuesta: Story = { args: { start: 'respuesta' } };
/** Proyecto recién abierto. */
export const Vacia: Story = { args: { scene: 'vacia' } };
/** Todas las sesiones, una por estado. */
export const Cargada: Story = { args: { scene: 'cargada' } };
/**
 * La sesión de prueba: todo a la vez. Las veinte sesiones (una por estado), el grafo de tareas, Phantom con
 * sus avisos y la revisión entera. «Revisar» en el aviso vuela al nodo y la hoja nace de él; pide cambios y
 * la sesión vuelve a los 6 s con lo que tocó marcado; «Ver» en el conflicto de Codex pide que lo resuelva;
 * «Incorporar» pasa por la cola y entra a los 4 s.
 */
export const Completa: Story = { args: { scene: 'cargada', content: 'todo' } };

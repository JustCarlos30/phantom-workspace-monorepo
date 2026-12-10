import { type ComponentProps, memo, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ListBox as AriaListBox, ListBoxItem as AriaListBoxItem, TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu } from '../../components/Menu/Menu';
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl';
import { Titi } from '../../components/Titi/Titi';
import { cx } from '../../internal/cx';
import { usePrefersReducedMotion } from '../../internal/usePrefersReducedMotion';
import { VoiceAura } from '../mesa/VoiceAura';
import { useDictationField } from '../mesa/useVoice';
import { NodeHead } from '../canvas/NodeHead';
import type { CanvasDetail } from '../canvas/types';
import {
  contextBand,
  contextCurvePath,
  contextSummary,
  type ContextCurveData,
  type AttachmentVia,
  EFFORT_LABEL,
  formatTokens,
  lastSaid,
  pendingDecisions,
  permissionModeLabel,
  runCheckState,
  runningStep,
  SESSION_EFFORTS,
  SESSION_PROVIDER_ICON,
  SESSION_PROVIDER_LABEL,
  sessionState,
  toolVerb,
  type PermissionMode,
  type Session,
  type SessionActionId,
  type SessionProvider,
  type SessionView,
} from './model';
import { ModelPicker } from './ModelPicker';
import * as styles from './SessionNode.css';
import {
  changesLine,
  OpenChangesContext,
  PlanTicks,
  progressLine,
  SessionChangesStrip,
  SessionContextStrip,
  SessionDecision,
  SessionProgress,
  SessionThread,
  ticksOf,
  type ContextHandlers,
  type DecisionHandlers,
} from './SessionParts';

/** Caja del nodo en unidades del plano. La misma en las tres bandas: al cruzar una, nada se mueve de sitio. */
export const SESSION_NODE_SIZE = { width: 520, height: 600 } as const;

export type SessionPresence = 'entering' | 'present' | 'leaving';

/** Lo que se puede cambiar de una sesión (`chat.configure`). El proveedor solo al nacer. */
export interface SessionConfig {
  provider?: SessionProvider;
  /** `null`: volver al modelo predeterminado del proveedor. */
  model?: string | null;
  /** `null`: volver al esfuerzo predeterminado. */
  effort?: string | null;
  permissionMode?: PermissionMode;
  view?: SessionView;
}

/** Un objeto del lienzo que se puede colgar con `@`: lo que ofrece el campo al escribirlo. */
export interface AttachableObject {
  id: string;
  kind: 'note' | 'image';
  title: string;
}

export interface SessionNodeProps extends Omit<ComponentProps<'article'>, 'children' | 'onSelect'>, DecisionHandlers, ContextHandlers {
  session: Session;
  /** Banda de zoom del lienzo. */
  detail?: CanvasDetail;
  /**
   * Está en el viewport estricto del lienzo (`renderNode` lo recibe). Fuera de vista sigue montado por el
   * margen de culling, pero no pinta la terminal: es lo más caro del nodo (en la app, xterm). Por defecto `true`.
   */
  onscreen?: boolean;
  /** `entering` nace desde el dock; `leaving` se recoge y avisa con `onExited`. */
  presence?: SessionPresence;
  onExited?: () => void;
  /** Es el destino de lo que escribes o dices en Phantom. */
  selected?: boolean;
  /** Titi te escucha y lo que digas va a esta sesión. */
  listening?: boolean;
  /** Empieza o termina de dictar a esta sesión. Sin él, no hay botón de micrófono. */
  onVoice?: () => void;
  /** Lo que se va oyendo. */
  transcript?: string;
  /** Modelos que ofrece el proveedor (`chat.models`). */
  models?: readonly string[];
  /** Por qué no hay lista de modelos (el host no pudo leer `chat.models`). Se dice junto al modelo. */
  modelsNote?: string;
  /** Esfuerzos o variantes que admite el modelo elegido. Sin él, los del proveedor (`SESSION_EFFORTS`). */
  efforts?: readonly string[];
  /**
   * Borrador con el que nace el campo. El nodo se desmonta al salir de pantalla o al alejar el zoom: quien lo
   * monta guarda lo que avisa `onDraftChange` y lo devuelve aquí para que lo escrito no se pierda.
   */
  defaultDraft?: string;
  onDraftChange?: (text: string) => void;
  /** Proveedores habilitados, para una sesión recién creada. */
  providers?: readonly SessionProvider[];
  /** Enviar. Con el turno en marcha, el mensaje queda en espera. */
  onSend?: (text: string) => void;
  onStop?: () => void;
  onConfigure?: (patch: SessionConfig) => void;
  onQueueRemove?: (id: string) => void;
  /** Enviar ya un mensaje en espera (`chat.queue.send`). Solo con el turno parado: reanuda la cola con él delante. */
  onQueueSend?: (id: string) => void;
  /** Sacar un mensaje de la espera para editarlo: si devuelve su texto, vuelve al campo. */
  onQueueEdit?: (id: string) => Promise<string | void> | void;
  /** Abre el visor de cambios (en un archivo, si se da su ruta). Con él, «N archivos modificados» y los pasos que editaron lo abren. */
  onOpenChanges?: (path?: string) => void;
  /** Acciones de la cabecera (menú de la fila, vigilar). */
  actions?: ReactNode;
  /**
   * El árbol de lo que lanzó (`SessionTree`): origen, fases, subagentes, tareas, procesos, servicios y encargos.
   * En la banda cercana ocupa el sitio de la franja de plan, que ya incluye.
   */
  tree?: ReactNode;
  /** Notas e imágenes del lienzo que aún no cuelgan de esta sesión: las ofrece `@` en el campo. */
  attachable?: readonly AttachableObject[];
  /** Colgar un objeto: soltado encima, pegado en el campo o nombrado con `@`. */
  onAttach?: (id: string, via: AttachVia) => void;
  /** Un objeto está encima, a punto de soltarse: el nodo entero es la diana. */
  dropping?: { kind: 'note' | 'image'; title: string };
  /** Una imagen pegada en el campo: la app la pone en el lienzo junto a la sesión y la cuelga (`paste`). */
  onPasteImage?: (file: File) => void;
  /**
   * La terminal viva (`TerminalView` de `patterns/terminal`) para la vista «Terminal» en la banda cercana. Sin
   * ella se pinta la foto de las últimas líneas (`session.terminal.tail`), que es también lo que se ve más lejos.
   */
  terminalView?: ReactNode;
  /**
   * Banda bajo la cabecera (`SetupBand`: preparación de la copia de trabajo). Se ve en las bandas media y
   * cercana; de lejos el nodo solo dice su estado.
   */
  band?: ReactNode;
}

type AttachVia = AttachmentVia;

const PERMISSION_MODES: readonly PermissionMode[] = ['ask', 'auto', 'full'];
const EFFORT_DEFAULT = '\u0000default';
const CHECK_WORD = { pending: 'pendiente', running: 'en curso', passed: 'pasado', failed: 'fallido' } as const;
const VIEWS = [
  { id: 'chat', label: 'Chat', icon: 'bot' },
  { id: 'terminal', label: 'Terminal', icon: 'terminal' },
] as const;

const modelLine = (session: Session) => {
  /* Lo pedido es lo que elegiste; lo observado va en el título cuando el proveedor lo informa. */
  const model = session.model?.requested ?? session.model?.observed;
  const effort = session.model?.effort;
  return [model, effort ? (EFFORT_LABEL[effort] ?? effort) : null].filter(Boolean).join(' · ') || 'Modelo por defecto';
};

/** El campo de la sesión: escribir, poner en espera o detener; modelo, permisos y contexto debajo. */
function SessionComposer({
  session,
  listening,
  onVoice,
  transcript,
  models,
  modelsNote,
  efforts: modelEfforts,
  defaultDraft,
  onDraftChange,
  answering,
  onSend,
  onStop,
  onConfigure,
  onQueueRemove,
  onQueueSend,
  onQueueEdit,
  attachable,
  onAttach,
  onPasteImage,
}: Pick<SessionNodeProps, 'session' | 'listening' | 'onVoice' | 'transcript' | 'models' | 'modelsNote' | 'efforts' | 'defaultDraft' | 'onDraftChange' | 'onSend' | 'onStop' | 'onConfigure' | 'onQueueRemove' | 'onQueueSend' | 'onQueueEdit' | 'attachable' | 'onAttach' | 'onPasteImage'> & { answering: boolean }) {
  const [draft, setLocalDraft] = useState(defaultDraft ?? '');
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /* Cada cambio se avisa fuera: el borrador sobrevive a que este campo se desmonte. */
  const setDraft = useCallback((next: string | ((value: string) => string)) => {
    const value = typeof next === 'function' ? next(draftRef.current) : next;
    draftRef.current = value;
    setLocalDraft(value);
    onDraftChange?.(value);
  }, [onDraftChange]);
  /* `@` y lo que va detrás, al final de lo escrito: ofrece las notas e imágenes que encajan. */
  const mention = listening ? null : draft.match(/(?:^|\s)@([^\s@]*)$/);
  const query = (mention?.[1] ?? '').toLowerCase();
  const matches = mention && attachable ? attachable.filter((item) => item.title.toLowerCase().includes(query)).slice(0, 5) : [];
  const pick = (id: string) => {
    onAttach?.(id, 'mention');
    setDraft((value) => value.replace(/@[^\s@]*$/, '').trimEnd());
  };
  /* Lo dictado se suma al borrador y queda en él al callar: se corrige o se envía con Enter. */
  useDictationField(listening === true, transcript, draft, setDraft);
  const text = draft;
  const busy = session.running === true || session.compacting === true;
  const band = contextBand(session);
  const efforts = modelEfforts ?? SESSION_EFFORTS[session.provider];

  const send = () => {
    const value = text.trim();
    if (!value) return;
    onSend?.(value);
    setDraft('');
  };

  /* Lo pedido es lo que elegiste; lo observado es lo que el proveedor dijo usar. */
  const requested = session.model?.requested;
  const observed = session.model?.observed;
  const model = requested ?? observed;
  const effort = session.model?.effort;
  const effortWord = effort ? (EFFORT_LABEL[effort] ?? effort) : null;

  const placeholder = listening
    ? 'Te escucho…'
    : session.offline
      ? 'Sin conexión'
      : answering
        ? 'Escribe tu respuesta…'
        : pendingDecisions(session).length > 0
          ? 'Espera tu decisión…'
          : busy
            ? 'Lo que envíes queda en espera…'
            : `Pide a ${SESSION_PROVIDER_LABEL[session.provider]}…`;

  return (
    <footer className={styles.composer}>
      {session.queue?.length ? (
        <ul className={styles.queue} aria-label="Mensajes en espera">
          {session.queue.map((item) => (
            <li key={item.id} className={styles.queued}>
              <Icon name="clock" size="sm" className={styles.stepicon} />
              <span className={styles.object} data-plain="">
                {item.text}
              </span>
              {onQueueSend && !busy ? <IconButton icon="arrow-up" size="sm" aria-label="Enviar ahora" onPress={() => onQueueSend(item.id)} /> : null}
              {onQueueEdit ? (
                <IconButton
                  icon="edit"
                  size="sm"
                  aria-label="Sacar de la espera para editar"
                  onPress={() => {
                    void Promise.resolve(onQueueEdit(item.id)).then((taken) => {
                      if (typeof taken === 'string') setDraft((value) => (value.trim() ? `${value}\n${taken}` : taken));
                    }, () => undefined);
                  }}
                />
              ) : null}
              <IconButton icon="x" size="sm" aria-label="Quitar de la espera" onPress={() => onQueueRemove?.(item.id)} />
            </li>
          ))}
        </ul>
      ) : null}
      {matches.length ? (
        <AriaListBox className={styles.mentions} aria-label="Colgar de la sesión" selectionMode="none" onAction={(key) => pick(String(key))}>
          {matches.map((item) => (
            <AriaListBoxItem key={item.id} id={item.id} className={styles.mention} textValue={item.title}>
              <Icon name={item.kind === 'note' ? 'note' : 'image'} size="sm" className={styles.stepicon} />
              {item.title}
            </AriaListBoxItem>
          ))}
        </AriaListBox>
      ) : null}
      <div className={styles.field} data-listening={listening || undefined}>
        {listening ? <span className={styles.level} aria-hidden="true" /> : null}
        <AriaTextField
          className={styles.fieldwrap}
          aria-label={`Mensaje para ${session.title}`}
          value={text}
          onChange={setDraft}
          isReadOnly={listening}
          isDisabled={session.offline}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        >
          <AriaTextArea
            className={styles.input}
            onPaste={(event) => {
              const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith('image/'));
              if (file && onPasteImage) {
                event.preventDefault();
                onPasteImage(file);
              }
            }}
            placeholder={placeholder} />
        </AriaTextField>
        {onVoice ? (
          <IconButton icon="mic" variant={listening ? 'secondary' : 'ghost'} size="sm" isDisabled={session.offline} aria-label={listening ? 'Dejar de dictar' : 'Dictar a esta sesión'} aria-pressed={listening === true} onPress={onVoice} />
        ) : null}
        {busy && !text.trim() ? (
          <IconButton icon="stop" variant="secondary" size="sm" aria-label="Detener la respuesta" onPress={onStop} />
        ) : (
          <IconButton
            icon={busy ? 'clock' : 'arrow-up'}
            variant={text.trim() ? 'secondary' : 'ghost'}
            size="sm"
            isDisabled={!text.trim()}
            aria-label={busy ? 'Poner en espera' : answering ? 'Responder' : 'Enviar'}
            onPress={send}
          />
        )}
      </div>
      <div className={styles.controls}>
        {/* Modelo y esfuerzo son dos decisiones: cada una con su control y su marca en lo elegido. */}
        {models?.length ? (
          <ModelPicker provider={session.provider} models={models} requested={requested} observed={observed} isDisabled={busy} onPick={(id) => onConfigure?.({ model: id })} />
        ) : (
          <span className={styles.dim} title={modelsNote} aria-label={modelsNote ? `${model ?? 'Modelo por defecto'}. Sin lista de modelos: ${modelsNote}` : undefined}>
            {model ?? 'Modelo por defecto'}
            {modelsNote ? ' · sin lista de modelos' : ''}
          </span>
        )}
        {efforts.length ? (
          <Menu
            placement="top start"
            aria-label="Esfuerzo"
            selectionMode="single"
            selectedKeys={[effort ?? EFFORT_DEFAULT]}
            items={[{ id: EFFORT_DEFAULT, label: 'Predeterminado' }, ...efforts.map((id) => ({ id, label: EFFORT_LABEL[id] ?? id }))]}
            onAction={(key) => onConfigure?.({ effort: key === EFFORT_DEFAULT ? null : String(key) })}
            trigger={
              <Button variant="ghost" size="sm" iconEnd="chevron-down" isDisabled={busy} aria-label={`Esfuerzo: ${effortWord ?? 'por defecto'}`}>
                {effortWord ? `Esfuerzo ${effortWord}` : 'Esfuerzo'}
              </Button>
            }
          />
        ) : effortWord ? (
          <span className={styles.dim}>{effortWord}</span>
        ) : null}
        {session.permissionMode ? (
          <Menu
            placement="top start"
            items={PERMISSION_MODES.map((mode) => ({ id: mode, label: permissionModeLabel(mode, session.provider) }))}
            onAction={(key) => onConfigure?.({ permissionMode: key as PermissionMode })}
            trigger={
              <Button variant="ghost" size="sm" icon="lock" iconEnd="chevron-down" aria-label={`Permisos: ${permissionModeLabel(session.permissionMode, session.provider)}`}>
                {permissionModeLabel(session.permissionMode, session.provider)}
              </Button>
            }
          />
        ) : null}
        {session.context ? (
          <span
            className={styles.context}
            data-band={band}
            title={contextTitle(session)}
          >
            {session.contextCurve && session.contextCurve.samples.length > 1 ? <ContextSpark curve={session.contextCurve} /> : <Icon name="gauge" size="sm" />}
            {formatTokens(session.context.tokens)}
          </span>
        ) : null}
      </div>
    </footer>
  );
}

/** Lo que dice el medidor al pasar el puntero: contexto, ventana, tope, compactación automática y coste. */
function contextTitle(session: Session): string {
  const context = session.context!, curve = session.contextCurve;
  const auto = curve?.auto === 'compacting' ? 'compactando sola' : curve?.auto ? `la compactación automática falló: ${curve.auto.failed}` : null;
  return [
    `Contexto: ${formatTokens(context.tokens)} tokens`,
    context.window ? `de ${formatTokens(context.window)}` : null,
    curve ? `· tope ${formatTokens(curve.cap)}: al pasarlo se compacta sola` : null,
    curve?.compactions.length ? `· ${curve.compactions.length} ${curve.compactions.length === 1 ? 'compactación' : 'compactaciones'}` : null,
    auto ? `· ${auto}` : null,
    session.cost ? `· coste acumulado ${session.cost}` : null,
  ].filter(Boolean).join(' ');
}

const SPARK = { width: 40, height: 14 } as const;
/** La curva de contexto por turno, con la línea del tope y una marca por compactación. Decorativa: el número va al lado. */
const ContextSpark = memo(function ContextSpark({ curve }: { curve: ContextCurveData }) {
  const { d, capY, marks } = contextCurvePath(curve, SPARK.width, SPARK.height);
  return (
    <svg className={styles.contextSpark} viewBox={`0 0 ${SPARK.width} ${SPARK.height}`} width={SPARK.width} height={SPARK.height} aria-hidden="true" focusable="false">
      <line className={styles.contextSparkCap} x1={0} x2={SPARK.width} y1={capY} y2={capY} />
      {marks.map((x, index) => <line key={index} className={styles.contextSparkMark} x1={x} x2={x} y1={0} y2={SPARK.height} />)}
      <path className={styles.contextSparkLine} d={d} />
    </svg>
  );
});

/** La vista de terminal: en el lienzo es una foto de las últimas líneas; xterm se monta aquí en la app. */
function TerminalView({ session, lines, onscreen = true }: { session: Session; lines?: number; onscreen?: boolean }) {
  const terminal = session.terminal;
  const tail = terminal?.tail ?? [];
  /* Fuera de vista se queda la caja vacía: mismo sitio, nada que pintar. */
  if (!onscreen) return <div className={styles.terminal} data-keys="terminal" />;
  return (
    <div className={styles.terminal} data-keys="terminal">
      <pre className={styles.screen} tabIndex={lines ? undefined : 0} aria-label={`Terminal de ${session.title}`} data-canvas-scroll="">
        {(lines ? tail.slice(-lines) : tail).join('\n')}
        {terminal?.process === 'running' && terminal.screen === 'working' ? <span className={styles.caret} aria-hidden="true" /> : null}
      </pre>
      {!lines && terminal ? (
        <div className={styles.terminalbar}>
          <span className={styles.object}>{terminal.cwd}</span>
          <span className={styles.dim}>{terminal.size}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Una sesión nueva: Titi, a quién le hablas (solo se elige ahora) y el campo. */
function Welcome({ session, providers, onConfigure }: Pick<SessionNodeProps, 'session' | 'providers' | 'onConfigure'>) {
  return (
    <>
      <Titi size="lg" dot={false} />
      <p className={styles.welcome}>¿Qué le pides?</p>
      {providers && providers.length > 1 ? (
        <SegmentedControl
          aria-label="Agente de la sesión"
          size="sm"
          value={session.provider}
          onChange={(provider) => onConfigure?.({ provider })}
          options={providers.map((id) => ({ id, label: SESSION_PROVIDER_LABEL[id], icon: SESSION_PROVIDER_ICON[id] }))}
        />
      ) : null}
      <p className={styles.dim}>El agente se elige al crear la sesión; el modelo y los permisos, cuando quieras.</p>
    </>
  );
}

/**
 * Una sesión en el lienzo: un agente (o una terminal) con su conversación, lo que hace y lo que te pide.
 * Tres bandas de zoom sobre la misma caja: lejos dice quién es y qué necesita; a media distancia, qué
 * hace ahora; cerca, la conversación entera. Lo que te pide se resuelve desde las tres.
 *
 * El estado sale de `sessionState`: no se deduce aquí.
 *
 * @status alpha
 */
export const SessionNode = memo(function SessionNode({
  session,
  detail = 'near',
  onscreen = true,
  presence = 'present',
  onExited,
  selected = false,
  listening = false,
  onVoice,
  transcript,
  models,
  modelsNote,
  efforts,
  defaultDraft,
  onDraftChange,
  providers,
  onSend,
  onStop,
  onConfigure,
  onQueueRemove,
  onQueueSend,
  onQueueEdit,
  onOpenChanges,
  onPermission,
  onQuestion,
  onAction,
  actions,
  tree,
  attachable,
  onAttach,
  onPasteImage,
  terminalView,
  band,
  dropping,
  onDetach,
  onRedeliver,
  onReveal,
  className,
  ...rest
}: SessionNodeProps) {
  const state = sessionState(session);
  const pending = pendingDecisions(session);
  const step = runningStep(session);
  const said = lastSaid(session);
  const line = progressLine(session);
  const ticks = ticksOf(session);
  const handlers: DecisionHandlers = { onPermission, onQuestion, onAction: (action: SessionActionId) => onAction?.(action) };
  const fresh = session.messages.length === 0 && !session.terminal && !session.run;

  /* Con movimiento reducido no hay animación de salida que avise: se avisa al momento. */
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    if (presence === 'leaving' && reduced) onExited?.();
  }, [presence, reduced, onExited]);

  const label = [session.title, state.word, state.reason, SESSION_PROVIDER_LABEL[session.provider]].filter(Boolean).join(', ');

  const head = (
    <NodeHead
      icon={SESSION_PROVIDER_ICON[session.provider]}
      title={session.title}
      detail={detail}
      state={{ tone: state.tone, word: state.word, reason: state.reason, live: true, emphasize: state.needsYou }}
      age={session.updated}
      controls={
        <>
          {session.provider !== 'terminal' && session.terminal && onConfigure ? (
            <SegmentedControl aria-label="Vista" size="sm" iconOnly value={session.view} onChange={(view) => onConfigure({ view })} options={VIEWS} isDisabled={session.running} />
          ) : null}
          {actions}
        </>
      }
    />
  );

  const ear = listening ? (
    <p className={styles.ear}>
      <span className={styles.level} aria-hidden="true" />
      {transcript || 'Te escucho…'}
    </p>
  ) : null;

  let body: ReactNode;
  if (detail === 'far') {
    body = (
      <div className={styles.glance}>
        {ear ?? (state.reason ? <p className={styles.glancetext}>{state.reason}</p> : null)}
        {ticks ? <PlanTicks phases={ticks} /> : null}
        {session.changes && state.kind !== 'review' ? <p className={styles.nowmeta}>{changesLine(session.changes)}</p> : null}
        {state.needsYou || state.action ? <SessionDecision session={session} state={state} detail="far" pending={pending} {...handlers} /> : null}
      </div>
    );
  } else if (detail === 'mid') {
    body = (
      <div className={styles.now}>
        {ear}
        {step ? (
          <section>
            <p className={styles.label}>Ahora</p>
            <p className={styles.nowstep}>
              {step.type === 'agent' ? step.kind : toolVerb(step.name, 'running')} <span className={styles.mono}>{step.type === 'agent' ? step.prompt : step.detail}</span>
            </p>
          </section>
        ) : null}
        {session.view === 'terminal' ? (
          <TerminalView session={session} lines={7} onscreen={onscreen} />
        ) : session.run && !state.needsYou ? (
          <section className={styles.nowplan}>
            <p className={styles.label}>Checks</p>
            {session.run.checks.map((check) => {
              const checkState = runCheckState(check, session.run?.phase);
              return (
                <p key={check.name} className={styles.nowcheck} data-state={checkState}>
                  <span className={styles.mono}>{check.name}</span>
                  <span>{check.tests ? `${check.tests.passed}/${check.tests.total}` : CHECK_WORD[checkState]}</span>
                </p>
              );
            })}
          </section>
        ) : said && pending.length === 0 ? (
          <section>
            <p className={styles.label}>Lo último que dijo</p>
            <p className={styles.nowsaid}>{said.replaceAll('`', '')}</p>
          </section>
        ) : null}
        {line ? (
          <section className={styles.nowplan}>
            {ticks ? <PlanTicks phases={ticks} /> : null}
            <p className={styles.nowmeta}>{line}</p>
          </section>
        ) : null}
        {session.changes || session.queue?.length || session.attachments?.length ? (
          <div className={styles.nowfacts}>
            {session.changes ? (
              <span>
                <Icon name="file" size="lg" className={styles.stepicon} /> {session.changes.files} <span className={styles.add}>+{session.changes.added}</span>{' '}
                <span className={styles.del}>−{session.changes.removed}</span>
              </span>
            ) : null}
            {session.queue?.length ? (
              <span>
                <Icon name="clock" size="lg" className={styles.stepicon} /> {session.queue.length} en espera
              </span>
            ) : null}
            {session.attachments?.length ? (
              <span>
                <Icon name="layers" size="lg" className={styles.stepicon} /> {contextSummary(session.attachments).line}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className={styles.nowmeta}>
          {[session.run ? 'Phantom' : null, SESSION_PROVIDER_LABEL[session.provider], session.model ? modelLine(session) : null, session.duration].filter(Boolean).join(' · ')}
        </div>
        <SessionDecision session={session} state={state} detail="mid" pending={pending} {...handlers} />
      </div>
    );
  } else {
    body = (
      <OpenChangesContext.Provider value={onOpenChanges}>
        {tree ?? <SessionProgress session={session} />}
        {session.view === 'terminal' ? (
          (terminalView ?? <TerminalView session={session} onscreen={onscreen} />)
        ) : (
          <SessionThread session={session} empty={fresh ? <Welcome session={session} providers={providers} onConfigure={onConfigure} /> : <p className={styles.dim}>Sin conversación todavía.</p>} />
        )}
        {state.kind !== 'review' ? <SessionChangesStrip session={session} /> : null}
        <SessionContextStrip session={session} onDetach={onDetach} onRedeliver={onRedeliver} onReveal={onReveal} />
        <SessionDecision session={session} state={state} detail="near" pending={pending} {...handlers} />
        {session.view === 'chat' ? (
          <SessionComposer
            session={session}
            listening={listening}
            onVoice={onVoice}
            transcript={transcript}
            models={models}
            modelsNote={modelsNote}
            efforts={efforts}
            defaultDraft={defaultDraft}
            onDraftChange={onDraftChange}
            onQueueSend={onQueueSend}
            onQueueEdit={onQueueEdit}
            answering={pending[0]?.type === 'question'}
            onSend={(text) => {
              /* Con una pregunta pendiente, lo que escribes es la respuesta libre. */
              const [first] = pending;
              const question = first?.type === 'question' ? first.questions[0] : undefined;
              if (first && question && onQuestion) onQuestion(first.id, { [question.question]: text });
              else onSend?.(text);
            }}
            onStop={onStop}
            onConfigure={onConfigure}
            onQueueRemove={onQueueRemove}
            attachable={attachable}
            onAttach={onAttach}
            onPasteImage={onPasteImage}
          />
        ) : null}
      </OpenChangesContext.Provider>
    );
  }

  return (
    <article
      {...rest}
      aria-label={label}
      tabIndex={0}
      data-canvas-node=""
      data-task-id={session.id}
      data-detail={detail}
      data-tone={state.tone}
      data-needs={state.needsYou || undefined}
      data-selected={selected || undefined}
      data-listening={listening || undefined}
      data-presence={presence}
      className={cx(styles.node, className)}
      onAnimationEnd={(event) => {
        if (presence === 'leaving' && event.target === event.currentTarget) onExited?.();
        rest.onAnimationEnd?.(event);
      }}
    >
      {head}
      {/* Te escucha: el vórtice de la voz recorre el canto del nodo. */}
      <VoiceAura variant="border" active={listening} className={styles.voice} />
      {detail === 'far' ? null : band}
      {body}
      {dropping ? (
        <div className={styles.dropzone} data-detail={detail} role="status">
          <Icon name={dropping.kind === 'note' ? 'note' : 'image'} size="lg" />
          <span>
            Suelta para colgar «{dropping.title}»
            <br />
            entra en el contexto de {session.title}
          </span>
        </div>
      ) : null}
    </article>
  );
});

/**
 * Las piezas de dentro de una sesión: el hilo (mensajes y pasos), el plan o la ejecución, y la decisión.
 * Las monta `SessionNode`; no se usan sueltas. Estado: alpha.
 */
import { createContext, memo, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button as AriaButton, Disclosure, DisclosurePanel } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { StatusDot } from '../../components/Status/Status';
import { Spinner } from '../../components/Spinner/Spinner';
import { Titi } from '../../components/Titi/Titi';
import { Markdown } from '../canvas/markdown';
import type { CanvasDetail } from '../canvas/types';
import {
  ATTACHMENT_STAGE_TONE,
  ATTACHMENT_STAGE_WORD,
  ATTACHMENT_VIA_WORD,
  attachmentDetail,
  attachmentStage,
  contextSummary,
  BLOCKER_CATEGORY_LABEL,
  changesLine,
  formatTokens,
  toolIcon,
  toolVerb,
  type AgentPart,
  type DelegationPart,
  type PermissionPart,
  type QuestionPart,
  runCheckState,
  shownParts,
  type RunCheckState,
  type Session,
  type SessionActionId,
  type SessionMessage,
  type SessionPart,
  type SessionPhase,
  type SessionRun,
  type SessionState,
  type StepStatus,
  type ToolPart,
} from './model';
import * as styles from './SessionNode.css';

/* ---------- Texto ---------- */

/** Texto del agente en Markdown: el renderizador de las notas (negrita, listas, código, citas, enlaces). */
const Prose = memo(function Prose({ text }: { text: string }) {
  return <Markdown source={text} className={`${styles.prose} ${styles.markdown}`} />;
});

/* ---------- Pasos ---------- */

function StepMark({ status }: { status: StepStatus }) {
  if (status === 'running') return <Spinner size="sm" label="En curso" className={styles.spin} />;
  if (status === 'error') return <Icon name="error" size="sm" label="Falló" className={styles.bad} />;
  if (status === 'stopped') return <span className={styles.dim}>Detenida</span>;
  return null;
}

function StepHead({ name, detail, status, diff }: { name: string; detail: string; status: StepStatus; diff?: ToolPart['diff'] }) {
  return (
    <>
      <Icon name={toolIcon(name)} size="sm" className={styles.stepicon} />
      <span className={styles.verb} data-live={status === 'running' || undefined}>
        {toolVerb(name, status)}
      </span>
      <span className={styles.object} title={detail}>
        {detail}
      </span>
      {diff ? (
        <span className={styles.diff}>
          <span className={styles.add}>+{diff.added}</span> <span className={styles.del}>−{diff.removed}</span>
        </span>
      ) : null}
      <StepMark status={status} />
    </>
  );
}

/**
 * Abrir el visor de cambios de la sesión; con ruta, en ese archivo. Lo da `SessionNode` cuando hay visor: la
 * franja de archivos y los pasos que editaron pasan a abrirlo.
 */
export const OpenChangesContext = createContext<((path?: string) => void) | undefined>(undefined);

const EDITS = /^(edit|multiedit|write)$/i;

/** Un paso. Si trae salida, se abre para verla; si editó un archivo y hay visor, lo abre en él. */
const ToolRow = memo(function ToolRow({ part }: { part: ToolPart }) {
  const openChanges = useContext(OpenChangesContext);
  if (!part.output && openChanges && part.status === 'done' && EDITS.test(part.name)) {
    return (
      <AriaButton className={styles.step} data-fold="" onPress={() => openChanges(part.detail)}>
        <StepHead {...part} />
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
    );
  }
  if (!part.output) {
    return (
      <div className={styles.step}>
        <StepHead {...part} />
      </div>
    );
  }
  return (
    <Disclosure className={styles.fold}>
      <AriaButton slot="trigger" className={styles.step} data-fold="">
        <StepHead {...part} />
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.foldbody}>
        <pre className={styles.output}>{part.output}</pre>
      </DisclosurePanel>
    </Disclosure>
  );
});

/** Subagente: quién es, qué se le pidió y su paso vivo. El historial entero se abre. */
const AgentRow = memo(function AgentRow({ part }: { part: AgentPart }) {
  const live = part.steps.find((step) => step.status === 'running');
  return (
    <Disclosure className={styles.agent}>
      <AriaButton slot="trigger" className={styles.step} data-fold="">
        <Icon name="bot" size="sm" className={styles.stepicon} />
        <span className={styles.verb} data-live={part.status === 'running' || undefined}>
          {part.kind}
        </span>
        <span className={styles.object} data-plain="" title={part.prompt}>
          {part.prompt}
        </span>
        <span className={styles.dim}>
          {part.total} {part.total === 1 ? 'paso' : 'pasos'}
        </span>
        <StepMark status={part.status} />
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      {live ? (
        <div className={styles.step} data-nested="">
          <StepHead {...live} />
        </div>
      ) : null}
      <DisclosurePanel className={styles.foldbody}>
        {part.steps
          .filter((step) => step !== live)
          .map((step) => (
            <div key={step.id} className={styles.step} data-nested="">
              <StepHead {...step} />
            </div>
          ))}
        {part.text ? <p className={styles.said}>{part.text}</p> : null}
      </DisclosurePanel>
    </Disclosure>
  );
});

const ANSWER_WORD: Record<Exclude<PermissionPart['status'], 'pending'>, string> = {
  allowed: 'Permitido',
  always: 'Permitido siempre',
  denied: 'Rechazado',
  cancelled: 'Sin respuesta',
};

/** Una decisión ya resuelta deja una línea en el hilo. La pendiente vive en el muelle. */
function Resolved({ part }: { part: PermissionPart | QuestionPart }) {
  if (part.status === 'pending') return null;
  if (part.type === 'permission') {
    return (
      <div className={styles.step}>
        <Icon name="lock" size="sm" className={styles.stepicon} />
        <span className={styles.verb}>{ANSWER_WORD[part.status]}</span>
        <span className={styles.object} title={part.detail}>
          {part.detail}
        </span>
      </div>
    );
  }
  const answer = part.answers ? Object.values(part.answers).join(' · ') : null;
  return (
    <div className={styles.step}>
      <Icon name="info" size="sm" className={styles.stepicon} />
      <span className={styles.verb}>{part.status === 'answered' ? 'Respondiste' : 'Sin responder'}</span>
      <span className={styles.object} data-plain="">
        {answer ?? 'El agente sigue con su criterio'}
      </span>
    </div>
  );
}

/** Más de tres pasos seguidos y ya hechos se recogen en una frase. */
const FOLD_AFTER = 3;

function StepGroup({ parts }: { parts: (ToolPart | AgentPart)[] }) {
  const rows = parts.map((part) => (part.type === 'agent' ? <AgentRow key={part.id} part={part} /> : <ToolRow key={part.id} part={part} />));
  const settled = parts.every((part) => part.status !== 'running');
  if (parts.length <= FOLD_AFTER || !settled) return <div className={styles.steps}>{rows}</div>;
  const failed = parts.filter((part) => part.status === 'error').length;
  return (
    <Disclosure className={styles.fold}>
      <AriaButton slot="trigger" className={styles.step} data-fold="">
        <Icon name="layers" size="sm" className={styles.stepicon} />
        <span className={styles.verb}>{parts.length} pasos</span>
        {failed > 0 ? <span className={styles.bad}>con fallos</span> : null}
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.steps}>{rows}</DisclosurePanel>
    </Disclosure>
  );
}

/* ---------- Mensajes ---------- */

type Block = { kind: 'steps'; key: string; parts: (ToolPart | AgentPart)[] } | { kind: 'part'; key: string; part: SessionPart };

/** Junta los pasos seguidos en un grupo. */
function blocksOf(parts: readonly SessionPart[]): Block[] {
  const blocks: Block[] = [];
  parts.forEach((part, index) => {
    const last = blocks[blocks.length - 1];
    if (part.type === 'tool' || part.type === 'agent') {
      if (last?.kind === 'steps') last.parts.push(part);
      else blocks.push({ kind: 'steps', key: `s${index}`, parts: [part] });
    } else blocks.push({ kind: 'part', key: `p${index}`, part });
  });
  return blocks;
}

const LANE_WORD: Record<DelegationPart['lane'], string> = { direct: 'Tarea directa', coordinated: 'Card coordinada', live: 'En vivo', inspect: 'Solo lectura' };
const RUN_STEPS = ['agent', 'checks', 'judge'] as const;
const RUN_STEP_WORD: Record<(typeof RUN_STEPS)[number], string> = { agent: 'Ejecución', checks: 'Verificación', judge: 'Juez' };
const OUTCOME_WORD: Record<NonNullable<DelegationPart['outcome']>, string> = { completed: 'Aceptada', blocked: 'Bloqueada', cancelled: 'Cancelada' };

/** En qué va cada tramo de la ejecución, según la fase viva. */
function runStep(step: (typeof RUN_STEPS)[number], run: SessionRun | undefined, outcome: DelegationPart['outcome']): SessionPhase['status'] {
  if (outcome === 'completed') return 'done';
  const order = { waiting: -1, agent: 0, repair: 0, children: 0, checks: 1, judge: 2, completed: 3, blocked: -2, cancelled: -2 } as const;
  const at = run ? order[run.phase] : -1;
  const index = RUN_STEPS.indexOf(step);
  if (at === -2) {
    /* Bloqueada: lo que falló es el tramo de su categoría. */
    const failed = run?.blocker?.category === 'judge' ? 2 : run?.blocker?.category === 'work' ? 1 : 0;
    return index < failed ? 'done' : index === failed ? 'blocked' : 'pending';
  }
  return index < at ? 'done' : index === at ? 'running' : 'pending';
}

/**
 * Delegó en Phantom: la tarjeta de la tarea dentro del hilo. Titi la firma (es Phantom quien ejecuta); dice qué
 * se pidió, por qué carril y en qué tramo va. El detalle entero está en la franja de arriba.
 */
function Delegation({ part, run }: { part: DelegationPart; run?: SessionRun }) {
  const live = run?.taskId === part.taskId ? run : undefined;
  const blocked = part.outcome === 'blocked' || live?.phase === 'blocked';
  const passed = live?.checks.filter((check) => check.passed === true).length ?? 0;
  return (
    <div className={styles.delegation} data-blocked={blocked || undefined}>
      <div className={styles.delegationhead}>
        <Titi size="sm" dot={false} mood={blocked ? 'error' : part.outcome === 'completed' ? 'done' : live ? 'working' : 'idle'} live={live != null && !blocked} />
        <span className={styles.verb}>Delegó en Phantom</span>
        <span className={styles.dim}>
          {LANE_WORD[part.lane]} · <span className={styles.mono}>{part.taskId}</span>
        </span>
      </div>
      <p className={styles.prose}>{part.goal}</p>
      <div className={styles.runsteps}>
        {RUN_STEPS.map((step) => {
          const status = runStep(step, live, part.outcome);
          return (
            <span key={step} className={styles.runstep} data-status={status}>
              <span className={styles.tick} data-status={status} />
              {RUN_STEP_WORD[step]}
              {step === 'checks' && live && live.checks.length > 0 ? ` ${passed}/${live.checks.length}` : null}
            </span>
          );
        })}
      </div>
      <p className={styles.dim}>
        {[part.outcome ? OUTCOME_WORD[part.outcome] : live?.activity, live && live.round > 1 ? `ronda ${live.round}` : null, part.model].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
}

/**
 * Un mensaje del hilo. Con `memo`, un hilo largo solo vuelve a pintar el mensaje que cambia (el que se
 * transmite): la fuente entrega el mismo objeto para los que siguen igual.
 */
const Message = memo(function Message({ message, run }: { message: SessionMessage; run?: SessionRun }) {
  if (message.role === 'user') {
    const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
    return <div className={styles.mine}>{text}</div>;
  }
  /* Sin el cierre `memoria: noop`; si era lo único que había, no queda una burbuja vacía. */
  const blocks = blocksOf(shownParts(message));
  if (blocks.length === 0 && message.parts.length > 0 && (message.status === 'done' || message.status === 'streaming')) return null;
  return (
    <div className={styles.reply}>
      {blocks.map((block) => {
        if (block.kind === 'steps') return <StepGroup key={block.key} parts={block.parts} />;
        const { part } = block;
        if (part.type === 'text') return <Prose key={block.key} text={part.text} />;
        if (part.type === 'notice') {
          return (
            <p key={block.key} className={styles.notice}>
              <Icon name="info" size="sm" /> {part.text}
            </p>
          );
        }
        if (part.type === 'thinking') {
          return (
            <Disclosure key={block.key} className={styles.fold}>
              <AriaButton slot="trigger" className={styles.step} data-fold="">
                <Icon name="sparkles" size="sm" className={styles.stepicon} />
                <span className={styles.verb}>Razonamiento</span>
                <Icon name="chevron-right" size="sm" className={styles.chevron} />
              </AriaButton>
              <DisclosurePanel className={styles.foldbody}>
                <p className={styles.said}>{part.text}</p>
              </DisclosurePanel>
            </Disclosure>
          );
        }
        if (part.type === 'permission' || part.type === 'question') return <Resolved key={block.key} part={part} />;
        if (part.type === 'delegation') return <Delegation key={block.key} part={part} run={run} />;
        return null;
      })}
      {message.status === 'stopped' ? <p className={styles.notice}>Respuesta detenida</p> : null}
      {message.status === 'error' ? (
        <p className={styles.notice} data-tone="error">
          <Icon name="error" size="sm" /> {message.error ?? 'El turno falló'}
        </p>
      ) : null}
      {message.status === 'done' && message.usage ? (
        <p className={styles.usage}>{[message.usage.duration, message.usage.cost].filter(Boolean).join(' · ')}</p>
      ) : null}
    </div>
  );
});

/** A cuánto del final se sigue considerando «abajo». */
const PINNED = 48;

/** El hilo. Sigue al final solo si ya estabas al final: nunca te arranca de lo que lees. */
export function SessionThread({ session, empty }: { session: Session; empty?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [away, setAway] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [session.messages, session.compactionFailed]);

  if (session.messages.length === 0) return <div className={styles.threadempty}>{empty}</div>;

  return (
    <div className={styles.threadwrap}>
      <div
        ref={ref}
        className={styles.thread}
        role="log"
        aria-label={`Conversación de ${session.title}`}
        tabIndex={0}
        data-canvas-scroll=""
        onScroll={(event) => {
          const el = event.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < PINNED;
          setAway(!pinned.current);
        }}
      >
        {session.messages.map((message) => (
          <Message key={message.id} message={message} run={session.run} />
        ))}
        {session.compactionFailed ? (
          <p className={styles.notice} data-tone="error" role="status">
            <Icon name="error" size="sm" /> No se pudo compactar el contexto{session.compactionFailed.at ? ` (${session.compactionFailed.at})` : ''}: {session.compactionFailed.reason}. La conversación sigue completa.
          </p>
        ) : null}
      </div>
      {away ? (
        <Button
          className={styles.tobottom}
          variant="secondary"
          size="sm"
          shape="pill"
          icon="chevron-down"
          onPress={() => {
            const el = ref.current;
            if (el) el.scrollTop = el.scrollHeight;
          }}
        >
          Ir al final
        </Button>
      ) : null}
    </div>
  );
}

/* ---------- Plan y ejecución ---------- */

const PHASE_WORD: Record<SessionPhase['status'], string> = { pending: 'pendiente', running: 'en curso', done: 'hecha', blocked: 'bloqueada' };

/** Marcas del plan: una por fase. La palabra la dice quien las contiene. */
export function PlanTicks({ phases }: { phases: readonly { id: string; status: SessionPhase['status'] }[] }) {
  return (
    <span className={styles.ticks} aria-hidden="true">
      {phases.map((phase) => (
        <span key={phase.id} className={styles.tick} data-status={phase.status} />
      ))}
    </span>
  );
}

const CHILD_PHASE: Record<NonNullable<SessionRun['children']>[number]['status'], SessionPhase['status']> = {
  ready: 'pending',
  running: 'running',
  verifying: 'running',
  recovering: 'running',
  completed: 'done',
  blocked: 'blocked',
  cancelled: 'pending',
  expired: 'pending',
  superseded: 'pending',
};

const CHILD_WORD: Record<NonNullable<SessionRun['children']>[number]['status'], string> = {
  ready: 'En cola',
  running: 'En curso',
  verifying: 'Verificando',
  recovering: 'Recuperando',
  completed: 'Aceptado',
  blocked: 'Bloqueado',
  cancelled: 'Cancelado',
  expired: 'Caducado',
  superseded: 'Sustituido',
};

function CheckGlyph({ state }: { state: RunCheckState }) {
  if (state === 'running') return <Spinner size="sm" className={styles.spin} />;
  return <Icon name={state === 'passed' ? 'check' : state === 'failed' ? 'x' : 'clock'} size="sm" className={state === 'failed' ? styles.bad : styles.stepicon} />;
}

/** Fases para las marcas: las del plan o, en una card coordinada, sus hijos. */
export function ticksOf(session: Session): { id: string; status: SessionPhase['status'] }[] | undefined {
  if (session.run?.children) return session.run.children.map((child) => ({ id: child.key, status: CHILD_PHASE[child.status] }));
  return session.plan;
}

/** Una línea que resume el plan o la ejecución: sirve a las tres bandas. */
export function progressLine(session: Session): string | undefined {
  const { run, plan } = session;
  if (run) {
    const passed = run.checks.filter((check) => check.passed === true).length;
    const checks = run.checks.length > 0 ? `${passed}/${run.checks.length} checks` : null;
    const round = run.round > 1 ? `Ronda ${run.round}` : null;
    const children = run.children ? `${run.children.filter((child) => child.status === 'completed').length} de ${run.children.length} hijos` : null;
    return [children, round, checks].filter(Boolean).join(' · ') || undefined;
  }
  if (!plan || plan.length === 0) return undefined;
  const current = plan.findIndex((phase) => phase.status === 'running' || phase.status === 'blocked');
  const done = plan.filter((phase) => phase.status === 'done').length;
  return current >= 0 ? `Fase ${current + 1} de ${plan.length} · ${plan[current]!.title}` : `${done} de ${plan.length} fases`;
}

/** La franja de plan de la banda cercana: el plan declarado o la ejecución del harness con sus checks. */
export function SessionProgress({ session }: { session: Session }) {
  const { run, plan } = session;
  const line = progressLine(session);
  const ticks = ticksOf(session);
  if (!line && !run) return null;
  const used = run?.budget ? Math.min(100, Math.round((run.budget.tokensSpent / run.budget.maxTokens) * 100)) : null;

  return (
    <Disclosure className={styles.progress}>
      <AriaButton slot="trigger" className={styles.progresshead} isDisabled={!run && !plan}>
        {ticks ? <PlanTicks phases={ticks} /> : null}
        <span className={styles.progressline}>{line ?? run?.goal}</span>
        {run?.budget ? (
          <span className={styles.dim} data-over={used != null && used >= 100 ? '' : undefined}>
            {formatTokens(run.budget.tokensSpent)} / {formatTokens(run.budget.maxTokens)}
          </span>
        ) : null}
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.progressbody}>
        {run ? (
          <>
            <p className={styles.label}>
              {run.lane === 'coordinated' ? 'Card coordinada' : run.lane === 'live' ? 'En vivo' : run.lane === 'inspect' ? 'Inspección' : 'Tarea directa'} · <span className={styles.mono}>{run.taskId}</span>
            </p>
            {run.children?.map((child) => (
              <div key={child.key} className={styles.step}>
                <span className={styles.tick} data-status={CHILD_PHASE[child.status]} />
                <span className={styles.verb}>{child.key}</span>
                <span className={styles.object} data-plain="">
                  {child.activity ?? CHILD_WORD[child.status]}
                </span>
              </div>
            ))}
            {run.checks.map((check) => (
              <div key={check.name} className={styles.step}>
                <CheckGlyph state={runCheckState(check, run.phase)} />
                <span className={styles.object}>{check.name}</span>
                {check.tests ? (
                  <span className={styles.dim}>
                    {check.tests.passed}/{check.tests.total}
                  </span>
                ) : null}
              </div>
            ))}
          </>
        ) : (
          plan?.map((phase, index) => (
            <div key={phase.id} className={styles.step}>
              <span className={styles.tick} data-status={phase.status} />
              <span className={styles.verb}>
                {index + 1}. {phase.title}
              </span>
              <span className={styles.dim}>{PHASE_WORD[phase.status]}</span>
            </div>
          ))
        )}
      </DisclosurePanel>
    </Disclosure>
  );
}

/* ---------- Archivos modificados ---------- */

/** Lo que la sesión ha tocado hasta ahora: una línea que se abre en la lista de archivos con sus líneas. */
export function SessionChangesStrip({ session }: { session: Session }) {
  const openChanges = useContext(OpenChangesContext);
  const changes = session.changes;
  if (!changes) return null;
  /* Con visor, la franja lo abre: la lista de archivos es su índice. */
  if (openChanges) {
    return (
      <div className={styles.progress}>
        <AriaButton className={styles.progresshead} onPress={() => openChanges()}>
          <Icon name="file" size="sm" className={styles.stepicon} />
          <span className={styles.progressline}>
            {changes.files} {changes.files === 1 ? 'archivo modificado' : 'archivos modificados'}
          </span>
          <span className={styles.diff}>
            <span className={styles.add}>+{changes.added}</span> <span className={styles.del}>−{changes.removed}</span>
          </span>
          <Icon name="chevron-right" size="sm" className={styles.chevron} />
        </AriaButton>
      </div>
    );
  }
  return (
    <Disclosure className={styles.progress}>
      <AriaButton slot="trigger" className={styles.progresshead} isDisabled={!changes.list?.length}>
        <Icon name="file" size="sm" className={styles.stepicon} />
        <span className={styles.progressline}>
          {changes.files} {changes.files === 1 ? 'archivo modificado' : 'archivos modificados'}
        </span>
        <span className={styles.diff}>
          <span className={styles.add}>+{changes.added}</span> <span className={styles.del}>−{changes.removed}</span>
        </span>
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.progressbody}>
        {changes.list?.map((file) => (
          <div key={file.path} className={styles.step}>
            <span className={styles.object} title={file.path}>
              {file.path}
            </span>
            {file.kind ? <span className={styles.dim}>{file.kind === 'new' ? 'nuevo' : 'borrado'}</span> : null}
            {file.added != null || file.removed != null ? (
              <span className={styles.diff}>
                <span className={styles.add}>+{file.added ?? 0}</span> <span className={styles.del}>−{file.removed ?? 0}</span>
              </span>
            ) : null}
          </div>
        ))}
      </DisclosurePanel>
    </Disclosure>
  );
}

export { changesLine };

/* ---------- Contexto ---------- */

export interface ContextHandlers {
  /** Quitar la pieza del contexto: deja de entregarse; el objeto sigue en el lienzo, suelto. */
  onDetach?: (id: string) => void;
  /** Volver a entregar lo que no llegó. */
  onRedeliver?: (id: string) => void;
  /** Ir al objeto en el lienzo. */
  onReveal?: (id: string) => void;
}

/** Cómo se cuelga algo: lo mismo en la sección vacía y en la documentación. */
export const ATTACH_HINT = 'Suelta una nota o imagen encima, pégala en el campo o escribe @ y su nombre.';

/**
 * La sección «Contexto»: lo colgado de la sesión, y por cada pieza qué recibió el agente y en qué turno, qué
 * está pendiente y qué cambió desde que lo leyó. Se abre sola si algo no llegó.
 */
export function SessionContextStrip({ session, onDetach, onRedeliver, onReveal }: { session: Session } & ContextHandlers) {
  const attachments = session.attachments;
  if (!attachments) return null;
  const summary = contextSummary(attachments);
  return (
    <Disclosure className={styles.progress} defaultExpanded={summary.failed > 0}>
      <AriaButton slot="trigger" className={styles.progresshead}>
        <Icon name="layers" size="sm" className={styles.stepicon} />
        <span className={styles.progressline}>
          Contexto <span className={styles.ctxsummary}>{attachments.length ? summary.line : 'nada colgado'}</span>
        </span>
        {summary.failed ? <Icon name="error" size="sm" className={styles.bad} /> : summary.unsent ? <StatusDot status="attention" /> : null}
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.progressbody}>
        {attachments.length ? (
          <ul className={styles.ctxlist} aria-label="Lo colgado de la sesión">
            {attachments.map((attachment) => {
              const stage = attachmentStage(attachment);
              return (
                <li key={attachment.id} className={styles.ctxitem} data-stage={stage}>
                  <Icon name={attachment.kind === 'note' ? 'note' : 'image'} size="sm" className={styles.stepicon} />
                  <div className={styles.ctxmain}>
                    <p className={styles.ctxtitle}>
                      {onReveal ? (
                        <AriaButton className={styles.ctxlink} onPress={() => onReveal(attachment.id)} aria-label={`Ir a ${attachment.title} en el lienzo`}>
                          {attachment.title}
                        </AriaButton>
                      ) : (
                        attachment.title
                      )}
                    </p>
                    <p className={styles.ctxmeta}>
                      <span className={styles.ctxstage} data-tone={stage === 'failed' ? 'error' : undefined}>
                        {stage === 'received' ? (
                          <Icon name="check" size="sm" className={styles.stepicon} />
                        ) : stage === 'failed' ? (
                          <Icon name="error" size="sm" className={styles.bad} />
                        ) : (
                          <StatusDot status={ATTACHMENT_STAGE_TONE[stage]} live={stage === 'sending'} />
                        )}
                        {ATTACHMENT_STAGE_WORD[stage]}
                      </span>
                      <span>{attachmentDetail(attachment, session)}</span>
                      <span>{ATTACHMENT_VIA_WORD[attachment.via]}</span>
                    </p>
                  </div>
                  {stage === 'failed' ? (
                    <Button size="sm" variant="secondary" onPress={() => onRedeliver?.(attachment.id)} aria-label={`Reintentar ${attachment.title}`}>
                      Reintentar
                    </Button>
                  ) : null}
                  <IconButton icon="x" size="sm" aria-label={`Quitar ${attachment.title} del contexto`} onPress={() => onDetach?.(attachment.id)} />
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className={styles.dim}>{ATTACH_HINT}</p>
      </DisclosurePanel>
    </Disclosure>
  );
}

/* ---------- La decisión ---------- */

export type PermissionDecision = 'allow' | 'always' | 'deny';

export interface DecisionHandlers {
  onPermission?: (requestId: string, decision: PermissionDecision) => void;
  /** `null`: omitir; el agente sigue con su criterio. */
  onQuestion?: (requestId: string, answers: Record<string, string> | null) => void;
  onAction?: (action: SessionActionId) => void;
}

/** Botón a la escala del plano: en las bandas media y lejana un `Button` normal no se alcanza. */
function Act({ children, quiet, onPress }: { children: ReactNode; quiet?: boolean; onPress?: () => void }) {
  return (
    <AriaButton className={styles.act} data-quiet={quiet || undefined} onPress={onPress}>
      {children}
    </AriaButton>
  );
}

interface DecisionProps extends DecisionHandlers {
  session: Session;
  state: SessionState;
  detail: CanvasDetail;
  /** Todas las pendientes: se enseña la primera. */
  pending: (PermissionPart | QuestionPart)[];
}

/**
 * El muelle: lo único que te pide algo, una cosa a la vez. Es la misma pieza en las tres bandas; cambia
 * cuánto cuenta, no dónde está ni qué botón lo resuelve.
 */
export function SessionDecision({ session, state, detail, pending, onPermission, onQuestion, onAction }: DecisionProps) {
  const near = detail === 'near';
  const [first] = pending;
  const counter = pending.length > 1 ? <span className={styles.counter}>1 de {pending.length}</span> : null;
  /* En la banda cercana, los controles del sistema; más lejos, botones a la escala del plano. */
  const button = (label: string, onPress: (() => void) | undefined, kind: 'main' | 'quiet' = 'quiet') =>
    near ? (
      <Button key={label} size="sm" variant={kind === 'main' ? 'secondary' : 'ghost'} onPress={onPress}>
        {label}
      </Button>
    ) : (
      <Act key={label} quiet={kind === 'quiet'} onPress={onPress}>
        {label}
      </Act>
    );

  /* Lejos solo cabe el verbo. Lo que puede romper algo no se aprueba a ciegas: desde lejos, se va a verlo. */
  if (detail === 'far') {
    if (!state.action) return null;
    const blind = first?.type === 'permission' && state.action.id === 'allow' ? first : undefined;
    return (
      <section className={styles.dock} data-tone={state.needsYou ? state.tone : undefined} aria-label={state.word}>
        <div className={styles.dockactions}>
          {blind ? button(state.action.label, () => onPermission?.(blind.id, 'allow'), 'main') : button(state.action.label, () => onAction?.(first ? 'open' : state.action!.id), 'main')}
          {blind ? button('No', () => onPermission?.(blind.id, 'deny')) : null}
          {counter}
        </div>
      </section>
    );
  }

  if (first?.type === 'permission') {
    return (
      <section className={styles.dock} data-tone="attention" aria-label="Permiso pendiente">
        <header className={styles.dockhead}>
          <span className={styles.dockword}>Permiso · {first.tool}</span>
          {first.danger ? <span className={styles.bad}>Puede romper algo</span> : null}
          {counter}
        </header>
        {first.reason ? <p className={styles.docktext}>{first.reason}</p> : null}
        <pre className={styles.dockobject}>{first.detail}</pre>
        <div className={styles.dockactions}>
          {button(near ? 'Sí, esta vez' : 'Permitir', () => onPermission?.(first.id, 'allow'), 'main')}
          {near && !first.danger ? button('Siempre en esta conversación', () => onPermission?.(first.id, 'always')) : null}
          {button('No', () => onPermission?.(first.id, 'deny'))}
        </div>
      </section>
    );
  }

  if (first?.type === 'question') {
    const [question] = first.questions;
    if (!question) return null;
    return (
      <section className={styles.dock} data-tone="attention" aria-label="Pregunta pendiente">
        <header className={styles.dockhead}>
          <span className={styles.dockword}>{question.header ?? 'Pregunta'}</span>
          {counter}
        </header>
        <p className={styles.docktext} data-strong="">
          {question.question}
        </p>
        <div className={styles.options}>
              {question.options.map((option) => (
                <AriaButton key={option.label} className={styles.option} onPress={() => onQuestion?.(first.id, { [question.question]: option.label })}>
                  <span className={styles.optionlabel}>{option.label}</span>
                  {near && option.description ? <span className={styles.optiontext}>{option.description}</span> : null}
                </AriaButton>
              ))}
        </div>
        {near ? (
          <div className={styles.dockactions}>
            <span className={styles.dim}>O escribe tu respuesta abajo.</span>
            {button('Omitir', () => onQuestion?.(first.id, null))}
          </div>
        ) : null}
      </section>
    );
  }

  const blocker = session.run?.blocker;
  if (blocker && (state.kind === 'failed' || state.kind === 'needs-you')) {
    return (
      <section className={styles.dock} data-tone={state.tone} aria-label="Bloqueo">
        <header className={styles.dockhead}>
          <span className={styles.dockword}>{BLOCKER_CATEGORY_LABEL[blocker.category]}</span>
        </header>
        <p className={styles.docktext} data-strong="">
          {blocker.summary}
        </p>
        {blocker.remedy ? <p className={styles.docktext}>{blocker.remedy}</p> : null}
        {near && blocker.commands?.length ? <pre className={styles.dockobject}>{blocker.commands.join('\n')}</pre> : null}
        <div className={styles.dockactions}>
          {button('Resolver', () => onAction?.('resolve'), 'main')}
          {near ? button('Abrir en Phantom', () => onAction?.('open')) : null}
        </div>
      </section>
    );
  }

  if (state.kind === 'screen-approval') {
    return (
      <section className={styles.dock} data-tone="attention" aria-label="Pregunta en la terminal">
        <p className={styles.docktext} data-strong="">
          {state.reason}
        </p>
        <div className={styles.dockactions}>
          {button('Sí', () => onAction?.('allow'), 'main')}
          {button('No', () => onAction?.('deny'))}
          {!near ? button('Ver', () => onAction?.('open')) : null}
        </div>
      </section>
    );
  }

  if (state.kind === 'review' && session.changes) {
    const { files, added, removed } = session.changes;
    return (
      <section className={styles.dock} aria-label="Cambios para revisar">
        <p className={styles.docktext} data-strong="">
          Terminó: {files} {files === 1 ? 'archivo' : 'archivos'}, <span className={styles.add}>+{added}</span> <span className={styles.del}>−{removed}</span>
        </p>
        <div className={styles.dockactions}>
          {button('Revisar cambios', () => onAction?.('review'), 'main')}
          {near ? button('Incorporar', () => onAction?.('resolve')) : null}
        </div>
      </section>
    );
  }

  /* Lo demás que tiene verbo (reconectar, reintentar, reanudar, ver): una línea y su botón. */
  if (!state.action) return null;
  if (near && !state.needsYou && state.kind !== 'offline' && state.kind !== 'stopped' && state.kind !== 'pending-close') return null;
  return (
    <section className={styles.dock} data-tone={state.needsYou ? state.tone : undefined} data-line="" aria-label={state.word}>
      {state.reason ? <p className={styles.docktext}>{state.reason}</p> : null}
      <div className={styles.dockactions}>{button(state.action.label, () => onAction?.(state.action!.id), 'main')}</div>
    </section>
  );
}

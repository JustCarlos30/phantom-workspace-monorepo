/**
 * Las piezas de dentro de una sesión: el hilo (mensajes y pasos), el plan o la ejecución, y la decisión.
 * Las monta `SessionNode`; no se usan sueltas. Estado: alpha.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button as AriaButton, Disclosure, DisclosurePanel } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { Spinner } from '../../components/Spinner/Spinner';
import type { CanvasDetail } from '../canvas/types';
import {
  BLOCKER_CATEGORY_LABEL,
  formatTokens,
  toolIcon,
  toolVerb,
  type AgentPart,
  type PermissionPart,
  type QuestionPart,
  type RunCheck,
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
import styles from './SessionNode.module.css';

/* ---------- Texto ---------- */

/** Texto del agente: párrafos y `código` en línea. Sin Markdown completo: eso es del motor de la app. */
function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index} className={styles.prose}>
          {paragraph.split('`').map((chunk, at) => (at % 2 === 1 ? <code key={at} className={styles.code}>{chunk}</code> : chunk))}
        </p>
      ))}
    </>
  );
}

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

/** Un paso. Si trae salida, se abre para verla. */
function ToolRow({ part }: { part: ToolPart }) {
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
}

/** Subagente: quién es, qué se le pidió y su paso vivo. El historial entero se abre. */
function AgentRow({ part }: { part: AgentPart }) {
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
}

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

function Message({ message }: { message: SessionMessage }) {
  if (message.role === 'user') {
    const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
    return <div className={styles.mine}>{text}</div>;
  }
  return (
    <div className={styles.reply}>
      {blocksOf(message.parts).map((block) => {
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
}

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
  }, [session.messages]);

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
          <Message key={message.id} message={message} />
        ))}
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
  pending: 'pending',
  running: 'running',
  completed: 'done',
  blocked: 'blocked',
  failed: 'blocked',
  skipped: 'pending',
  cancelled: 'pending',
};

const CHILD_WORD: Record<NonNullable<SessionRun['children']>[number]['status'], string> = {
  pending: 'En cola',
  running: 'En curso',
  completed: 'Aceptado',
  blocked: 'Bloqueado',
  failed: 'Falló',
  skipped: 'Omitido',
  cancelled: 'Cancelado',
};

function CheckGlyph({ state }: { state: RunCheck['state'] }) {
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
    const passed = run.checks.filter((check) => check.state === 'passed').length;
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
  const used = run?.budget ? Math.min(100, Math.round((run.budget.usedTokens / run.budget.maxTokens) * 100)) : null;

  return (
    <Disclosure className={styles.progress}>
      <AriaButton slot="trigger" className={styles.progresshead} isDisabled={!run && !plan}>
        {ticks ? <PlanTicks phases={ticks} /> : null}
        <span className={styles.progressline}>{line ?? run?.goal}</span>
        {run?.budget ? (
          <span className={styles.dim} data-over={used != null && used >= 100 ? '' : undefined}>
            {formatTokens(run.budget.usedTokens)} / {formatTokens(run.budget.maxTokens)}
          </span>
        ) : null}
        <Icon name="chevron-right" size="sm" className={styles.chevron} />
      </AriaButton>
      <DisclosurePanel className={styles.progressbody}>
        {run ? (
          <>
            <p className={styles.label}>
              {run.lane === 'coordinated' ? 'Card coordinada' : run.lane === 'live' ? 'En vivo' : 'Tarea directa'} · <span className={styles.mono}>{run.taskId}</span>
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
                <CheckGlyph state={check.state} />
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
  if (near && !state.needsYou && state.kind !== 'offline' && state.kind !== 'stopped') return null;
  return (
    <section className={styles.dock} data-tone={state.needsYou ? state.tone : undefined} data-line="" aria-label={state.word}>
      {state.reason ? <p className={styles.docktext}>{state.reason}</p> : null}
      <div className={styles.dockactions}>{button(state.action.label, () => onAction?.(state.action!.id), 'main')}</div>
    </section>
  );
}

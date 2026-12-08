import { useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Row } from '../../components/Row/Row';
import { Spinner } from '../../components/Spinner/Spinner';
import type { StatusKey } from '../../components/Status/Status';
import { Titi, type TitiMood } from '../../components/Titi/Titi';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../internal/cx';
import { InlineMarkdown, Markdown } from '../canvas/markdown';
import { commandOf, type CommandId } from './commands';
import { instrument } from './Instrument.css';
import * as styles from './Phantom.css';

/** Cómo va un paso de Phantom en la mesa. */
export type PhantomStepStatus = 'running' | 'done' | 'error' | 'approval' | 'rejected';

/** Un paso: un comando del registro que Phantom ejecutó (o quiere ejecutar) en la mesa. */
export interface PhantomStep {
  id: string;
  /** Comando del registro: da icono y verbo. Sin él, un paso libre («Leí 3 archivos»). */
  command?: CommandId;
  /** Sobre qué actuó («npm run storybook», «Canvas v0»). */
  label: string;
  status: PhantomStepStatus;
  /** Icono de un paso libre. */
  icon?: IconName;
  /** Tiene sitio en el lienzo: pulsarlo lleva a él. */
  revealable?: boolean;
}

/** Un aviso: algo te espera. Se muestra la cosa (quién, qué pide, cómo se resuelve), no la cuenta. */
export interface PhantomAlert {
  id: string;
  /**
   * Hasta dónde sube (`SessionNotice`, ADR 0008). `interrupt`: lo bloquea y solo tú lo destrabas; sale en la
   * línea. `waits`: espera en «Te esperan» sin salir en la línea. Por defecto, `interrupt`.
   */
  notice?: 'interrupt' | 'waits';
  /** Sesión que se bloqueó. */
  sessionId: string;
  /** De qué proyecto es, cuando no es el que está abierto. */
  project?: string;
  title: string;
  status: 'attention' | 'error';
  /** Palabra concreta: «Permiso», «Pregunta», «Falló un check». */
  word: string;
  /** Qué pide exactamente, en una frase. Es el contenido del aviso. */
  ask?: string;
  /** Verbo de la acción que lo desbloquea («Permitir», «Responder», «Ver»). */
  action: string;
  /** Otras respuestas del aviso junto a la principal («Siempre», «No»). */
  choices?: { id: string; label: string; aria?: string }[];
  /** Marca del agente y su nombre. */
  icon?: IconName;
  agent?: string;
  /** Hace cuánto, ya formateado («2 min»). */
  at?: string;
}

export interface PhantomTurn {
  id: string;
  /** `user`: lo que pediste. `phantom`: lo que respondió o hizo. */
  role: 'user' | 'phantom';
  text?: string;
  steps?: PhantomStep[];
}

/** Una fila de la mesa dentro de la conversación: una sesión o algo del lienzo. */
export interface PhantomRow {
  id: string;
  title: string;
  icon: IconName;
  status?: StatusKey;
  /** Dato a la derecha («2 de 5», «1 h 12 min»). */
  meta?: string;
}

/** Un grupo de filas («Trabajando», «En reposo», «En el mapa»). */
export interface PhantomGroup {
  id: string;
  label: string;
  rows: PhantomRow[];
}

export interface PhantomProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'onSelect'> {
  /** Abre con la conversación a la vista. */
  defaultOpen?: boolean;
  /** Ánimo de Titi. Por defecto sale de lo que hay: trabajando si responde, atento si algo te espera. */
  mood?: TitiMood;
  /**
   * Lo que te espera, lo más urgente primero. Todo va a «Te esperan»; a la línea solo suben los que
   * interrumpen (`notice: 'interrupt'`): el primero al frente y el resto en `+N`.
   */
  alerts?: readonly PhantomAlert[];
  /** La conversación entera. */
  turns?: readonly PhantomTurn[];
  /** Turno tuyo desde el que se muestra el intercambio en curso. Sin él, la isla enseña avisos o reposa. */
  focusId?: string | null;
  /** Phantom está respondiendo. */
  busy?: boolean;
  /** Qué hace ahora, en una frase («Nueva terminal · zsh»). */
  doing?: ReactNode;
  /** El campo (`Composer`). */
  composer?: ReactNode;
  /**
   * La mesa dentro de la conversación: lo que antes vivía en la barra lateral (quién trabaja, qué está en
   * reposo, qué hay en el lienzo). Lo que te necesita no va aquí: son los avisos.
   */
  groups?: readonly PhantomGroup[];
  /** Fila elegida: el campo pasa a hablarle a ella. */
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Pie de la conversación (uso de proveedores). */
  footer?: ReactNode;
  /**
   * Hablar con Phantom: Titi es el botón. Se le habla a él; no hay micrófono en el campo. Sin
   * `onVoice`, Titi abre la conversación.
   */
  onVoice?: () => void;
  /** Phantom te escucha. */
  listening?: boolean;
  /** La acción de un aviso (permitir, responder, ver). */
  onAlert?: (alertId: string) => void;
  /** Una respuesta alterna del aviso (`choices`): permitir siempre, rechazar. */
  onAlertChoice?: (alertId: string, choiceId: string) => void;
  /** «Luego»: el aviso pasa al fondo de la pila. */
  onSnooze?: (alertId: string) => void;
  /** Cierra el intercambio en curso. */
  onDismiss?: () => void;
  onApprove?: (stepId: string) => void;
  onReject?: (stepId: string) => void;
  /** Lleva al objeto del paso en el lienzo. */
  onReveal?: (stepId: string) => void;
  ref?: Ref<HTMLElement>;
}

type StepHandlers = Pick<PhantomProps, 'onApprove' | 'onReject' | 'onReveal'>;

const STEP_WORD: Record<PhantomStepStatus, string> = {
  running: 'En curso',
  done: 'Hecho',
  error: 'Falló',
  approval: 'Espera tu aprobación',
  rejected: 'Rechazado',
};

function StepMark({ status }: { status: PhantomStepStatus }) {
  if (status === 'running') return <Spinner size="sm" label={STEP_WORD.running} />;
  if (status === 'done') return <Icon name="check" size="sm" label={STEP_WORD.done} />;
  if (status === 'error') return <Icon name="error" size="sm" label={STEP_WORD.error} />;
  if (status === 'rejected') return <span className={styles.mark}>{STEP_WORD.rejected}</span>;
  return null;
}

function Step({ step, onApprove, onReject, onReveal }: { step: PhantomStep } & StepHandlers) {
  const command = step.command ? commandOf(step.command) : undefined;
  const body = (
    <>
      <Icon name={command?.icon ?? step.icon ?? 'activity'} size="sm" />
      <span className={styles.stepText}>
        {command && <span className={styles.stepVerb}>{command.label}</span>}
        <span className={styles.stepLabel}>{step.label}</span>
      </span>
      <StepMark status={step.status} />
    </>
  );
  if (step.status === 'approval') {
    return (
      <li className={styles.step} data-status="approval">
        <span className={styles.stepRow}>{body}</span>
        <span className={styles.actions}>
          <Button size="sm" shape="pill" variant="ghost" onPress={() => onReject?.(step.id)}>
            Ahora no
          </Button>
          <Button size="sm" shape="pill" variant={command?.tone === 'danger' ? 'danger' : 'primary'} onPress={() => onApprove?.(step.id)}>
            {command?.label ?? 'Aprobar'}
          </Button>
        </span>
      </li>
    );
  }
  return (
    <li className={styles.step} data-status={step.status}>
      {step.revealable && onReveal && step.status === 'done' ? (
        <button type="button" className={cx(styles.stepRow, styles.stepButton)} onClick={() => onReveal(step.id)} title="Ver en el lienzo">
          {body}
        </button>
      ) : (
        <span className={styles.stepRow}>{body}</span>
      )}
    </li>
  );
}

function Turns({ turns, ...handlers }: { turns: readonly PhantomTurn[] } & StepHandlers) {
  return (
    <>
      {turns.map((turn) => (
        <li key={turn.id} className={styles.turn} data-role={turn.role}>
          {turn.text &&
            (turn.role === 'phantom' ? (
              <Markdown source={turn.text} className={styles.markdown} />
            ) : (
              <p className={styles.text}>{turn.text}</p>
            ))}
          {turn.steps && turn.steps.length > 0 && (
            <ul className={styles.steps} aria-label="Pasos en la mesa">
              {turn.steps.map((step) => (
                <Step key={step.id} step={step} {...handlers} />
              ))}
            </ul>
          )}
        </li>
      ))}
    </>
  );
}

function Alert({ alert, onAlert, onAlertChoice, onSnooze }: { alert: PhantomAlert } & Pick<PhantomProps, 'onAlert' | 'onAlertChoice' | 'onSnooze'>) {
  return (
    <article className={styles.alert} data-status={alert.status} aria-label={`${alert.word}: ${alert.project ? `${alert.project}, ` : ''}${alert.title}`}>
      <header className={styles.alertHead}>
        {alert.icon && <Icon name={alert.icon} size="sm" />}
        <span className={styles.alertTitle}>{alert.title}</span>
        <span className={styles.alertMeta}>{[alert.project, alert.agent, alert.at].filter(Boolean).join(' · ')}</span>
      </header>
      <div className={styles.alertFoot}>
        <p className={styles.ask}>
          <span className={styles.word}>
            {alert.status === 'error' && <Icon name="error" size="sm" />}
            {alert.word}
          </span>{' '}
          {alert.ask}
        </p>
        <span className={styles.actions}>
          {onSnooze && (
            <Button size="sm" shape="pill" variant="ghost" onPress={() => onSnooze(alert.id)}>
              Luego
            </Button>
          )}
          {alert.choices?.map((choice) => (
            <Button key={choice.id} size="sm" shape="pill" variant="ghost" aria-label={choice.aria} onPress={() => onAlertChoice?.(alert.id, choice.id)}>
              {choice.label}
            </Button>
          ))}
          <Button size="sm" shape="pill" variant="secondary" onPress={() => onAlert?.(alert.id)}>
            {alert.action}
          </Button>
        </span>
      </div>
    </article>
  );
}

/** La línea: lo único que la isla enseña sin abrirse. Un aviso o lo que Phantom hace ahora, en una fila. */
function Line({
  alert,
  more,
  exchange,
  busy,
  onAlert,
  onAlertChoice,
  onOpen,
  onDismiss,
  onApprove,
  onReject,
}: {
  alert?: PhantomAlert;
  more: number;
  exchange: readonly PhantomTurn[] | null;
  busy: boolean;
  onOpen: () => void;
} & Pick<PhantomProps, 'onAlert' | 'onAlertChoice' | 'onDismiss' | 'onApprove' | 'onReject'>) {
  const reply = exchange?.filter((turn) => turn.role === 'phantom').at(-1);
  const stepsDone = reply?.steps ?? [];
  const waiting = stepsDone.find((step) => step.status === 'approval');
  /* Un aviso que te bloquea pasa por delante de la respuesta de Phantom, salvo que ella misma espere tu aprobación. */
  if (exchange && (waiting || !alert)) {
    const current = waiting ?? stepsDone.at(-1);
    const command = current?.command ? commandOf(current.command) : undefined;
    return (
      <div className={styles.line} data-kind="reply">
        {busy && <Spinner size="sm" />}
        <button type="button" className={styles.lineText} onClick={onOpen} title="Abrir la conversación">
          {waiting || busy || !reply?.text ? (
            current ? (
              <>
                <span className={styles.lineStrong}>{command?.label ?? 'Yendo a'}</span>
                <span className={styles.lineMono}>{current.label}</span>
              </>
            ) : (
              <span className={styles.lineQuiet}>Pensando…</span>
            )
          ) : (
            <span>
              <InlineMarkdown source={reply.text} />
            </span>
          )}
        </button>
        {waiting ? (
          <>
            <Button size="sm" shape="pill" variant="ghost" onPress={() => onReject?.(waiting.id)}>
              Ahora no
            </Button>
            <Button size="sm" shape="pill" variant={command?.tone === 'danger' ? 'danger' : 'secondary'} onPress={() => onApprove?.(waiting.id)}>
              {command?.label ?? 'Aprobar'}
            </Button>
          </>
        ) : (
          !busy && onDismiss && <IconButton icon="x" size="sm" shape="pill" aria-label="Cerrar la respuesta" onPress={onDismiss} />
        )}
      </div>
    );
  }
  if (!alert) return null;
  return (
    <div className={styles.line} data-kind="alert" data-status={alert.status}>
      {alert.icon && <Icon name={alert.icon} size="sm" />}
      {/* Recogido no cabe todo: manda lo que desatasca (qué pide); de quién es, al pasar el cursor y al abrir. */}
      <button type="button" className={styles.lineText} onClick={onOpen} title={`${alert.title} · abrir la conversación`}>
        <span className={styles.word}>{alert.project ? `${alert.project} · ${alert.word}` : alert.word}</span>
        <span className={styles.lineStrong}>{alert.ask ?? alert.title}</span>
      </button>
      {more > 0 && (
        <Button size="sm" shape="pill" variant="ghost" onPress={onOpen} aria-label={more === 1 ? 'Ver el otro aviso' : `Ver los otros ${more} avisos`}>
          {`+${more}`}
        </Button>
      )}
      {alert.choices?.map((choice) => (
        <Button key={choice.id} size="sm" shape="pill" variant="ghost" aria-label={choice.aria} onPress={() => onAlertChoice?.(alert.id, choice.id)}>
          {choice.label}
        </Button>
      ))}
      <Button size="sm" shape="pill" variant="secondary" onPress={() => onAlert?.(alert.id)}>
        {alert.action}
      </Button>
    </div>
  );
}

/**
 * Phantom, el corazón de la mesa: una isla pequeña abajo, en el centro. Cerrada es una píldora (Titi y el
 * campo) y, si pasa algo, una sola línea encima: el aviso con su botón o lo que Phantom hace ahora. Titi la
 * abre: dentro está la conversación, que es también la mesa (lo que te espera, quién trabaja, qué está en
 * reposo, qué hay en el lienzo) y lo que has pedido. Es un instrumento como los demás: satín neutro
 * que sigue el tema; el índigo es solo de Titi.
 *
 * @status alpha
 */
export function Phantom({
  defaultOpen = false,
  mood,
  alerts = [],
  turns = [],
  focusId = null,
  busy = false,
  doing,
  composer,
  groups = [],
  selectedId = null,
  onSelect,
  footer,
  onVoice,
  listening = false,
  onAlert,
  onAlertChoice,
  onSnooze,
  onDismiss,
  onApprove,
  onReject,
  onReveal,
  className,
  ref,
  ...rest
}: PhantomProps) {
  const [open, setOpen] = useState(defaultOpen);
  const surface = useRef<HTMLDivElement>(null);
  const steps = { onApprove, onReject, onReveal };

  const from = focusId ? turns.findIndex((turn) => turn.id === focusId) : -1;
  const exchange = from >= 0 ? turns.slice(from) : null;
  /* Solo interrumpe lo que bloquea: lo que espera sin interrumpir se ve al abrir, en «Te esperan». */
  const interrupts = alerts.filter((alert) => (alert.notice ?? 'interrupt') === 'interrupt');
  const hasLine = !open && (exchange != null || interrupts.length > 0);
  const face: TitiMood = mood ?? (listening || interrupts.length > 0 ? 'attention' : busy ? 'working' : 'idle');
  const talk = commandOf('voice.toggle');
  const filled = groups.filter((group) => group.rows.length > 0);

  return (
    <section
      {...rest}
      ref={ref}
      aria-label="Phantom"
      className={cx(styles.root, className)}
      // Mismo material que el resto de instrumentos (satín neutro, sigue el tema): tres barras con tres
      // materiales se leían como tres apps. El índigo vive solo en Titi.
      data-view={open ? 'open' : hasLine ? 'line' : 'rest'}
      data-listening={listening ? '' : undefined}
    >
      <div ref={surface} className={cx(instrument, styles.surface)} data-sheet="">
        <div className={styles.grow}>
          <div className={styles.body} key={open ? 'open' : 'line'}>
            {open ? (
              <div className={styles.talk} role="region" aria-label="Conversación con Phantom">
                <div className={styles.scroll}>
                  {alerts.length > 0 && (
                    <section className={styles.group} aria-label="Te esperan">
                      <h3 className={styles.caption}>Te esperan</h3>
                      {alerts.map((alert) => (
                        <Alert key={alert.id} alert={alert} onAlert={onAlert} onAlertChoice={onAlertChoice} onSnooze={alerts.length > 1 ? onSnooze : undefined} />
                      ))}
                    </section>
                  )}
                  {filled.map((group) => (
                    <section key={group.id} className={styles.group} aria-label={group.label}>
                      <h3 className={styles.caption}>{group.label}</h3>
                      <div className={styles.rows}>
                        {group.rows.map((row) => (
                          <Row
                            key={row.id}
                            icon={row.icon}
                            status={row.status}
                            live={row.status === 'working'}
                            meta={row.meta}
                            isSelected={row.id === selectedId}
                            onChange={() => onSelect?.(row.id)}
                          >
                            {row.title}
                          </Row>
                        ))}
                      </div>
                    </section>
                  ))}
                  {turns.length > 0 && (
                    <section className={styles.group} aria-label="Lo que has pedido">
                      <h3 className={styles.caption}>Lo que has pedido</h3>
                      <ol className={styles.log}>
                        <Turns turns={turns} {...steps} />
                        {busy && turns.at(-1)?.role === 'user' && (
                          <li className={styles.turn} data-role="phantom">
                            <p className={cx(styles.text, styles.thinking)}>Pensando…</p>
                          </li>
                        )}
                      </ol>
                    </section>
                  )}
                  {alerts.length === 0 && filled.length === 0 && turns.length === 0 && (
                    <p className={cx(styles.text, styles.thinking, styles.empty)}>Nada en marcha. Escribe abajo o usa / para los comandos.</p>
                  )}
                </div>
                {footer && <footer className={styles.footer}>{footer}</footer>}
              </div>
            ) : (
              hasLine && (
                <Line
                  alert={interrupts[0]}
                  more={interrupts.length - 1}
                  exchange={exchange}
                  busy={busy}
                  onAlert={onAlert}
                  onAlertChoice={onAlertChoice}
                  onOpen={() => setOpen(true)}
                  onDismiss={onDismiss}
                  onApprove={onApprove}
                  onReject={onReject}
                />
              )
            )}
          </div>
        </div>
        <div className={styles.bar}>
          {/* Titi no lleva texto: su acción se dice enseguida al pasar el cursor, sin la espera habitual. */}
          <Tooltip
            content={onVoice ? (listening ? 'Dejar de hablar' : talk.label) : open ? 'Cerrar la conversación' : 'Abrir la conversación'}
            shortcut={onVoice ? talk.shortcut : undefined}
            delay={150}
            placement="left"
            tone="titi"
          >
            <AriaButton
              className={styles.titi}
              data-voice-origin=""
              aria-label={onVoice ? talk.label : 'Conversación con Phantom'}
              aria-pressed={onVoice ? listening : undefined}
              onPress={onVoice ?? (() => setOpen((value) => !value))}
            >
              <Titi size="md" mood={face} live={face === 'working'} dot={false} />
            </AriaButton>
          </Tooltip>
          {busy && doing != null && open && (
            <span className={styles.doing} role="status">
              {doing}
            </span>
          )}
          {composer}
          {/* Su etiqueta sale sobre la isla entera, no sobre el botón: así no tapa la acción del aviso. */}
          <Tooltip content={open ? 'Cerrar la conversación' : 'Abrir la conversación'} tone="titi" triggerRef={surface} placement="top end">
            <IconButton
              icon={open ? 'chevron-down' : 'chevron-up'}
              shape="pill"
              aria-label={open ? 'Cerrar la conversación' : 'Abrir la conversación'}
              aria-expanded={open}
              onPress={() => setOpen((value) => !value)}
            />
          </Tooltip>
        </div>
      </div>
    </section>
  );
}

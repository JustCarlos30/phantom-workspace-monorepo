import { useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Spinner } from '../../components/Spinner/Spinner';
import { Titi, type TitiMood } from '../../components/Titi/Titi';
import { cx } from '../../components/cx';
import { commandOf, type CommandId } from './commands';
import instrument from './Instrument.module.css';
import styles from './Phantom.module.css';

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

/** Un aviso: algo se bloqueó y te necesita. Se muestra la cosa (quién, qué pide, cómo se resuelve), no la cuenta. */
export interface PhantomAlert {
  id: string;
  /** Sesión que se bloqueó. */
  sessionId: string;
  title: string;
  status: 'attention' | 'error';
  /** Palabra concreta: «Permiso», «Pregunta», «Falló un check». */
  word: string;
  /** Qué pide exactamente, en una frase. Es el contenido del aviso. */
  ask?: string;
  /** Verbo de la acción que lo desbloquea («Permitir», «Responder», «Ver»). */
  action: string;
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

export interface PhantomProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Ánimo de Titi. Por defecto sale de lo que hay: trabajando si responde, atento si algo te espera. */
  mood?: TitiMood;
  /** Lo que te espera, lo más urgente primero. El primero va al frente; el resto asoma detrás. */
  alerts?: readonly PhantomAlert[];
  /** La conversación entera. */
  turns?: readonly PhantomTurn[];
  /** Turno tuyo desde el que se muestra el intercambio en curso. Sin él, la isla enseña avisos o reposa. */
  focusId?: string | null;
  /** Phantom está respondiendo. */
  busy?: boolean;
  /** Qué hace ahora, en una frase («Nueva terminal · zsh»). */
  voice?: ReactNode;
  /** El campo (`Composer`). */
  composer?: ReactNode;
  /** La acción de un aviso (permitir, responder, ver). */
  onAlert?: (alertId: string) => void;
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
      <span className={styles['step-text']}>
        {command && <span className={styles['step-verb']}>{command.label}</span>}
        <span className={styles['step-label']}>{step.label}</span>
      </span>
      <StepMark status={step.status} />
    </>
  );
  if (step.status === 'approval') {
    return (
      <li className={styles.step} data-status="approval">
        <span className={styles['step-row']}>{body}</span>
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
        <button type="button" className={cx(styles['step-row'], styles['step-button'])} onClick={() => onReveal(step.id)} title="Ver en el lienzo">
          {body}
        </button>
      ) : (
        <span className={styles['step-row']}>{body}</span>
      )}
    </li>
  );
}

function Turns({ turns, ...handlers }: { turns: readonly PhantomTurn[] } & StepHandlers) {
  return (
    <>
      {turns.map((turn) => (
        <li key={turn.id} className={styles.turn} data-role={turn.role}>
          {turn.text && <p className={styles.text}>{turn.text}</p>}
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

function Alert({ alert, onAlert, onSnooze }: { alert: PhantomAlert } & Pick<PhantomProps, 'onAlert' | 'onSnooze'>) {
  return (
    <article className={styles.alert} data-status={alert.status} aria-label={`${alert.word}: ${alert.title}`}>
      <header className={styles['alert-head']}>
        {alert.icon && <Icon name={alert.icon} size="sm" />}
        <span className={styles['alert-title']}>{alert.title}</span>
        <span className={styles['alert-meta']}>{[alert.agent, alert.at].filter(Boolean).join(' · ')}</span>
      </header>
      <p className={styles.ask}>
        <span className={styles.word}>
          {alert.status === 'error' && <Icon name="error" size="sm" />}
          {alert.word}
        </span>
        {alert.ask}
      </p>
      <footer className={styles.actions}>
        {onSnooze && (
          <Button size="sm" shape="pill" variant="ghost" onPress={() => onSnooze(alert.id)}>
            Luego
          </Button>
        )}
        <Button size="sm" shape="pill" variant="primary" onPress={() => onAlert?.(alert.id)}>
          {alert.action}
        </Button>
      </footer>
    </article>
  );
}

type View = 'rest' | 'alert' | 'reply' | 'history';

/**
 * Phantom, el corazón de la mesa: una isla que vive abajo, en el centro, y cambia de forma. En reposo es el
 * campo con Titi. Cuando algo te necesita crece y enseña la cosa (quién, qué pide y el botón que lo
 * resuelve), con lo demás asomando detrás en pila. Cuando pides algo, enseña lo que hace en la mesa, paso
 * a paso. Titi abre el historial. Es un instrumento en satín con el tono de Titi (`data-satin="titi"`), el único de la mesa: los demás van
 * en neutro. Oscuro también en tema claro.
 *
 * @status alpha
 */
export function Phantom({
  mood,
  alerts = [],
  turns = [],
  focusId = null,
  busy = false,
  voice,
  composer,
  onAlert,
  onSnooze,
  onDismiss,
  onApprove,
  onReject,
  onReveal,
  className,
  ref,
  ...rest
}: PhantomProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [spread, setSpread] = useState(false);
  const steps = { onApprove, onReject, onReveal };

  const from = focusId ? turns.findIndex((turn) => turn.id === focusId) : -1;
  const exchange = from >= 0 ? turns.slice(from) : null;
  const view: View = historyOpen ? 'history' : exchange ? 'reply' : alerts.length > 0 ? 'alert' : 'rest';
  const shown = view === 'alert' ? (spread ? alerts : alerts.slice(0, 1)) : [];
  /* Avisos que no se ven ahora: asoman detrás, como una pila. */
  const hidden = alerts.length - shown.length;
  const face: TitiMood = mood ?? (busy ? 'working' : alerts.length > 0 ? 'attention' : 'idle');

  const showAlerts = () => {
    setHistoryOpen(false);
    onDismiss?.();
    setSpread(view === 'alert');
  };

  return (
    <section {...rest} ref={ref} aria-label="Phantom" className={cx(styles.root, className)} data-theme="dark" data-material="satin" data-satin="titi" data-view={view}>
      {hidden > 0 && (
        <button type="button" className={styles.peeks} onClick={showAlerts} aria-label={hidden === 1 ? 'Ver el otro aviso' : `Ver los otros ${hidden} avisos`}>
          {hidden > 1 && <span className={cx(instrument.instrument, styles.peek)} data-depth="2" />}
          <span className={cx(instrument.instrument, styles.peek)} data-depth="1">
            <span className={styles['peek-label']}>{hidden === 1 ? `${alerts.at(-1)!.title}` : `${hidden} más`}</span>
          </span>
        </button>
      )}
      <div className={cx(instrument.instrument, styles.surface)} data-sheet="">
        <div className={styles.grow}>
          <div className={styles.body} key={view} role={view === 'rest' ? undefined : 'region'} aria-live="polite" aria-label={view === 'rest' ? undefined : 'Lo que pasa ahora'}>
            {view === 'alert' && (
              <div className={styles.alerts}>
                {spread && alerts.length > 1 && (
                  <div className={styles.caption}>
                    <span>Te esperan</span>
                    <Button size="sm" shape="pill" variant="ghost" onPress={() => setSpread(false)}>
                      Recoger
                    </Button>
                  </div>
                )}
                {shown.map((alert) => (
                  <Alert key={alert.id} alert={alert} onAlert={onAlert} onSnooze={alerts.length > 1 ? onSnooze : undefined} />
                ))}
              </div>
            )}
            {view === 'reply' && exchange && (
              <div className={styles.exchange}>
                <ol className={styles.log}>
                  <Turns turns={exchange} {...steps} />
                  {busy && exchange.length === 1 && (
                    <li className={styles.turn} data-role="phantom">
                      <p className={cx(styles.text, styles.thinking)}>Pensando…</p>
                    </li>
                  )}
                </ol>
                {onDismiss && !busy && <IconButton className={styles.close} icon="x" size="sm" shape="pill" aria-label="Cerrar la respuesta" onPress={onDismiss} />}
              </div>
            )}
            {view === 'history' && (
              <div className={styles.exchange}>
                <div className={styles.caption}>
                  <span>Historial</span>
                </div>
                {turns.length > 0 ? (
                  <ol className={cx(styles.log, styles.scroll)}>
                    <Turns turns={turns} {...steps} />
                  </ol>
                ) : (
                  <p className={cx(styles.text, styles.thinking)}>Aún no has pedido nada. Escribe abajo o usa / para los comandos.</p>
                )}
                <IconButton className={styles.close} icon="chevron-down" size="sm" shape="pill" aria-label="Cerrar el historial" onPress={() => setHistoryOpen(false)} />
              </div>
            )}
          </div>
        </div>
        <div className={styles.bar}>
          <button
            type="button"
            className={styles.titi}
            aria-label={historyOpen ? 'Cerrar el historial de Phantom' : 'Historial de Phantom'}
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((open) => !open)}
          >
            <Titi size="md" mood={face} live={face === 'working'} dot={false} />
          </button>
          {busy && voice != null && (
            <span className={styles.voice} role="status">
              {voice}
            </span>
          )}
          {composer}
        </div>
      </div>
    </section>
  );
}

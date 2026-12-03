import type { HTMLAttributes, Ref } from 'react';
import { useEffect, useRef } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Spinner } from '../../components/Spinner/Spinner';
import { Status } from '../../components/Status/Status';
import { cx } from '../../components/cx';
import { commandOf, type CommandId } from './commands';
import styles from './PhantomSheet.module.css';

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

/**
 * Un aviso: algo se bloqueó y te necesita. Phantom lo cuenta sin que preguntes; la conversación es también
 * la bandeja.
 */
export interface PhantomAlert {
  id: string;
  /** Sesión que se bloqueó. */
  sessionId: string;
  title: string;
  status: 'attention' | 'error';
  /** Palabra concreta: «Permiso», «Pregunta», «Falló un check». */
  word: string;
  /** Qué pide exactamente, en una frase. */
  detail?: string;
  /** Verbo de la acción que lo desbloquea («Permitir», «Responder», «Ver»). */
  action: string;
  resolved?: boolean;
}

export interface PhantomTurn {
  id: string;
  /** `user`: lo que pediste. `phantom`: su respuesta o su aviso. */
  role: 'user' | 'phantom';
  text?: string;
  steps?: PhantomStep[];
  alerts?: PhantomAlert[];
  /** Cuándo, ya formateado («ahora», «14:02»). */
  at?: string;
}

export interface PhantomSheetProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  turns: readonly PhantomTurn[];
  /** Phantom está respondiendo. */
  busy?: boolean;
  /** Repliega la hoja; la conversación sigue y Titi la reabre desde el dock. */
  onCollapse?: () => void;
  onApprove?: (stepId: string) => void;
  onReject?: (stepId: string) => void;
  /** Lleva al objeto del paso en el lienzo. */
  onReveal?: (stepId: string) => void;
  /** La acción de un aviso (permitir, responder, ver). */
  onAlert?: (alertId: string) => void;
  ref?: Ref<HTMLElement>;
}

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

function Step({ step, onApprove, onReject, onReveal }: { step: PhantomStep } & Pick<PhantomSheetProps, 'onApprove' | 'onReject' | 'onReveal'>) {
  const command = step.command ? commandOf(step.command) : undefined;
  const icon = command?.icon ?? step.icon ?? 'activity';
  const body = (
    <>
      <Icon name={icon} size="sm" />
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
        <span className={styles['step-row']}>
          {body}
          <span className={styles.actions}>
            <Button size="sm" shape="pill" variant="ghost" onPress={() => onReject?.(step.id)}>
              Ahora no
            </Button>
            <Button size="sm" shape="pill" variant={command?.tone === 'danger' ? 'danger' : 'primary'} onPress={() => onApprove?.(step.id)}>
              {command?.label ?? 'Aprobar'}
            </Button>
          </span>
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

function Alert({ alert, onAlert }: { alert: PhantomAlert; onAlert?: (id: string) => void }) {
  return (
    <li className={styles.alert} data-resolved={alert.resolved ? '' : undefined}>
      <span className={styles['alert-head']}>
        {alert.resolved ? <Status status="done">Resuelto</Status> : <Status status={alert.status}>{alert.word}</Status>}
        <span className={styles['alert-title']}>{alert.title}</span>
        {!alert.resolved && onAlert && (
          <Button size="sm" shape="pill" variant="secondary" onPress={() => onAlert(alert.id)}>
            {alert.action}
          </Button>
        )}
      </span>
      {alert.detail && !alert.resolved && <span className={styles['alert-detail']}>{alert.detail}</span>}
    </li>
  );
}

/**
 * La conversación con Phantom: sube del dock y mide lo que él. No espera a que preguntes: cuenta lo que se
 * bloquea en cuanto pasa, con la acción que lo desbloquea, y lo que pidas lo hace en la mesa como pasos
 * (comandos del registro). Lo que destruye o corta espera tu aprobación en el propio paso.
 *
 * @status alpha
 */
export function PhantomSheet({ turns, busy = false, onCollapse, onApprove, onReject, onReveal, onAlert, className, ref, ...rest }: PhantomSheetProps) {
  const log = useRef<HTMLOListElement>(null);
  const last = turns.at(-1);
  const open = turns.flatMap((turn) => turn.alerts ?? []).filter((alert) => !alert.resolved).length;

  /* Lo último a la vista, como en cualquier conversación. */
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  return (
    <section {...rest} ref={ref} aria-label="Phantom" className={cx(styles.root, className)} data-sheet="">
      <header className={styles.header}>
        <span className={styles.title}>Phantom</span>
        {open > 0 ? (
          <Status status="attention">{open === 1 ? '1 te espera' : `${open} te esperan`}</Status>
        ) : (
          <span className={styles.calm}>Nada bloqueado</span>
        )}
        <span className={styles.spacer} />
        {onCollapse && <IconButton icon="chevron-down" size="sm" shape="pill" aria-label="Replegar Phantom" onPress={onCollapse} />}
      </header>
      <ol ref={log} className={styles.log} role="log" aria-live="polite" aria-busy={busy}>
        {turns.map((turn) => (
          <li key={turn.id} className={styles.turn} data-role={turn.role}>
            {turn.at && <span className={styles.at}>{turn.at}</span>}
            {turn.text && <p className={styles.text}>{turn.text}</p>}
            {turn.alerts && turn.alerts.length > 0 && (
              <ul className={styles.list} aria-label="Te necesitan">
                {turn.alerts.map((alert) => (
                  <Alert key={alert.id} alert={alert} onAlert={onAlert} />
                ))}
              </ul>
            )}
            {turn.steps && turn.steps.length > 0 && (
              <ul className={styles.list} aria-label="Pasos en la mesa">
                {turn.steps.map((step) => (
                  <Step key={step.id} step={step} onApprove={onApprove} onReject={onReject} onReveal={onReveal} />
                ))}
              </ul>
            )}
          </li>
        ))}
        {busy && last?.role === 'user' && (
          <li className={styles.turn} data-role="phantom">
            <p className={cx(styles.text, styles.thinking)}>Pensando…</p>
          </li>
        )}
      </ol>
    </section>
  );
}

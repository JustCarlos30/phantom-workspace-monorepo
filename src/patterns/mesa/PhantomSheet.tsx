import type { HTMLAttributes, Ref } from 'react';
import { useEffect, useRef } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Spinner } from '../../components/Spinner/Spinner';
import { Titi, type TitiMood } from '../../components/Titi/Titi';
import { cx } from '../../components/cx';
import { commandOf, type CommandId } from './commands';
import styles from './PhantomSheet.module.css';

/** Cómo va un paso de Phantom en la mesa. */
export type PhantomStepStatus = 'running' | 'done' | 'error' | 'approval' | 'rejected';

/** Un paso: un comando del registro que Phantom ejecutó (o quiere ejecutar) en la mesa. */
export interface PhantomStep {
  id: string;
  /** Comando del registro: da icono y nombre. Sin él, un paso libre («Leí 3 archivos»). */
  command?: CommandId;
  /** Sobre qué actuó («npm run storybook», «Canvas v0»). */
  label: string;
  status: PhantomStepStatus;
  /** Icono de un paso libre. */
  icon?: IconName;
  /** Tiene sitio en el lienzo: pulsarlo lleva a él. */
  revealable?: boolean;
}

export interface PhantomTurn {
  id: string;
  role: 'user' | 'phantom';
  text?: string;
  steps?: PhantomStep[];
}

export interface PhantomSheetProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  turns: readonly PhantomTurn[];
  /** Phantom está respondiendo. */
  busy?: boolean;
  /** Ánimo de Titi en la cabecera. */
  mood?: TitiMood;
  /** Repliega la hoja; la conversación sigue y Titi la reabre desde el dock. */
  onCollapse?: () => void;
  /** Empieza de cero. */
  onClear?: () => void;
  onApprove?: (stepId: string) => void;
  onReject?: (stepId: string) => void;
  /** Lleva al objeto del paso en el lienzo. */
  onReveal?: (stepId: string) => void;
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
  if (status === 'approval') return <Icon name="lock" size="sm" label={STEP_WORD.approval} />;
  return <Icon name="x" size="sm" label={STEP_WORD.rejected} />;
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
  return (
    <li className={styles.step} data-status={step.status}>
      {step.revealable && onReveal && step.status === 'done' ? (
        <button type="button" className={cx(styles['step-row'], styles['step-button'])} onClick={() => onReveal(step.id)} title="Ver en el lienzo">
          {body}
        </button>
      ) : (
        <span className={styles['step-row']}>{body}</span>
      )}
      {step.status === 'approval' && (
        <span className={styles.approval}>
          <Button size="sm" shape="pill" variant={command?.tone === 'danger' ? 'danger' : 'primary'} onPress={() => onApprove?.(step.id)}>
            {command ? command.label : 'Aprobar'}
          </Button>
          <Button size="sm" shape="pill" variant="ghost" onPress={() => onReject?.(step.id)}>
            Ahora no
          </Button>
        </span>
      )}
    </li>
  );
}

/**
 * La conversación con Phantom: sube del dock en vidrio. Cada respuesta cuenta lo que hizo en la mesa como
 * pasos (comandos del registro); lo que destruye o corta espera tu aprobación ahí mismo.
 *
 * @status alpha
 */
export function PhantomSheet({
  turns,
  busy = false,
  mood = 'idle',
  onCollapse,
  onClear,
  onApprove,
  onReject,
  onReveal,
  className,
  ref,
  ...rest
}: PhantomSheetProps) {
  const log = useRef<HTMLOListElement>(null);
  const last = turns.at(-1);

  /* Lo último a la vista, como en cualquier conversación. */
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, last?.steps?.length, last?.text, busy]);

  return (
    <section {...rest} ref={ref} aria-label="Phantom" className={cx(styles.root, className)} data-sheet="">
      <header className={styles.header}>
        <Titi size="sm" mood={busy ? 'working' : mood} live={busy} />
        <span className={styles.title}>Phantom</span>
        <span className={styles.spacer} />
        {onClear && turns.length > 0 && <IconButton icon="refresh" size="sm" shape="pill" aria-label="Nueva conversación" onPress={onClear} />}
        {onCollapse && <IconButton icon="chevron-down" size="sm" shape="pill" aria-label="Replegar Phantom" onPress={onCollapse} />}
      </header>
      <ol ref={log} className={styles.log} role="log" aria-live="polite" aria-busy={busy}>
        {turns.map((turn) => (
          <li key={turn.id} className={styles.turn} data-role={turn.role}>
            {turn.text && <p className={styles.text}>{turn.text}</p>}
            {turn.steps && turn.steps.length > 0 && (
              <ul className={styles.steps} aria-label="Pasos en la mesa">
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

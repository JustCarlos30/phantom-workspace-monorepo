/// <reference types="vite/client" />
import { type ComponentProps, memo } from 'react';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { Spinner } from '../../components/Spinner/Spinner';
import { IconButton } from '../../components/IconButton/IconButton';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import { formatTokens } from '../session/model';
import * as styles from './TaskNode.css';
import {
  CANVAS_CHECK_LABEL,
  CANVAS_LANE_LABEL,
  CANVAS_STATUS_LABEL,
  checkState,
  type CanvasCheckState,
  type CanvasDetail,
  type CanvasStatus,
  type CanvasTask,
} from './types';

export interface TaskNodeProps extends Omit<ComponentProps<'div'>, 'children'> {
  task: CanvasTask;
  /** Nivel de detalle (zoom semántico). */
  detail?: CanvasDetail;
  onOpen?: () => void;
}

/** Estado del canvas → estado del sistema (punto de `Status`). */
export const CANVAS_STATUS_KEY: Record<CanvasStatus, StatusKey> = {
  ready: 'paused',
  running: 'working',
  verifying: 'working',
  recovering: 'working',
  blocked: 'error',
  completed: 'done',
  cancelled: 'paused',
  expired: 'paused',
  superseded: 'paused',
};

const CHECK_ICON: Record<Exclude<CanvasCheckState, 'running'>, IconName> = {
  pending: 'clock',
  passed: 'check',
  failed: 'x',
};

export interface TaskMarkProps {
  status: CanvasStatus;
  /** `lg` en el detalle far, donde el texto va en unidades del plano. */
  size?: 'md' | 'lg';
}

/** Marca de estado de una tarea: punto del sistema o, si está completada, check neutro. Decorativa. */
export function TaskMark({ status, size = 'md' }: TaskMarkProps) {
  const key = CANVAS_STATUS_KEY[status];
  if (key === 'done') return <Icon name="check" size={size} className={styles.done} />;
  return <StatusDot status={key} live data-size={size} className={styles.mark} />;
}

/** Caracteres mono que caben en una línea del scope. */
const PATH_CHARS = 34;

/** Acorta una ruta cortando por '/' desde el principio: `…/canvas/TaskNode.tsx`. */
export function shortenPath(path: string, max = PATH_CHARS): string {
  if (path.length <= max) return path;
  const parts = path.split('/');
  let result = parts.pop() ?? path;
  while (parts.length > 0 && result.length + (parts[parts.length - 1]?.length ?? 0) + 3 <= max) {
    result = `${parts.pop()}/${result}`;
  }
  return `…/${result}`;
}

/**
 * Nodo de una tarea del canvas con zoom semántico: `far`, `mid` y `near`.
 *
 * Estado: alpha.
 */
export const TaskNode = memo(function TaskNode({ task, detail = 'mid', className, onOpen, ...rest }: TaskNodeProps) {
  const total = task.checks.length;
  const passedCount = task.checks.filter((check) => check.passed === true).length;
  const hasFailed = task.checks.some((check) => check.passed === false);
  const statusLabel = CANVAS_STATUS_LABEL[task.status];
  const lost = task.controller === 'gone' || task.controller === 'reused';
  const showWord = detail !== 'far' || task.status === 'blocked';
  const { tokensSpent, maxTokens } = task.budget;
  const measured = tokensSpent !== null && maxTokens !== null;
  const percent = measured ? Math.min(100, Math.round((tokensSpent / maxTokens) * 100)) : 0;
  const budgetLabel = `${tokensSpent === null ? 'Consumo no disponible' : `${formatTokens(tokensSpent)} tokens`} · ${maxTokens === null ? 'sin tope declarado' : `tope ${formatTokens(maxTokens)}`}`;
  const label =
    total === 0
      ? `${task.goal}, ${statusLabel}`
      : `${task.goal}, ${statusLabel}, ${passedCount} de ${total} checks pasados`;

  return (
    <div
      {...rest}
      role="group"
      tabIndex={0}
      aria-label={label}
      data-canvas-node=""
      data-task-id={task.id}
      data-status={task.status}
      data-detail={detail}
      className={[styles.node, className].filter(Boolean).join(' ')}
    >
      <div className={styles.head}>
        <TaskMark status={task.status} size={detail === 'far' ? 'lg' : 'md'} />
        <span className={styles.title}>{task.goal}</span>
        {onOpen && detail !== 'far' ? <IconButton icon="external" size="xs" aria-label={`Ver tarea: ${task.goal}`} onPress={onOpen} /> : null}
      </div>
      <div className={styles.line}>
        {showWord ? (
          <span className={styles.word} data-status={task.status}>
            {statusLabel}
          </span>
        ) : null}
        <span className={styles.summary} data-failed={hasFailed || undefined}>
          {total === 0 ? (
            'sin checks'
          ) : (
            <>
              <Icon name={hasFailed ? 'x' : 'check'} size={detail === 'far' ? 'lg' : 'sm'} className={styles.summaryicon} />
              {passedCount}/{total}
            </>
          )}
        </span>
      </div>

      {detail !== 'far' ? (
        <>
          <div className={styles.meta}>
            {CANVAS_LANE_LABEL[task.lane]} · <span className={styles.mono}>{task.model}</span> · {task.scope.length}{' '}
            {task.scope.length === 1 ? 'archivo' : 'archivos'}
          </div>
          <div className={styles.budget}>
            {measured && <div
              className={styles.track}
              role="progressbar"
              aria-label="Presupuesto de tokens"
              aria-valuemin={0}
              aria-valuemax={maxTokens}
              aria-valuenow={Math.min(tokensSpent, maxTokens)}
              aria-valuetext={budgetLabel}
            >
              <div className={styles.fill} style={{ width: `${percent}%` }} />
            </div>}
            <span className={styles.meta}>
              {budgetLabel}
            </span>
          </div>
        </>
      ) : null}

      {detail === 'near' ? (
        <>
          {(task.status === 'blocked' || lost) && task.reason ? (
            <p className={styles.reason}>
              <span className={styles.label}>{lost ? 'Controlador perdido' : 'Motivo'}</span> {task.reason}
            </p>
          ) : null}
          {task.scope.length > 0 ? (
            <section>
              <div className={styles.label}>Scope</div>
              <ul className={styles.list}>
                {task.scope.map((file) => (
                  <li key={file} className={styles.path} title={file}>
                    {shortenPath(file)}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {total > 0 ? (
            <section>
              <div className={styles.label}>Checks</div>
              <ul className={styles.list}>
                {task.checks.map((check) => {
                  const state = checkState(check, task.status);
                  return (
                    <li key={check.name} className={styles.check}>
                      <span className={styles.glyph} data-state={state}>
                        {state === 'running' ? <Spinner size="sm" /> : <Icon name={CHECK_ICON[state]} size="sm" />}
                      </span>
                      <span>{check.name}</span>
                      <span className={styles.meta}>{CANVAS_CHECK_LABEL[state]}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
});

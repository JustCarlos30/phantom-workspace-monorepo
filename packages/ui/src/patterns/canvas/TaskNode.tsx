/// <reference types="vite/client" />
import type { ComponentProps } from 'react';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { Spinner } from '../../components/Spinner/Spinner';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import './canvas.tokens.css';
import styles from './TaskNode.module.css';
import {
  CANVAS_CHECK_LABEL,
  CANVAS_LANE_LABEL,
  CANVAS_STATUS_LABEL,
  type CanvasCheckState,
  type CanvasDetail,
  type CanvasStatus,
  type CanvasTask,
} from './types';

export interface TaskNodeProps extends Omit<ComponentProps<'div'>, 'children'> {
  task: CanvasTask;
  /** Nivel de detalle (zoom semántico). */
  detail?: CanvasDetail;
}

/** Estado del canvas → estado del sistema (punto de `Status`). */
export const CANVAS_STATUS_KEY: Record<CanvasStatus, StatusKey> = {
  ready: 'paused',
  running: 'working',
  review: 'attention',
  blocked: 'error',
  completed: 'done',
  cancelled: 'paused',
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

const formatTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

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
export function TaskNode({ task, detail = 'mid', className, ...rest }: TaskNodeProps) {
  const total = task.checks.length;
  const passedCount = task.checks.filter((check) => check.state === 'passed').length;
  const hasFailed = task.checks.some((check) => check.state === 'failed');
  const statusLabel = CANVAS_STATUS_LABEL[task.status];
  const showWord = detail !== 'far' || task.status === 'blocked' || task.status === 'review';
  const { usedTokens, maxTokens } = task.budget;
  const percent = maxTokens > 0 ? Math.min(100, Math.round((usedTokens / maxTokens) * 100)) : 0;
  const label =
    total === 0
      ? `${task.title}, ${statusLabel}`
      : `${task.title}, ${statusLabel}, ${passedCount} de ${total} checks pasados`;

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
        <span className={styles.title}>{task.title}</span>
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
            <div
              className={styles.track}
              role="progressbar"
              aria-label="Presupuesto de tokens"
              aria-valuemin={0}
              aria-valuemax={maxTokens}
              aria-valuenow={Math.min(usedTokens, maxTokens)}
              aria-valuetext={`${formatTokens(usedTokens)} de ${formatTokens(maxTokens)} tokens`}
            >
              <div className={styles.fill} style={{ width: `${percent}%` }} />
            </div>
            <span className={styles.meta}>
              {formatTokens(usedTokens)} / {formatTokens(maxTokens)}
            </span>
          </div>
        </>
      ) : null}

      {detail === 'near' ? (
        <>
          {task.status === 'blocked' && task.reason ? (
            <p className={styles.reason}>
              <span className={styles.label}>Motivo</span> {task.reason}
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
                {task.checks.map((check) => (
                  <li key={check.name} className={styles.check}>
                    <span className={styles.glyph} data-state={check.state}>
                      {check.state === 'running' ? (
                        <Spinner size="sm" className={styles.spin} />
                      ) : (
                        <Icon name={CHECK_ICON[check.state]} size="sm" />
                      )}
                    </span>
                    <span>{check.name}</span>
                    <span className={styles.meta}>{CANVAS_CHECK_LABEL[check.state]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

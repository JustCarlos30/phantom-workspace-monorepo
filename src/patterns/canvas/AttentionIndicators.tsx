/// <reference types="vite/client" />
import { useCallback, useSyncExternalStore } from 'react';
import { Button } from '../../components/Button/Button';
import type { IconName } from '../../components/Icon/icons';
import { StatusDot } from '../../components/Status/Status';
import styles from './AttentionIndicators.module.css';
import type { Camera, Rect } from './engine/camera';
import type { CameraController } from './engine/useCamera';
import type { CanvasStatus } from './types';

export interface AttentionTarget extends Rect {
  id: string;
  status: CanvasStatus;
}

export interface AttentionIndicatorsProps {
  controller: CameraController;
  /** Nodos `blocked` y `review` con su rectángulo en el plano. */
  targets: readonly AttentionTarget[];
  onActivate: (id: string) => void;
}

type Side = 'left' | 'right' | 'top' | 'bottom';

interface Group {
  side: Side;
  slot: number;
  ids: string[];
  blocked: number;
  review: number;
}

/** Tramos por borde: los indicadores cercanos se agrupan en el mismo tramo. */
const SLOTS = 5;

const SIDE_LABEL: Record<Side, string> = {
  left: 'a la izquierda',
  right: 'a la derecha',
  top: 'arriba',
  bottom: 'abajo',
};

const SIDE_ICON: Record<Side, IconName> = {
  left: 'chevron-left',
  right: 'chevron-right',
  top: 'chevron-up',
  bottom: 'chevron-down',
};

function groupsFor(camera: Camera, width: number, height: number, targets: readonly AttentionTarget[]): Group[] {
  if (width === 0 || height === 0) return [];
  const groups = new Map<string, Group>();
  for (const target of targets) {
    const left = camera.x + target.x * camera.z;
    const top = camera.y + target.y * camera.z;
    const right = left + target.width * camera.z;
    const bottom = top + target.height * camera.z;
    if (right > 0 && left < width && bottom > 0 && top < height) continue;
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const dx = cx < 0 ? -cx : cx > width ? cx - width : 0;
    const dy = cy < 0 ? -cy : cy > height ? cy - height : 0;
    const side: Side = dx >= dy ? (cx < width / 2 ? 'left' : 'right') : cy < height / 2 ? 'top' : 'bottom';
    const along = side === 'left' || side === 'right' ? cy / height : cx / width;
    const slot = Math.min(SLOTS - 1, Math.max(0, Math.floor(along * SLOTS)));
    const key = `${side}:${slot}`;
    const group = groups.get(key) ?? { side, slot, ids: [], blocked: 0, review: 0 };
    group.ids.push(target.id);
    if (target.status === 'blocked') group.blocked += 1;
    else group.review += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

const keyOf = (groups: Group[]) => groups.map((g) => `${g.side}:${g.slot}:${g.ids.join(',')}`).join('|');

function labelOf(group: Group) {
  const parts: string[] = [];
  if (group.blocked > 0) parts.push(`${group.blocked} ${group.blocked === 1 ? 'bloqueada' : 'bloqueadas'}`);
  if (group.review > 0) parts.push(`${group.review} en revisión`);
  return `${parts.join(' y ')} ${SIDE_LABEL[group.side]}`;
}

/**
 * Indicadores en el borde del viewport para el trabajo que necesita atención y queda fuera de vista.
 * Solo re-renderiza cuando cambia la agrupación, no en cada frame.
 *
 * Estado: alpha.
 */
export function AttentionIndicators({ controller, targets, onActivate }: AttentionIndicatorsProps) {
  const compute = useCallback(() => {
    const { width, height } = controller.size();
    return groupsFor(controller.get(), width, height, targets);
  }, [controller, targets]);
  const key = useSyncExternalStore(
    controller.subscribe,
    () => keyOf(compute()),
    () => '',
  );
  const groups = key === '' ? [] : compute();

  if (groups.length === 0) return null;
  return (
    <div className={styles.root} data-canvas-ui="">
      {groups.map((group) => {
        const along = `${((group.slot + 0.5) / SLOTS) * 100}%`;
        const vertical = group.side === 'left' || group.side === 'right';
        return (
          <div
            key={`${group.side}:${group.slot}`}
            className={`${styles.slot} ${styles[group.side]}`}
            style={vertical ? { top: along } : { left: along }}
          >
            <Button
              variant="glass"
              shape="pill"
              size="sm"
              icon={SIDE_ICON[group.side]}
              aria-label={labelOf(group)}
              onPress={() => {
                const first = group.ids[0];
                if (first) onActivate(first);
              }}
            >
              {group.blocked > 0 ? <StatusDot status="error" /> : null}
              {group.review > 0 ? <StatusDot status="attention" /> : null}
              <span className={styles.count} aria-hidden="true">
                {group.ids.length}
              </span>
            </Button>
          </div>
        );
      })}
    </div>
  );
}

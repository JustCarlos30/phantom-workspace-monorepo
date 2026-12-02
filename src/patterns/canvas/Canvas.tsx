/// <reference types="vite/client" />
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ComponentProps, FocusEvent, PointerEvent } from 'react';
import { Button } from 'react-aria-components';
import styles from './Canvas.module.css';
import { deriveLayout } from './layout';
import { TaskNode } from './TaskNode';
import {
  CANVAS_STATUS_LABEL,
  CANVAS_STATUS_ORDER,
  type CanvasDetail,
  type CanvasWorkspace,
} from './types';

export interface CanvasProps extends Omit<ComponentProps<'div'>, 'children'> {
  workspace: CanvasWorkspace;
  /** Zoom inicial (modo no controlado). */
  defaultZoom?: number;
  /** Zoom (modo controlado). */
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  /** Muestra las tareas canceladas. */
  showCancelled?: boolean;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;
const ZOOM_STEP = 1.2;
const REGION_RADIUS = 10;

const clamp = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

/** Nivel de detalle según la escala: <0.6 far, 0.6–1.2 mid, >1.2 near. */
export const detailForZoom = (zoom: number): CanvasDetail => (zoom < 0.6 ? 'far' : zoom <= 1.2 ? 'mid' : 'near');

/**
 * Canvas de solo lectura: muestra el trabajo (tareas y cards) con layout derivado
 * del estado, pan, zoom y zoom semántico.
 *
 * Estado: alpha.
 */
export function Canvas({
  workspace,
  defaultZoom = 1,
  zoom: zoomProp,
  onZoomChange,
  showCancelled = false,
  className,
  ...rest
}: CanvasProps) {
  const [innerZoom, setInnerZoom] = useState(defaultZoom);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const zoom = clamp(zoomProp ?? innerZoom);
  const detail = detailForZoom(zoom);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const markerId = `arrow-${useId().replace(/\W/g, '')}`;

  const layout = useMemo(() => deriveLayout(workspace.tasks, { showCancelled }), [workspace.tasks, showCancelled]);
  const taskById = useMemo(() => new Map(workspace.tasks.map((task) => [task.id, task])), [workspace.tasks]);
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const task of workspace.tasks) {
      if (task.status === 'cancelled' && !showCancelled) continue;
      result.set(task.status, (result.get(task.status) ?? 0) + 1);
    }
    return result;
  }, [workspace.tasks, showCancelled]);

  const commitZoom = (next: number) => {
    if (zoomProp === undefined) setInnerZoom(next);
    onZoomChange?.(next);
  };

  const zoomAround = (next: number, cx: number, cy: number) => {
    const target = clamp(next);
    if (target === zoom) return;
    const ratio = target / zoom;
    setPan({ x: cx - (cx - pan.x) * ratio, y: cy - (cy - pan.y) * ratio });
    commitZoom(target);
  };

  const zoomAroundRef = useRef(zoomAround);
  zoomAroundRef.current = zoomAround;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const current = zoomAroundRef.current;
      current(zoomRef.current * Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const zoomFromCenter = (factor: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    zoomAround(zoom * factor, (rect?.width ?? 0) / 2, (rect?.height ?? 0) / 2);
  };

  const fit = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || layout.width === 0) return;
    const target = clamp(Math.min(rect.width / layout.width, rect.height / layout.height));
    setPan({ x: (rect.width - layout.width * target) / 2, y: (rect.height - layout.height * target) / 2 });
    commitZoom(target);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[data-canvas-node]')) return;
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setPan({ x: drag.panX + event.clientX - drag.x, y: drag.panY + event.clientY - drag.y });
  };

  const endPan = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setPanning(false);
  };

  /** Al enfocar un nodo fuera de vista, lo centra con el pan. */
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const id = (event.target as Element).closest('[data-canvas-node]')?.getAttribute('data-task-id');
    const node = layout.nodes.find((n) => n.id === id);
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!node || !rect) return;
    const left = pan.x + node.x * zoom;
    const top = pan.y + node.y * zoom;
    const visible =
      left >= 0 && top >= 0 && left + node.width * zoom <= rect.width && top + node.height * zoom <= rect.height;
    if (visible) return;
    setPan({
      x: rect.width / 2 - (node.x + node.width / 2) * zoom,
      y: rect.height / 2 - (node.y + node.height / 2) * zoom,
    });
  };

  return (
    <div
      {...rest}
      role="region"
      aria-label={`Canvas de ${workspace.name}`}
      className={[styles.root, className].filter(Boolean).join(' ')}
    >
      <div className={styles.header}>
        <span className={styles.name}>{workspace.name}</span>
        <span className={styles.branch}>{workspace.branch}</span>
        <ul className={styles.counts} aria-label="Tareas por estado">
          {CANVAS_STATUS_ORDER.filter((status) => counts.has(status)).map((status) => (
            <li key={status} className={styles.count}>
              <span className={styles.dot} data-status={status} aria-hidden="true" />
              {counts.get(status)} {CANVAS_STATUS_LABEL[status].toLowerCase()}
            </li>
          ))}
        </ul>
        <div className={styles.controls}>
          <Button className={styles.button} aria-label="Alejar" onPress={() => zoomFromCenter(1 / ZOOM_STEP)}>
            −
          </Button>
          <span className={styles.zoom}>{Math.round(zoom * 100)}%</span>
          <Button className={styles.button} aria-label="Acercar" onPress={() => zoomFromCenter(ZOOM_STEP)}>
            +
          </Button>
          <Button className={styles.button} onPress={fit}>
            Ajustar
          </Button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={styles.viewport}
        data-panning={panning || undefined}
        style={{
          backgroundPosition: `${pan.x}px ${pan.y}px`,
          backgroundSize: `calc(var(--ph-canvas-grid-size) * ${zoom})`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onFocus={onFocus}
        onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
      >
        {layout.nodes.length === 0 ? <p className={styles.empty}>Sin trabajo en este workspace.</p> : null}
        <div className={styles.plane} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg className={styles.svg} width={layout.width} height={layout.height} aria-hidden="true" focusable="false">
            <defs>
              <marker id={markerId} markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6z" className={styles.arrow} />
              </marker>
            </defs>
            {layout.regions.map((region) => (
              <rect
                key={region.id}
                className={styles.region}
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                rx={REGION_RADIUS}
              />
            ))}
            {layout.edges.map((edge) => (
              <path key={edge.id} className={styles.edge} d={edge.path} markerEnd={`url(#${markerId})`} />
            ))}
          </svg>
          {layout.regions.map((region) => (
            <div key={region.id} className={styles.regionlabel} style={{ left: region.x, top: region.y }}>
              <span className={styles.dot} data-status={region.task.status} aria-hidden="true" />
              <span className={styles.regiontitle}>{region.task.title}</span>
              <span className={styles.count}>{CANVAS_STATUS_LABEL[region.task.status]}</span>
            </div>
          ))}
          {layout.nodes.map((node) => {
            const task = taskById.get(node.id);
            if (!task) return null;
            return (
              <div
                key={node.id}
                className={styles.item}
                style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
              >
                <TaskNode task={task} detail={detail} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

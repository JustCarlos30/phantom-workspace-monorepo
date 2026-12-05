import { memo } from 'react';
import { Input as AriaInput, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Spinner } from '../../components/Spinner/Spinner';
import { StatusDot } from '../../components/Status/Status';
import { Switch } from '../../components/Switch/Switch';
import { ObjectNode, OwnerChip, type ObjectNodeProps } from './ObjectNode';
import { LIVE_VIEW_CAP, liveViews, PREVIEW_WORD, routeOf, type BrowserObject } from './objects';
import type { CanvasDetail } from './types';
import * as styles from './CompareNode.css';

/** Cuántas vistas caben en la rejilla: «En vivo» más tres sesiones, o cuatro sesiones. */
export const COMPARE_MAX = 4;

export interface CompareNodeProps extends Pick<ObjectNodeProps, 'selected' | 'onLink'> {
  /** Hasta cuatro vistas; «En vivo», si está, va primero como referencia. */
  views: readonly BrowserObject[];
  detail?: CanvasDetail;
  /** La misma ruta en todas y la navegación sincronizada. */
  synced?: boolean;
  onSyncedChange?: (synced: boolean) => void;
  onNavigate?: (route: string) => void;
  onWake?: (id: string) => void;
  onRemove?: (id: string) => void;
  /** Abre esa vista sola, en su navegador. */
  onFocusView?: (id: string) => void;
  onAction?: (action: 'add' | 'close') => void;
}

function Tile({ view, detail, onWake, onRemove, onFocusView }: { view: BrowserObject; detail: CanvasDetail } & Pick<CompareNodeProps, 'onWake' | 'onRemove' | 'onFocusView'>) {
  const near = detail === 'near';
  const state = view.preview?.state ?? 'ready';
  const label = view.source === 'live' ? 'En vivo' : (view.owner?.title ?? view.title);
  return (
    <li className={styles.tile} data-live={view.source === 'live' || undefined} data-state={state}>
      <div className={styles.tilehead}>
        {view.source === 'live' ? (
          <span className={styles.livetag}>
            <StatusDot status="working" live />
            En vivo
          </span>
        ) : view.owner ? (
          <OwnerChip owner={view.owner} />
        ) : (
          <span className={styles.livetag}>{view.title}</span>
        )}
        {state !== 'ready' ? (
          <span className={styles.tilestate}>
            {state === 'starting' ? <Spinner size="sm" /> : state === 'failed' ? <Icon name="error" size="sm" className={styles.bad} /> : <Icon name="moon" size="sm" />}
            {PREVIEW_WORD[state]}
          </span>
        ) : null}
        {near ? (
          <span className={styles.tileactions}>
            <IconButton icon="external" size="sm" aria-label={`Abrir ${label} sola`} onPress={() => onFocusView?.(view.id)} />
            {view.source !== 'live' ? <IconButton icon="x" size="sm" aria-label={`Quitar ${label} de la comparación`} onPress={() => onRemove?.(view.id)} /> : null}
          </span>
        ) : null}
      </div>
      <div className={styles.tilepage} data-asleep={state === 'asleep' || undefined}>
        {view.snapshot && state !== 'starting' && state !== 'failed' ? <img className={styles.snapshot} src={view.snapshot.src} alt={`${label}, hace ${view.snapshot.age}`} width={view.snapshot.width} height={view.snapshot.height} draggable={false} /> : null}
        {state === 'asleep' && near ? (
          <div className={styles.tilecover}>
            <Button size="sm" variant="secondary" icon="play" onPress={() => onWake?.(view.id)}>
              Despertar
            </Button>
          </div>
        ) : state === 'starting' || state === 'failed' ? (
          <div className={styles.tilecover}>
            <p className={styles.tilenote}>{view.preview?.detail}</p>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * «Comparar»: hasta cuatro vistas en rejilla con la misma ruta y la navegación sincronizada, y «En vivo»
 * como referencia. Solo hay `LIVE_VIEW_CAP` vistas de sesión vivas a la vez: al pasarlo, la más vieja
 * se duerme y su casilla lo dice con «Despertar».
 *
 * @status alpha
 */
export const CompareNode = memo(function CompareNode({ views, detail = 'near', synced = true, onSyncedChange, onNavigate, onWake, onRemove, onFocusView, onAction, ...rest }: CompareNodeProps) {
  const shown = [...views].sort((a, b) => Number(b.source === 'live') - Number(a.source === 'live')).slice(0, COMPARE_MAX);
  const route = routeOf(shown[0]?.url ?? '/');
  const { live } = liveViews(shown);
  const sessions = shown.filter((view) => view.source === 'session').length;
  const near = detail === 'near';

  return (
    <ObjectNode
      {...rest}
      kind="compare"
      icon="grid"
      title="Comparar"
      description={`${shown.length} vistas`}
      detail={detail}
      state={{ word: `${live.length} de ${LIVE_VIEW_CAP} vistas vivas`, reason: near ? undefined : route }}
      menu={[
        { id: 'grid', items: [{ id: 'add', label: 'Añadir una vista…', icon: 'plus', isDisabled: shown.length >= COMPARE_MAX }] },
        { id: 'end', items: [{ id: 'close', label: 'Cerrar la comparación', icon: 'x' }] },
      ]}
      onMenuAction={(id) => onAction?.(id as 'add' | 'close')}
      toolbar={
        <div className={styles.bar}>
          <AriaTextField className={styles.route} aria-label="Ruta en todas las vistas" defaultValue={route} isDisabled={!synced}>
            <AriaInput
              className={styles.routeinput}
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onNavigate?.(event.currentTarget.value);
              }}
            />
          </AriaTextField>
          <Switch isSelected={synced} onChange={onSyncedChange}>
            Sincronizar
          </Switch>
        </div>
      }
      footer={!near && sessions ? <span>{sessions === 1 ? '1 sesión' : `${sessions} sesiones`} contra En vivo</span> : null}
    >
      <ol className={styles.grid} data-count={shown.length} data-detail={detail}>
        {shown.map((view) => (
          <Tile key={view.id} view={view} detail={detail} onWake={onWake} onRemove={onRemove} onFocusView={onFocusView} />
        ))}
      </ol>
    </ObjectNode>
  );
});

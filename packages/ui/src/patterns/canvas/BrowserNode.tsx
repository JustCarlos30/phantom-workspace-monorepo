import { memo, useEffect, useState, type ReactNode } from 'react';
import { Input as AriaInput, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import type { MenuEntry } from '../../components/Menu/Menu';
import { Spinner } from '../../components/Spinner/Spinner';
import { StatusDot } from '../../components/Status/Status';
import { CommentPins, ObjectNode, PlaneAction, type ObjectNodeProps, type ObjectStateLine, type ThreadHandlers } from './ObjectNode';
import { BROWSER_SOURCE_LABEL, hostOf, PREVIEW_TONE, PREVIEW_WORD, routeOf, type BrowserObject, type BrowserPreview } from './objects';
import type { CanvasDetail } from './types';
import * as styles from './BrowserNode.css';

export type BrowserAction = 'open-external' | 'copy-url' | 'compare' | 'sleep' | 'wake' | 'go-owner' | 'retry' | 'log' | 'close';

export interface BrowserNodeProps extends Pick<ObjectNodeProps, 'selected' | 'onLink' | 'threadsOpen' | 'onThreadsOpenChange' | 'activeThread' | 'onAsk' | 'defaultAsking'> {
  browser: BrowserObject;
  detail?: CanvasDetail;
  onNavigate?: (url: string) => void;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  onAction?: (action: BrowserAction) => void;
  onPinPick?: (threadId: string) => void;
  threadHandlers?: ThreadHandlers;
  /**
   * La página viva, que la app monta sobre la foto (un `<webview>`). Solo se pinta cerca y con la vista
   * despierta; el nodo no sabe qué es: le da el sitio.
   */
  live?: ReactNode;
}

/** La línea de estado: en una vista de sesión manda su ciclo; en lo demás, si carga y de dónde sale. */
function stateOf(browser: BrowserObject): ObjectStateLine {
  const preview = browser.preview;
  if (browser.source === 'session' && preview) {
    return { tone: PREVIEW_TONE[preview.state], word: PREVIEW_WORD[preview.state], live: preview.state === 'starting', reason: preview.state === 'ready' ? hostOf(browser.url) : preview.detail };
  }
  if (browser.loading) return { tone: 'working', word: 'Cargando', live: true, reason: hostOf(browser.url) };
  return { word: BROWSER_SOURCE_LABEL[browser.source], reason: hostOf(browser.url) };
}

function menuFor(browser: BrowserObject): MenuEntry[] {
  const isView = browser.source === 'session';
  const state = browser.preview?.state;
  return [
    {
      id: 'page',
      items: [
        { id: 'open-external', label: 'Abrir fuera', icon: 'external' },
        { id: 'copy-url', label: 'Copiar URL', icon: 'copy' },
        ...(browser.source !== 'web' ? [{ id: 'compare', label: 'Comparar vistas', icon: 'grid' as const, shortcut: '⇧C' }] : []),
      ],
    },
    ...(isView || browser.owner
      ? [
          {
            id: 'view',
            items: [
              ...(browser.owner ? [{ id: 'go-owner', label: `Ir a ${browser.owner.title}`, icon: 'bot' as const }] : []),
              ...(isView && state === 'ready' ? [{ id: 'sleep', label: 'Dormir la vista', icon: 'moon' as const }] : []),
              ...(isView && state === 'asleep' ? [{ id: 'wake', label: 'Despertar', icon: 'play' as const }] : []),
            ],
          },
        ]
      : []),
    { id: 'end', items: [{ id: 'close', label: isView ? 'Cerrar y apagar la vista' : 'Cerrar', icon: 'x' }] },
  ];
}

/** Lo que pinta el cuerpo cuando no hay página que enseñar: levantando, dormida o fallida. */
function PreviewCover({ preview, detail, onAction }: { preview: BrowserPreview; detail: CanvasDetail; onAction?: (action: BrowserAction) => void }) {
  const near = detail === 'near';
  if (preview.state === 'starting') {
    return (
      <div className={styles.cover} role="status">
        <Spinner size={near ? 'md' : 'lg'} />
        <p className={styles.covertitle}>Levantando «{preview.service}»</p>
        {preview.detail ? <p className={styles.coverdetail}>{preview.detail}</p> : null}
      </div>
    );
  }
  if (preview.state === 'failed') {
    return (
      <div className={styles.cover} data-tone="error">
        <Icon name="error" size="lg" className={styles.bad} />
        <p className={styles.covertitle}>No arrancó «{preview.service}»</p>
        {preview.detail ? <p className={styles.coverdetail}>{preview.detail}</p> : null}
        {near ? (
          <div className={styles.coveractions}>
            <Button size="sm" variant="secondary" icon="refresh" onPress={() => onAction?.('retry')}>
              Reintentar
            </Button>
            <Button size="sm" variant="ghost" onPress={() => onAction?.('log')}>
              Ver el registro
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  if (preview.state === 'asleep') {
    return (
      <div className={styles.cover} data-asleep="">
        <Icon name="moon" size="lg" className={styles.dim} />
        <p className={styles.covertitle}>Dormida</p>
        {preview.detail ? <p className={styles.coverdetail}>{preview.detail}</p> : null}
        {near ? (
          <Button size="sm" variant="secondary" icon="play" onPress={() => onAction?.('wake')}>
            Despertar
          </Button>
        ) : null}
      </div>
    );
  }
  return null;
}

/** La barra del navegador, solo cerca: atrás, adelante, recargar, la dirección y abrir fuera. */
function BrowserBar({ browser, onNavigate, onBack, onForward, onReload, onAction }: Omit<BrowserNodeProps, 'detail' | 'selected'>) {
  const [draft, setDraft] = useState(browser.url);
  useEffect(() => setDraft(browser.url), [browser.url]);
  const asleep = browser.preview?.state === 'asleep' || browser.preview?.state === 'failed';
  return (
    <>
      <IconButton icon="chevron-left" size="sm" aria-label="Atrás" isDisabled={!browser.canBack || asleep} onPress={onBack} />
      <IconButton icon="chevron-right" size="sm" aria-label="Adelante" isDisabled={!browser.canForward || asleep} onPress={onForward} />
      {browser.loading ? <IconButton icon="x" size="sm" aria-label="Detener la carga" onPress={onReload} /> : <IconButton icon="refresh" size="sm" aria-label="Recargar" isDisabled={asleep} onPress={onReload} />}
      <AriaTextField className={styles.address} aria-label="Dirección" value={draft} onChange={setDraft}>
        {browser.source === 'live' ? (
          <span className={styles.addresstag} aria-hidden="true">
            <StatusDot status="working" />
            En vivo
          </span>
        ) : null}
        <AriaInput
          className={styles.addressinput}
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && draft.trim()) onNavigate?.(draft.trim());
            if (event.key === 'Escape') setDraft(browser.url);
          }}
        />
      </AriaTextField>
      {browser.source !== 'web' ? <IconButton icon="grid" size="sm" aria-label="Comparar vistas" onPress={() => onAction?.('compare')} /> : null}
      <IconButton icon="external" size="sm" aria-label="Abrir fuera" onPress={() => onAction?.('open-external')} />
    </>
  );
}

/**
 * Un navegador en el lienzo: una página, «En vivo» del proyecto o la vista de una sesión. Lleva el chip
 * de su sesión, y la línea hasta ella se enciende al pasar el cursor o al seleccionarlo. En el lienzo se
 * ve la última foto de la página; la página viva se monta encima en la app, solo en las vistas despiertas.
 *
 * @status alpha
 */
export const BrowserNode = memo(function BrowserNode({ browser, detail = 'near', onNavigate, onBack, onForward, onReload, onAction, onPinPick, threadHandlers, activeThread, live, ...rest }: BrowserNodeProps) {
  const preview = browser.preview;
  const covered = preview && preview.state !== 'ready';
  const asleep = preview?.state === 'asleep';
  const snapshot = browser.snapshot;
  const near = detail === 'near';
  const route = routeOf(browser.url);

  const page = (
    <div className={styles.page} data-asleep={asleep || undefined} data-detail={detail}>
      {browser.loading && near ? <span className={styles.loading} role="progressbar" aria-label="Cargando la página" /> : null}
      {snapshot && preview?.state !== 'starting' && preview?.state !== 'failed' ? (
        <img className={styles.snapshot} src={snapshot.src} width={snapshot.width} height={snapshot.height} alt={`Última foto de ${browser.title}, hace ${snapshot.age}`} draggable={false} />
      ) : null}
      {near && !covered && live ? <div className={styles.live}>{live}</div> : null}
      {covered && preview ? <PreviewCover preview={preview} detail={detail} onAction={onAction} /> : null}
      {near && !covered ? <CommentPins threads={browser.threads} active={activeThread} onPick={onPinPick} /> : null}
      {near && snapshot && !covered ? <span className={styles.age}>Foto de hace {snapshot.age}</span> : null}
    </div>
  );

  const footer =
    detail === 'near' ? null : asleep ? (
      <PlaneAction onPress={() => onAction?.('wake')} label={`Despertar ${browser.title}`}>
        Despertar
      </PlaneAction>
    ) : detail === 'mid' ? (
      <span className={styles.route}>
        {browser.source === 'session' && browser.viewKey ? <span className={styles.key}>{browser.viewKey}</span> : null}
        <span className={styles.mono}>{route}</span>
      </span>
    ) : null;

  return (
    <ObjectNode
      {...rest}
      kind="browser"
      icon="browser"
      title={browser.title}
      description={BROWSER_SOURCE_LABEL[browser.source]}
      detail={detail}
      state={stateOf(browser)}
      age={snapshot?.age}
      owner={browser.owner}
      onOwnerPress={() => onAction?.('go-owner')}
      threads={browser.threads}
      activeThread={activeThread}
      threadHandlers={threadHandlers}
      menu={menuFor(browser)}
      onMenuAction={(id) => onAction?.(id as BrowserAction)}
      toolbar={<BrowserBar browser={browser} onNavigate={onNavigate} onBack={onBack} onForward={onForward} onReload={onReload} onAction={onAction} />}
      footer={footer}
    >
      {page}
    </ObjectNode>
  );
});

/* ---------- La fila «Vista previa» de la sesión ---------- */

export interface PreviewRowProps {
  preview: BrowserPreview;
  /** `<sesión>.<proyecto>.localhost`. */
  host?: string;
  /** Lleva al navegador (y lo despierta si dormía). */
  onOpen?: () => void;
  onRetry?: () => void;
}

/**
 * La fila «Vista previa» que va en la sesión: levantando, lista o dormida, y lleva a su navegador. Se
 * monta en el cuerpo de `SessionNode` (en la franja de procesos y servicios cuando exista); aquí se
 * diseña sola para no pisar ese cuerpo.
 *
 * @status alpha
 */
export function PreviewRow({ preview, host, onOpen, onRetry }: PreviewRowProps) {
  const tone = PREVIEW_TONE[preview.state];
  return (
    <div className={styles.row} data-state={preview.state}>
      <Icon name="browser" size="sm" className={styles.dim} />
      <span className={styles.rowlabel}>Vista previa</span>
      <span className={styles.rowstate} data-tone={tone}>
        {preview.state === 'starting' ? <Spinner size="sm" /> : preview.state === 'ready' ? <Icon name="check" size="sm" className={styles.dim} /> : preview.state === 'failed' ? <Icon name="error" size="sm" className={styles.bad} /> : <StatusDot status={tone} />}
        {PREVIEW_WORD[preview.state]}
      </span>
      <span className={styles.rowhost}>{preview.state === 'ready' && host ? host : preview.detail}</span>
      {preview.state === 'failed' ? (
        <Button size="sm" variant="ghost" icon="refresh" onPress={onRetry}>
          Reintentar
        </Button>
      ) : preview.state !== 'starting' ? (
        <Button size="sm" variant="ghost" iconEnd="chevron-right" onPress={onOpen}>
          {preview.state === 'asleep' ? 'Despertar' : 'Abrir'}
        </Button>
      ) : null}
    </div>
  );
}

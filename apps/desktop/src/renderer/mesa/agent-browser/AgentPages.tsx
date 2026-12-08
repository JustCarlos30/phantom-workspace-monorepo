/**
 * Las páginas que abren los agentes. Cada vista despierta es un `<webview>` en una capa fija de la mesa, no dentro
 * de su nodo: el lienzo desmonta los nodos lejanos y la página del agente tiene que seguir viva aunque nadie la
 * mire. El nodo navegador lleva un ancla (`AgentAnchor`) que, cuando está cerca, coloca la página sobre su hueco.
 * El main (`agent-browser-pages.ts`) decide qué vistas están despiertas y maneja cada página.
 */
import { memo, useContext, useEffect, useRef, type RefObject } from 'react';
import type { BrowserObject } from '@ds/patterns/canvas/objects';
import { AGENT_BROWSER_PARTITION, AGENT_VIEWPORT } from '../../../shared/agent-browser';
import type { BrowserDocument } from '../../../shared/canvas-objects';
import { ObjectsContext, type ObjectActions } from '../objects/ObjectView';
import { agentBrowser, holders, useAgentBrowser } from './store';
import * as styles from './agent-browser.css';

/** Lo que se usa del `<webview>` de Electron. */
interface WebviewElement extends HTMLElement {
  getURL(): string;
  getTitle(): string;
  isLoading(): boolean;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  loadURL(url: string): Promise<void>;
  getWebContentsId(): number;
}

const AgentPage = memo(function AgentPage({ id, url, act }: { id: string; url: string; act: RefObject<ObjectActions> }) {
  const holder = useRef<HTMLDivElement>(null);
  const ref = useRef<WebviewElement>(null);
  /* La dirección inicial no cambia: después navegan el agente (desde el main) o la persona (desde la barra). */
  const initial = useRef(url);
  useEffect(() => {
    const view = ref.current;
    const box = holder.current;
    if (!view || !box) return;
    holders.set(id, box);
    box.inert = true;
    let ready = false;
    const report = () =>
      act.current.liveState(id, ready ? { url: view.getURL(), title: view.getTitle(), loading: view.isLoading(), canBack: view.canGoBack(), canForward: view.canGoForward() } : { loading: true });
    const onReady = () => {
      ready = true;
      report();
      act.current.liveControls(id, {
        back: () => view.goBack(),
        forward: () => view.goForward(),
        reload: () => view.reload(),
        stop: () => view.stop(),
        load: (next) => void view.loadURL(next).catch(() => {}),
      });
      /* El main solo puede manejar la página cuando sabe cuál es. Si la rechaza, la vista se queda «levantando». */
      void agentBrowser.attached(id, view.getWebContentsId()).catch((error: unknown) => console.error(`Vista de agente sin enlazar: ${error instanceof Error ? error.message : String(error)}`));
    };
    const events = ['did-start-loading', 'did-stop-loading', 'page-title-updated', 'did-navigate', 'did-navigate-in-page'] as const;
    view.addEventListener('dom-ready', onReady);
    for (const name of events) view.addEventListener(name, report);
    return () => {
      view.removeEventListener('dom-ready', onReady);
      for (const name of events) view.removeEventListener(name, report);
      if (holders.get(id) === box) holders.delete(id);
      act.current.liveControls(id, null);
      act.current.liveState(id, null);
    };
  }, [id, act]);
  return (
    <div ref={holder} className={styles.holder} data-agent-page={id}>
      {/* `allowpopups`: sin él Chromium descarta `window.open`; con él, el main carga la dirección en esta misma vista (nunca abre otra ventana). */}
      <webview ref={ref as RefObject<HTMLWebViewElement | null>} className={styles.page} src={initial.current} partition={AGENT_BROWSER_PARTITION} {...({ allowpopups: 'true' } as object)} />
    </div>
  );
});

/** La capa: una página por vista despierta. Va dentro del contexto de los objetos, junto al lienzo. */
export function AgentPagesLayer() {
  const snapshot = useAgentBrowser();
  const ctx = useContext(ObjectsContext);
  const act = useRef(ctx?.act as ObjectActions);
  if (ctx) act.current = ctx.act;
  if (!snapshot.enabled || !ctx) return null;
  return (
    <div className={styles.layer} data-agent-pages="">
      {snapshot.pages.map((page) => (
        <AgentPage key={page.id} id={page.id} url={page.url} act={act} />
      ))}
    </div>
  );
}

/**
 * El hueco del nodo: mientras está montado (nodo cerca), lleva la página de la vista a su sitio y la enseña,
 * escalada para que quepa entera. Sigue al hueco cuadro a cuadro escribiendo el estilo directamente (la cámara
 * del lienzo no pasa por React); al desmontarse, la página vuelve a quedar aparcada.
 */
export function AgentAnchor({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let last = '';
    let shown: HTMLElement | undefined;
    const park = (box: HTMLElement | undefined) => {
      if (!box) return;
      delete box.dataset['shown'];
      box.inert = true;
      box.style.transform = '';
    };
    const tick = () => {
      const box = holders.get(id);
      if (box !== shown) {
        park(shown);
        shown = box;
        last = '';
      }
      const base = box?.parentElement;
      if (box && base) {
        const at = el.getBoundingClientRect();
        const origin = base.getBoundingClientRect();
        const scale = Math.min(at.width / AGENT_VIEWPORT.width, at.height / AGENT_VIEWPORT.height);
        const left = at.left - origin.left + (at.width - AGENT_VIEWPORT.width * scale) / 2;
        const next = `translate(${left.toFixed(2)}px, ${(at.top - origin.top).toFixed(2)}px) scale(${scale.toFixed(4)})`;
        if (next !== last) {
          box.style.transform = next;
          last = next;
        }
        if (box.inert) {
          box.dataset['shown'] = '';
          box.inert = false;
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => {
      window.cancelAnimationFrame(frame);
      park(shown);
    };
  }, [id]);
  return <div ref={ref} className={styles.anchor} data-agent-anchor={id} />;
}

/** `null` si el nodo no es una vista de agente o el navegador de agentes está apagado: entonces es una página más. */
export function useAgentView(doc: BrowserDocument): { awake: boolean } | null {
  const snapshot = useAgentBrowser();
  if (!snapshot.enabled || !doc.agent) return null;
  return { awake: snapshot.pages.some((page) => page.id === doc.id) };
}

/** El nodo de una vista de agente: «Vista de la sesión», con su clave y si está lista o dormida. */
export function agentViewOf(browser: BrowserObject, doc: BrowserDocument, awake: boolean): BrowserObject {
  const key = doc.agent?.key ?? '';
  return {
    ...browser,
    source: 'session',
    viewKey: key,
    preview: awake ? { state: 'ready', service: key } : { state: 'asleep', service: key, detail: 'El agente la despierta al abrirla de nuevo.' },
  };
}

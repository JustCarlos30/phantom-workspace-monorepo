/**
 * Lo que comparten el main y el renderer sobre el navegador que usan los agentes: las páginas que una sesión
 * abre con `$PHANTOM_BROWSER_CLI` y que la app pinta como nodos navegador con dueño. Módulo puro.
 * Diseño: docs/adr/0021-navegador-de-agentes.md.
 */

/** Partición de las páginas de los agentes: aparte de la de la app y de la del navegador de las personas. */
export const AGENT_BROWSER_PARTITION = 'persist:phantom-agentes';

/** Vistas de agente vivas a la vez. Es el `LIVE_VIEW_CAP` del sistema de diseño (lo comprueba una prueba). */
export const AGENT_LIVE_CAP = 4;

/** Nodos navegador que puede tener abiertos una misma sesión (el tope de la app anterior). */
export const AGENT_PANELS_PER_SESSION = 8;

/** Tamaño fijo de la página de un agente: no cambia con el zoom ni con el tamaño del nodo. */
export const AGENT_VIEWPORT = { width: 1280, height: 800 } as const;

/** Caja con la que nace el nodo de una vista de agente (la página se escala a su hueco). */
export const AGENT_NODE_SIZE = { width: 720, height: 560 } as const;

/** Una vista despierta: el renderer monta su página; el main la maneja cuando avisa de que ya existe. */
export interface AgentPageDocument {
  /** Id del nodo navegador del host. */
  id: string;
  /** Dirección con la que se monta; después manda la página. */
  url: string;
  /** `starting`: el renderer aún no avisó de que la página existe. */
  state: 'starting' | 'ready';
}

export interface AgentBrowserSnapshot {
  /** El interruptor: apagado, la app no se registra como navegador y no monta vistas de agente. */
  enabled: boolean;
  revision: number;
  pages: AgentPageDocument[];
}

export const AGENT_BROWSER_OFF: AgentBrowserSnapshot = { enabled: false, revision: 0, pages: [] };

/**
 * Despierta una vista: pasa al frente y, si con ella se supera el tope, se duermen las que llevan más sin usarse.
 * `order` va de la más reciente a la más antigua.
 */
export function wakeView(order: readonly string[], id: string, cap = AGENT_LIVE_CAP): { order: string[]; asleep: string[] } {
  const next = [id, ...order.filter((item) => item !== id)];
  return { order: next.slice(0, cap), asleep: next.slice(cap) };
}

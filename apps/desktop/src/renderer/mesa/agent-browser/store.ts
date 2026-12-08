/**
 * Lo que el main dice de las vistas de agente (cuáles están despiertas) y el registro de sus páginas montadas.
 * Sin puente (Storybook, la demo en un navegador) el navegador de agentes está apagado.
 */
import { useSyncExternalStore } from 'react';
import { AGENT_BROWSER_OFF, type AgentBrowserSnapshot } from '../../../shared/agent-browser';
import type { AgentBrowserBridge } from '../../../preload/agent-browser';

const bridge = (): AgentBrowserBridge | undefined => (typeof window === 'undefined' ? undefined : (window as { phantom?: { agentBrowser?: AgentBrowserBridge } }).phantom?.agentBrowser);

let current: AgentBrowserSnapshot = AGENT_BROWSER_OFF;
let started = false;
const listeners = new Set<() => void>();

const accept = (next: AgentBrowserSnapshot | null) => {
  if (!next || next.revision < current.revision) return;
  current = next;
  for (const listener of listeners) listener();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  const source = bridge();
  if (!started && source) {
    started = true;
    source.onUpdate(accept);
    void source.snapshot().then(accept, () => {});
  }
  return () => {
    listeners.delete(listener);
  };
}

export const useAgentBrowser = (): AgentBrowserSnapshot => useSyncExternalStore(subscribe, () => current);

/** Órdenes de la persona sobre una vista. Rechazan con el motivo si el main no las admite. */
export const agentBrowser = {
  attached: (id: string, contentsId: number) => bridge()?.attached(id, contentsId) ?? Promise.resolve(),
  wake: (id: string) => bridge()?.wake(id) ?? Promise.reject(new Error('El navegador de agentes no está conectado en esta app')),
  sleep: (id: string) => bridge()?.sleep(id) ?? Promise.resolve(),
};

/** Contenedor de la página de cada vista montada: el ancla del nodo lo coloca sobre su hueco. */
export const holders = new Map<string, HTMLElement>();

/**
 * En Electron: proyecto y conversaciones del host, tareas y evidencia del harness. Fuera del puente se
 * conserva la demo de Storybook. Las capacidades todavía no conectadas no simulan operaciones reales.
 */
import { createDemoSource } from './demo';
import { createHarnessSource } from './harness';
import type { MesaSource } from './source';
import { createWorkspaceSource } from './workspace';
import { withTerminals } from './terminal';

export { harnessLine } from './harness';
export { createVoiceEngine } from './voice';
export type { SessionOps, SessionsView } from './session-ops';
export { EMPTY_SESSIONS_VIEW } from './session-ops';
export { effortsFor, modelsNote } from './session-adapter';
export type { CanvasObjectsSource, EnvironmentSource, HarnessStatus, HistorySource, MesaSink, MesaSource, PhantomPlanStep, PhantomReplySink, ReviewPass } from './source';

export const createMesaSource = (): MesaSource => {
  const bridge = typeof window !== 'undefined' ? window.phantom : undefined;
  return bridge?.workspace ? withTerminals(createWorkspaceSource(bridge), bridge.terminal) : bridge?.harness ? createHarnessSource(bridge.harness) : createDemoSource();
};

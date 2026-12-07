/**
 * De dónde salen los datos de la app. En Electron, las tareas del lienzo vienen del harness (`./harness.ts`)
 * y el resto aún de la demo (`./demo.ts`); fuera de Electron (sin puente), todo es demo. La mesa no se entera:
 * recibe los mismos tipos.
 */
import { createDemoSource } from './demo';
import { createHarnessSource } from './harness';
import type { MesaSource } from './source';

export { harnessLine } from './harness';
export type { HarnessStatus, MesaSink, MesaSource, PhantomPlanStep, PhantomReplySink, ReviewPass } from './source';

export const createMesaSource = (): MesaSource => {
  const bridge = typeof window !== 'undefined' ? window.phantom?.harness : undefined;
  return bridge ? createHarnessSource(bridge) : createDemoSource();
};

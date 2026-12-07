/**
 * De dónde salen los datos de la app. Hoy, de la demo (`./demo.ts`, sobre las fixtures del sistema de diseño,
 * sin harness). Para conectar el harness se escribe otra implementación de `MesaSource` y se cambia
 * `createMesaSource`; la mesa no se entera: recibe los mismos tipos.
 */
import { createDemoSource } from './demo';
import type { MesaSource } from './source';

export type { MesaSink, MesaSource, PhantomPlanStep, PhantomReplySink, ReviewPass } from './source';

export const createMesaSource = (): MesaSource => createDemoSource();

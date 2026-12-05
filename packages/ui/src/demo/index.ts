/**
 * Datos de demostración: la única puerta de entrada a las fixtures de Storybook desde fuera del paquete.
 *
 * La app de escritorio los usa mientras no está conectada al harness. Cuando lo esté, deja de importar
 * `phantom-ui/demo` y nada más cambia: los componentes reciben los mismos tipos. Ningún módulo de runtime
 * del paquete importa de aquí.
 */
export { defaultWorkspace, emptyWorkspace } from '../patterns/canvas/__stories__/fixtures';
export * as sessions from '../patterns/session/__stories__/fixtures';
export * as sessionDemo from '../patterns/session/__stories__/demo';
export * as reviewDemo from '../patterns/review/__stories__/demo';
export { pushConflictReview, typographyReview } from '../patterns/review/__stories__/fixtures';
export { mapItems, projects, providers, spacesOf } from '../patterns/mesa/__stories__/fixtures';
export { demoHistory, demoReply, type DemoStep } from '../patterns/mesa/__stories__/phantomDemo';
export * as settingsDemo from '../patterns/settings/__stories__/fixtures';
export { context } from '../patterns/context/__stories__/fixtures';

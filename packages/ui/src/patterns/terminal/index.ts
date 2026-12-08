/**
 * API pública del patrón Terminal: la vista de xterm que monta la app dentro del nodo de una terminal.
 * Lo de `__stories__/` (stories y datos de muestra) solo lo carga Storybook.
 */

export { TerminalClosed, TerminalView } from './TerminalView';
export type { TerminalClosedProps, TerminalNotice, TerminalPlace, TerminalSize, TerminalViewHandle, TerminalViewProcess, TerminalViewProps } from './TerminalView';
export { readTerminalTheme } from './theme';

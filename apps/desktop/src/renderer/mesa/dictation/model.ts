/**
 * Dictado al campo con foco: lo que no toca el DOM. El atajo solo se escucha dentro de la ventana de la app
 * (un `keydown` de la página), nunca como atajo global del sistema.
 */

/** Ctrl+Shift+M (⌘⇧M en Mac), el de la app anterior. Sin Alt, para no pisar combinaciones de teclado internacional. */
export const DICTATION_SHORTCUT = 'Ctrl+Shift+M';
export function isDictationShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; repeat?: boolean }): boolean {
  return !event.repeat && !event.altKey && event.shiftKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'm';
}

export type DictationKind = 'field' | 'editable' | 'terminal';

/** Lo que se sabe del elemento con foco, ya leído del DOM. */
export interface FocusFacts {
  tag: string;
  /** `type` de un `<input>`. */
  type?: string;
  editable: boolean;
  disabled: boolean;
  readOnly: boolean;
  /** Está dentro de una terminal (xterm). */
  terminal: boolean;
}

const TEXT_INPUTS = new Set(['', 'text', 'search', 'url', 'email', 'tel']);

/** Qué clase de destino es, o por qué no se puede dictar ahí. Las contraseñas y los campos bloqueados nunca reciben dictado. */
export function dictationKind(facts: FocusFacts | undefined): { kind: DictationKind } | { reason: string } {
  const nowhere = { reason: `Pon el cursor en un campo de texto, una nota o una terminal y pulsa ${DICTATION_SHORTCUT}.` };
  if (!facts) return nowhere;
  if (facts.terminal) return { kind: 'terminal' };
  if (facts.disabled || facts.readOnly) return { reason: 'Ese campo no se puede editar ahora.' };
  if (facts.tag === 'textarea') return { kind: 'field' };
  if (facts.tag === 'input') return facts.type === 'password' ? { reason: 'No se dicta en un campo de contraseña.' } : TEXT_INPUTS.has(facts.type ?? '') ? { kind: 'field' } : nowhere;
  return facts.editable ? { kind: 'editable' } : nowhere;
}

/** En una terminal lo dictado es texto literal: ni secuencias de control ni Enter. Enter lo pulsa la persona. */
export const terminalText = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();

/** Lo dictado no se pega a la palabra anterior: si antes del cursor hay texto sin espacio, se añade uno. */
export function spaced(before: string, text: string): string {
  const said = text.trim();
  return said && before && !/\s$/.test(before) && !/^[,.;:!?)\]}]/.test(said) ? ` ${said}` : said;
}

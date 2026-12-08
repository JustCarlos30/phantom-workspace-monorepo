/** Dictado al campo con foco: la parte que lee y escribe el DOM. La decisión está en `./model`. */
import { dictationKind, spaced, terminalText, type DictationKind, type FocusFacts } from './model';

export interface DictationTarget {
  kind: DictationKind;
  /** Cómo se nombra el destino en el aviso («Mensaje para Suma», «la terminal»). */
  label: string;
  /** Sigue en la página y se puede escribir en él. */
  valid(): boolean;
  /** Escribe lo dictado donde estaba el cursor. No envía nada: Enter es de la persona. */
  insert(text: string): void;
}

const inTerminal = (element: Element) => element.closest('.xterm') !== null;

function facts(element: Element | null): FocusFacts | undefined {
  if (!(element instanceof HTMLElement) || element === document.body) return undefined;
  const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : undefined;
  return {
    tag: element.tagName.toLowerCase(), ...(element instanceof HTMLInputElement ? { type: element.type } : {}), editable: element.isContentEditable,
    disabled: field?.disabled === true || element.getAttribute('aria-disabled') === 'true', readOnly: field?.readOnly === true, terminal: inTerminal(element),
  };
}

function labelOf(element: HTMLElement, kind: DictationKind): string {
  if (kind === 'terminal') return element.closest('[data-keys]')?.querySelector('[aria-label^="Terminal"]')?.getAttribute('aria-label') ?? 'la terminal';
  const labelled = element.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ');
  const own = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.labels?.[0]?.textContent?.trim() || element.placeholder : undefined;
  return element.getAttribute('aria-label') || labelled || own || (kind === 'editable' ? 'la nota' : 'el campo con foco');
}

/** El destino del dictado: el elemento con foco ahora, o por qué no vale. */
export function focusedTarget(): DictationTarget | { reason: string } {
  const element = document.activeElement, known = dictationKind(facts(element));
  if ('reason' in known || !(element instanceof HTMLElement)) return 'reason' in known ? known : { reason: 'No hay un campo con foco.' };
  const { kind } = known;
  return {
    kind, label: labelOf(element, kind),
    valid: () => element.isConnected && !('reason' in dictationKind(facts(element))),
    insert(text) {
      element.focus({ preventScroll: true });
      if (kind === 'terminal') {
        // Como un pegado: xterm lo entrega al proceso por su camino de entrada (con pegado entre corchetes si el programa lo pide).
        const data = new DataTransfer(); data.setData('text/plain', terminalText(text));
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        return;
      }
      const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : undefined;
      const before = field ? field.value.slice(0, field.selectionStart ?? field.value.length) : window.getSelection()?.anchorNode?.textContent?.slice(0, window.getSelection()?.anchorOffset) ?? '';
      const said = spaced(before, text);
      // `insertText` escribe como el teclado: React ve el cambio y deshacer funciona.
      if (document.execCommand('insertText', false, said) || !field) return;
      const start = field.selectionStart ?? field.value.length, end = field.selectionEnd ?? start;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field) as object, 'value')?.set;
      setter?.call(field, `${field.value.slice(0, start)}${said}${field.value.slice(end)}`);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.setSelectionRange(start + said.length, start + said.length);
    },
  };
}

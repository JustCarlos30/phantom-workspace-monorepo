/**
 * El tema de xterm sale de los tokens (`--ph-terminal-*`, `--ph-ansi-*`, `--ph-cursor`, `--ph-selection`).
 * xterm pinta con valores concretos y solo entiende colores sRGB, así que cada token se resuelve en el
 * elemento (hereda tema y ámbito) y se pasa a `#rrggbb` o `rgba()` con un lienzo de un píxel.
 */
import type { ITheme } from '@xterm/xterm';

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'] as const;
const camel = (name: string) => name.replace(/-(\w)/g, (_match, letter: string) => letter.toUpperCase());

/** Convierte cualquier color CSS ya resuelto (oklch, color-mix…) a sRGB. `null` si el navegador no lo pinta. */
export function toSrgb(color: string, context: CanvasRenderingContext2D | null): string | null {
  if (!context || !color) return null;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
  if (a === 0) return null;
  const hex = `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  return a === 255 ? hex : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

/** Lee el tema vigente en `element`. Un token que no se pueda resolver se omite: xterm usa su valor propio. */
export function readTerminalTheme(element: HTMLElement): ITheme {
  const probe = element.ownerDocument.createElement('span');
  probe.style.display = 'none';
  element.append(probe);
  const context = element.ownerDocument.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const read = (token: string) => {
    probe.style.color = `var(--ph-${token})`;
    return toSrgb(getComputedStyle(probe).color, context) ?? undefined;
  };
  const theme: Record<string, string | undefined> = {
    background: read('terminal-bg'),
    foreground: read('terminal-ink'),
    cursor: read('cursor'),
    cursorAccent: read('terminal-bg'),
    selectionBackground: read('selection'),
  };
  for (const name of ANSI) {
    theme[name] = read(`ansi-${name}`);
    theme[camel(`bright-${name}`)] = read(`ansi-bright-${name}`);
  }
  probe.remove();
  return Object.fromEntries(Object.entries(theme).filter(([, value]) => value !== undefined)) as ITheme;
}

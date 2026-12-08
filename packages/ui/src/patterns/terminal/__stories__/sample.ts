/**
 * Datos de muestra para Storybook: lo que escribiría un PTY, con sus secuencias ANSI. No hay proceso detrás.
 */
const ESC = '\x1b';
const sgr = (code: string, text: string) => `${ESC}[${code}m${text}${ESC}[0m`;
const PROMPT = `${sgr('1;32', 'carlos@taller')}:${sgr('1;34', '~/phantom')}$ `;

/** Una sesión de shell corta: estado de Git y las pruebas de un paquete. */
export const SHELL = [
  `${PROMPT}git status --short`,
  ` ${sgr('31', 'M')} apps/desktop/src/main/terminals.ts`,
  `${sgr('32', 'A')}  packages/ui/src/patterns/terminal/TerminalView.tsx`,
  `${sgr('31', '??')} docs/arquitectura/terminal.md`,
  `${PROMPT}node --test test/terminals.test.mjs`,
  `${sgr('32', '✔')} la foto lista solo las terminales del proyecto ${sgr('90', '(4.1ms)')}`,
  `${sgr('32', '✔')} la salida solo cruza con la vista montada ${sgr('90', '(1.8ms)')}`,
  `${sgr('32', '✔')} reconecta tras un corte del host ${sgr('90', '(12.6ms)')}`,
  `${sgr('90', 'ℹ tests 3 · pass 3 · fail 0')}`,
  PROMPT,
].join('\r\n');

/** Los dieciséis colores ANSI, para comprobar el tema en claro y en oscuro. */
export const PALETTE = [
  'Normales  ' + [30, 31, 32, 33, 34, 35, 36, 37].map((code) => sgr(String(code), ' abc ')).join(''),
  'Brillantes' + [90, 91, 92, 93, 94, 95, 96, 97].map((code) => sgr(String(code), ' abc ')).join(''),
  'Fondos    ' + [41, 42, 43, 44, 45, 46].map((code) => sgr(`${code};30`, ' abc ')).join(''),
  `${sgr('1', 'negrita')} ${sgr('3', 'cursiva')} ${sgr('4', 'subrayado')} ${sgr('7', 'inverso')}`,
  '',
].join('\r\n');

/** Mucha salida, para ver el historial y «Ir al final». */
export const LONG = Array.from({ length: 120 }, (_, index) => `${sgr('90', String(index + 1).padStart(3, ' '))}  compilando módulo ${index + 1} de 120`).join('\r\n') + `\r\n${PROMPT}`;

/** Un agente que pide confiar en la carpeta: lo que el host lee de la pantalla como «Te necesita». */
export const TRUST = [
  `${sgr('1', 'Accessing workspace:')}`,
  '',
  '  /home/carlos/phantom',
  '',
  '  Quick safety check: Is this a project you created or one you trust?',
  '',
  `  ${sgr('36', '❯ 1. Yes, I trust this folder')}`,
  '    2. No, exit',
  '',
  `  ${sgr('90', 'Enter to confirm · Esc to cancel')}`,
].join('\r\n');

export const SAMPLE_PROMPT = PROMPT;

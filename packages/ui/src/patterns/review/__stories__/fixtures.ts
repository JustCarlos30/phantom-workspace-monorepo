/**
 * Revisiones de ejemplo con la forma propuesta en `model.ts`. El texto de los trozos es el de este
 * repositorio: la sesión «Tipografía Onest y Commit Mono» de los fixtures de sesión.
 */
import type { DiffLine, Review, ReviewFile } from '../model';

const c = (old: number, next: number, text: string): DiffLine => ({ kind: 'context', old, new: next, text });
const a = (next: number, text: string): DiffLine => ({ kind: 'add', new: next, text });
const d = (old: number, text: string): DiffLine => ({ kind: 'del', old, text });

/** Todo un archivo nuevo, numerado desde 1. */
const created = (lines: string[]): DiffLine[] => lines.map((text, index) => a(index + 1, text));
/** Todo un archivo borrado. */
const removed = (lines: string[]): DiffLine[] => lines.map((text, index) => d(index + 1, text));

/* ---------- Tipografía Onest y Commit Mono (Claude, con plan) ---------- */

const packageJson: ReviewFile = {
  id: 'package',
  path: 'package.json',
  kind: 'modified',
  phase: 'p1',
  outOfScope: true,
  hunks: [
    {
      id: 'package-1',
      scope: '"dependencies"',
      step: { index: 6, tool: 'Edit', said: 'Añado las dos fuentes como dependencias para empaquetarlas.' },
      lines: [
        c(18, 18, '  "dependencies": {'),
        c(19, 19, '    "@hugeicons/core-free-icons": "4.4.0",'),
        c(20, 20, '    "@hugeicons/react": "1.1.10",'),
        d(21, '    "@fontsource-variable/geist": "5.3.0",'),
        d(22, '    "@fontsource-variable/geist-mono": "5.3.0",'),
        a(21, '    "@fontsource-variable/onest": "5.3.1",'),
        a(22, '    "@fontsource/commit-mono": "5.3.0",'),
        c(23, 23, '    "react": "19.3.1",'),
      ],
    },
  ],
};

const geist: ReviewFile = {
  id: 'geist',
  path: 'src/foundations/geist.css',
  kind: 'deleted',
  phase: 'p1',
  hunks: [
    {
      id: 'geist-1',
      step: { index: 8, tool: 'Bash', said: 'Geist ya no la usa nadie: borro su hoja.' },
      lines: removed([
        '/* Geist, la fuente de la v3. */',
        '@font-face {',
        "  font-family: 'Geist Variable';",
        '  font-style: normal;',
        '  font-display: swap;',
        '  font-weight: 100 900;',
        "  src: url('./fonts/geist.woff2') format('woff2-variations');",
        '}',
      ]),
    },
  ],
};

const fonts: ReviewFile = {
  id: 'fonts',
  path: 'src/foundations/fonts.css',
  kind: 'modified',
  phase: 'p1',
  hunks: [
    {
      id: 'fonts-1',
      step: { index: 7, tool: 'Edit', said: 'Importo solo los pesos que usa la escala: 400, 500 y 700 de la mono.' },
      lines: [
        d(1, "@import '@fontsource-variable/geist';"),
        d(2, "@import '@fontsource-variable/geist-mono';"),
        a(1, "@import '@fontsource-variable/onest';"),
        a(2, "@import '@fontsource/commit-mono/400.css';"),
        a(3, "@import '@fontsource/commit-mono/500.css';"),
        a(4, "@import '@fontsource/commit-mono/700.css';"),
        c(3, 5, "@import '@fontsource-variable/figtree';"),
      ],
    },
  ],
};

const tokens: ReviewFile = {
  id: 'tokens',
  path: 'src/foundations/tokens.css',
  kind: 'modified',
  phase: 'p2',
  hunks: [
    {
      id: 'tokens-1',
      scope: ':root',
      step: { index: 9, tool: 'Edit', said: 'Onest como sans y como display; Commit Mono como mono. Geist sale entero.' },
      lines: [
        c(352, 352, '/* ---------- Tipografía ---------- */'),
        c(353, 353, ':root {'),
        d(354, "  --ph-font-sans: 'Geist Variable', system-ui, sans-serif;"),
        d(355, "  --ph-font-mono: 'Geist Mono Variable', ui-monospace, monospace;"),
        a(354, "  --ph-font-sans: 'Onest Variable', system-ui, sans-serif;"),
        a(355, '  --ph-font-display: var(--ph-font-sans);'),
        a(356, "  --ph-font-mono: 'Commit Mono', ui-monospace, monospace;"),
        c(356, 357, '}'),
      ],
    },
    {
      id: 'tokens-2',
      scope: ':root',
      gap: {
        count: 12,
        lines: [
          '',
          '/* Roles: peso, tamaño/interlineado y familia. Display solo en títulos. */',
          ':root {',
          '  /* Medidas en rem: siguen al tamaño de letra del sistema. */',
          '  --ph-type-scale: 1;',
          '',
          '  /* Display y título llevan la familia de display; el resto, la sans. */',
          '  --ph-type-weight-strong: 600;',
          '  --ph-type-weight-control: 500;',
          '  --ph-type-weight-body: 400;',
          '',
          '  /* Escala */',
        ],
      },
      step: { index: 11, tool: 'Edit', said: 'Subo el interlineado de título y titular: con Onest se apretaban.' },
      lines: [
        c(369, 370, '  --ph-type-display: 600 1.75rem/2.125rem var(--ph-font-display);'),
        d(370, '  --ph-type-title: 600 1.25rem/1.5rem var(--ph-font-sans);'),
        d(371, '  --ph-type-headline: 600 1rem/1.25rem var(--ph-font-sans);'),
        a(371, '  --ph-type-title: 600 1.25rem/1.625rem var(--ph-font-display);'),
        a(372, '  --ph-type-headline: 600 1rem/1.375rem var(--ph-font-sans);'),
        c(372, 373, '  --ph-type-body: 400 0.875rem/1.25rem var(--ph-font-sans);'),
        c(373, 374, '  --ph-type-control: 500 0.875rem/1.25rem var(--ph-font-sans);'),
      ],
    },
    {
      id: 'tokens-3',
      gap: { count: 5 },
      step: { index: 12, tool: 'Edit', said: 'El tracking de la escala anterior era de Geist; lo ajusto a Onest.' },
      lines: [
        c(379, 380, ''),
        d(380, '  --ph-tracking-display: -0.03em;'),
        d(381, '  --ph-tracking-title: -0.02em;'),
        a(381, '  --ph-tracking-display: -0.02em;'),
        a(382, '  --ph-tracking-title: -0.015em;'),
        c(382, 383, '  --ph-tracking-headline: -0.01em;'),
        a(384, '  --ph-tracking-code: 0;'),
        c(383, 385, '  --ph-tracking-body: 0;'),
      ],
    },
  ],
};

const specimen: ReviewFile = {
  id: 'specimen',
  path: 'src/foundations/TypeSpecimen.tsx',
  kind: 'modified',
  phase: 'p3',
  hunks: [
    {
      id: 'specimen-1',
      step: { index: 15, tool: 'Edit', said: 'La página enseña las tres sans y las tres mono para compararlas en oscuro y claro.' },
      lines: [
        c(11, 11, "import { Section, type PairTheme } from './ColorKit';"),
        c(12, 12, "import './tipografia.specimen.css';"),
        c(13, 13, ''),
        a(14, "type Sans = 'onest' | 'figtree' | 'madefor';"),
        a(15, "type Mono = 'commit' | 'maple' | 'jetbrains';"),
        a(16, ''),
        c(14, 17, 'const THEMES: SegmentedOption<PairTheme>[] = ['),
      ],
    },
    {
      id: 'specimen-2',
      gap: { count: 3, lines: ["  { id: 'dark', label: 'Oscuro' },", "  { id: 'light', label: 'Claro' },", '];'] },
      step: { index: 15, tool: 'Edit' },
      lines: [
        c(18, 21, ''),
        a(22, 'const SANS: SegmentedOption<Sans>[] = ['),
        a(23, "  { id: 'onest', label: 'Onest' },"),
        a(24, "  { id: 'figtree', label: 'Figtree' },"),
        a(25, "  { id: 'madefor', label: 'Wix Madefor' },"),
        a(26, '];'),
        a(27, ''),
        a(28, 'const MONO: SegmentedOption<Mono>[] = ['),
        a(29, "  { id: 'commit', label: 'Commit Mono' },"),
        a(30, "  { id: 'maple', label: 'Maple Mono' },"),
        a(31, "  { id: 'jetbrains', label: 'JetBrains Mono' },"),
        a(32, '];'),
        a(33, ''),
        c(19, 34, 'const ROLES = ['),
        c(20, 35, "  { role: 'display', spec: '600 · 28/34 · −0,02em', text: 'Phantom Workspace: 3 misiones abiertas' },"),
        d(21, "  { role: 'title', spec: '600 · 20/24 · −0,02em', text: '¿Retomamos la sesión de diseño?' },"),
        d(22, "  { role: 'headline', spec: '600 · 16/20 · −0,01em', text: 'Año 2026 · Contexto del proyecto' },"),
        a(36, "  { role: 'title', spec: '600 · 20/26 · −0,015em', text: '¿Retomamos la sesión de diseño?' },"),
        a(37, "  { role: 'headline', spec: '600 · 16/22 · −0,01em', text: 'Año 2026 · Contexto del proyecto' },"),
        c(23, 38, "  { role: 'body', spec: '400 · 14/20', text: 'Titi guardó 12 pendientes y la conversación de ayer; nada se perdió al cerrar.' },"),
      ],
    },
  ],
};

const typography: ReviewFile = {
  id: 'typography',
  path: 'src/foundations/Typography.mdx',
  kind: 'modified',
  phase: 'p3',
  hunks: [
    {
      id: 'typography-1',
      step: { index: 16, tool: 'Edit', said: 'Cuento en la página por qué van empaquetadas.' },
      lines: [
        c(6, 6, '# Tipografía'),
        c(7, 7, ''),
        d(8, 'Geist para todo: interfaz y código.'),
        a(8, 'Onest para la interfaz y Commit Mono para terminal y código. Las dos van empaquetadas'),
        a(9, '(`@fontsource`), así que se ven igual sin conexión.'),
        c(9, 10, ''),
        c(10, 11, '<TypeSpecimen />'),
      ],
    },
  ],
};

const specimenCss: ReviewFile = {
  id: 'specimen-css',
  path: 'src/foundations/tipografia.specimen.css',
  kind: 'new',
  phase: 'p3',
  hunks: [
    {
      id: 'specimen-css-1',
      step: { index: 17, tool: 'Write', said: 'Los especímenes de tipo tenían estilos sueltos; los junto en su hoja.' },
      lines: created([
        '/* Especímenes de tipografía: rol, medida y muestra en una fila. */',
        '.ty-role {',
        '  display: grid;',
        '  grid-template-columns: 7rem 10rem minmax(0, 1fr);',
        '  gap: var(--ph-gap-related);',
        '  align-items: baseline;',
        '}',
        '',
        '.ty-spec {',
        '  color: var(--ph-ink-3);',
        '  font: var(--ph-type-code);',
        '}',
        '',
        '.ty-sample[data-role="code"] {',
        '  font: var(--ph-type-code);',
        '  letter-spacing: var(--ph-tracking-code);',
        '}',
      ]),
    },
  ],
};

const lockfile: ReviewFile = {
  id: 'lock',
  path: 'package-lock.json',
  kind: 'modified',
  phase: 'p1',
  generated: true,
  hunks: [
    {
      id: 'lock-1',
      scope: '"packages"',
      lines: [
        c(1203, 1203, '    },'),
        d(1204, '    "node_modules/@fontsource-variable/geist": {'),
        d(1205, '      "version": "5.3.0",'),
        d(1206, '      "resolved": "https://registry.npmjs.org/@fontsource-variable/geist/-/geist-5.3.0.tgz",'),
        d(1207, '      "license": "OFL-1.1"'),
        a(1204, '    "node_modules/@fontsource-variable/onest": {'),
        a(1205, '      "version": "5.3.1",'),
        a(1206, '      "resolved": "https://registry.npmjs.org/@fontsource-variable/onest/-/onest-5.3.1.tgz",'),
        a(1207, '      "license": "OFL-1.1"'),
        a(1208, '    },'),
        a(1209, '    "node_modules/@fontsource/commit-mono": {'),
        a(1210, '      "version": "5.3.0",'),
        a(1211, '      "resolved": "https://registry.npmjs.org/@fontsource/commit-mono/-/commit-mono-5.3.0.tgz",'),
        a(1212, '      "license": "OFL-1.1"'),
        c(1208, 1213, '    },'),
      ],
    },
  ],
};

/** Terminó y lo declaró para revisar: Claude, con plan, contrato y checks. */
export const typographyReview: Review = {
  sessionId: 'review',
  title: 'Tipografía Onest y Commit Mono',
  provider: 'claude',
  branch: 'sesion/tipografia',
  base: 'main',
  goal: 'Pon Onest como sans y Commit Mono como mono, empaquetadas, y que Foundations las enseñe en oscuro y claro.',
  phases: [
    { id: 'p1', title: 'Fuentes empaquetadas', status: 'done' },
    { id: 'p2', title: 'Escala tipográfica', status: 'done' },
    { id: 'p3', title: 'Páginas de Foundations', status: 'done' },
  ],
  files: [packageJson, geist, fonts, tokens, specimen, typography, specimenCss, lockfile],
  checks: [
    { name: 'npm run typecheck', state: 'passed' },
    { name: 'npm run lint:css', state: 'passed' },
  ],
  integration: 'ready',
  viewed: ['fonts'],
};

/** La misma, al integrar: `tokens.css` choca con lo que entró en main mientras tanto. */
export const conflictReview: Review = {
  ...typographyReview,
  integration: 'conflict',
  files: typographyReview.files.map((file) => (file.id === 'tokens' ? { ...file, conflict: true } : file)),
};

/** La viste a medias, le pediste un cambio y volvió: `tokens.css` cambió desde que lo marcaste. */
export const revisitReview: Review = {
  ...typographyReview,
  viewed: ['fonts', 'tokens', 'package'],
  files: typographyReview.files.map((file) => (file.id === 'tokens' ? { ...file, changedSinceViewed: true } : file)),
};

/* ---------- Notificaciones push (Codex: sin plan ni pasos) ---------- */

export const codexReview: Review = {
  sessionId: 'push',
  title: 'Service worker y suscripción',
  provider: 'codex',
  branch: 'sesion/push',
  base: 'main',
  goal: 'Registra el service worker y guarda la suscripción en el servidor.',
  files: [
    {
      id: 'register',
      path: 'src/push/register.ts',
      kind: 'modified',
      hunks: [
        {
          id: 'register-1',
          lines: [
            c(1, 1, "import { api } from '../api';"),
            a(2, "import { urlBase64ToUint8Array } from './keys';"),
            c(2, 3, ''),
            d(3, 'export async function registerPush() {'),
            d(4, "  const registration = await navigator.serviceWorker.register('/sw.js');"),
            a(4, 'export async function registerPush(vapidKey: string) {'),
            a(5, "  if (!('serviceWorker' in navigator)) return undefined;"),
            a(6, "  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });"),
            a(7, '  const subscription = await registration.pushManager.subscribe({'),
            a(8, '    userVisibleOnly: true,'),
            a(9, '    applicationServerKey: urlBase64ToUint8Array(vapidKey),'),
            a(10, '  });'),
            a(11, "  await api.post('/push/subscriptions', subscription.toJSON());"),
            c(5, 12, '  return registration;'),
            c(6, 13, '}'),
          ],
        },
      ],
    },
    {
      id: 'keys',
      path: 'src/push/keys.ts',
      kind: 'new',
      hunks: [
        {
          id: 'keys-1',
          lines: created([
            '/** La clave pública VAPID llega en base64url; el navegador la quiere en bytes. */',
            'export function urlBase64ToUint8Array(base64: string): Uint8Array {',
            "  const padding = '='.repeat((4 - (base64.length % 4)) % 4);",
            "  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));",
            '  return Uint8Array.from(raw, (char) => char.charCodeAt(0));',
            '}',
          ]),
        },
      ],
    },
    {
      id: 'main',
      path: 'src/main.tsx',
      kind: 'modified',
      hunks: [
        {
          id: 'main-1',
          lines: [
            c(12, 12, "const root = createRoot(document.getElementById('root')!);"),
            c(13, 13, 'root.render(<App />);'),
            a(14, ''),
            a(15, 'registerPush(import.meta.env.VITE_VAPID_KEY).catch(() => undefined);'),
          ],
        },
      ],
    },
    {
      id: 'test',
      path: 'test/push.mjs',
      kind: 'new',
      hunks: [
        {
          id: 'test-1',
          lines: created([
            "import { test } from 'node:test';",
            "import assert from 'node:assert/strict';",
            "import { urlBase64ToUint8Array } from '../src/push/keys.ts';",
            '',
            "test('convierte la clave pública VAPID', () => {",
            "  const bytes = urlBase64ToUint8Array('BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U');",
            '  assert.equal(bytes.length, 65);',
            '  assert.equal(bytes[0], 4);',
            '});',
          ]),
        },
      ],
    },
  ],
};

/** La de Codex al integrar: `main.tsx` choca con lo que entró en main mientras trabajaba. */
export const pushConflictReview: Review = {
  ...codexReview,
  integration: 'conflict',
  files: codexReview.files.map((file) => (file.id === 'main' ? { ...file, conflict: true } : file)),
};

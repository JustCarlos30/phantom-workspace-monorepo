/**
 * Ejes del tema: atributos `data-*` que cambian valores de tokens en un subárbol. Un eje nunca
 * crea nombres nuevos (STANDARDS §2): solo sobrescribe tokens ya definidos en un grupo.
 *
 * Los ejes de usuario (`ambient`, `sans`, `mono`, `density`) los maneja `useTheme()`. Los de
 * composición (`sheet`, `dots`, `canvas`, `press`) los pone un patrón en un ancestro (ADR 0006).
 * El tema claro/oscuro es su propio eje (`colorByTheme`, `materialByTheme`).
 */

export type Overrides = Readonly<Record<string, string>>;

export interface Axis<O extends string = string> {
  /** Atributo sin el prefijo `data-`. */
  attribute: string;
  description: string;
  options: Readonly<Record<O, Overrides>>;
  /** Opción que también vale en `:root` cuando nadie pone el atributo. */
  default?: NoInfer<O>;
  /**
   * Se redeclara dentro de cada `[data-theme]` descendiente, porque sus valores dependen del tema
   * local (p. ej. el ambiente toma `--ph-sys-*` del tema donde se pinta).
   */
  throughThemes?: boolean;
}

function axis<const O extends string>(definition: Axis<O>): Axis<O> {
  return definition;
}

const ambientOption = (tone: string): Overrides => ({
  ambient: `var(--ph-sys-${tone})`,
  tint: `var(--ph-sys-${tone}-text)`,
  'tint-soft': `var(--ph-sys-${tone}-soft)`,
});

export const ambient = axis({
  attribute: 'ambient',
  description:
    'Color del proyecto: tiñe muy poco el lienzo y lo recoge el vidrio de lo que flota. Va en el propio elemento o en un ancestro de un `data-theme`. Por defecto blue.',
  throughThemes: true,
  options: {
    blue: ambientOption('blue'),
    purple: ambientOption('purple'),
    pink: ambientOption('pink'),
    red: ambientOption('red'),
    orange: ambientOption('orange'),
    yellow: ambientOption('yellow'),
    green: ambientOption('green'),
    cyan: ambientOption('cyan'),
    none: { ambient: 'transparent', tint: 'var(--ph-sys-blue-text)', 'tint-soft': 'var(--ph-sys-blue-soft)' },
  },
});

export const sans = axis({
  attribute: 'sans',
  description: 'Familia de texto. `madefor` usa un corte propio para títulos.',
  default: 'onest',
  options: {
    onest: { 'font-sans': "'Onest Variable', system-ui, sans-serif", 'font-display': 'var(--ph-font-sans)' },
    figtree: { 'font-sans': "'Figtree Variable', system-ui, sans-serif", 'font-display': 'var(--ph-font-sans)' },
    madefor: {
      'font-sans': "'Wix Madefor Text Variable', system-ui, sans-serif",
      'font-display': "'Wix Madefor Display Variable', system-ui, sans-serif",
    },
  },
});

export const mono = axis({
  attribute: 'mono',
  description: 'Familia monoespaciada: terminales, código y datos.',
  default: 'commit',
  options: {
    commit: { 'font-mono': "'Commit Mono', ui-monospace, monospace" },
    maple: { 'font-mono': "'Maple Mono', ui-monospace, monospace" },
    jetbrains: { 'font-mono': "'JetBrains Mono Variable', ui-monospace, monospace" },
  },
});

export const density = axis({
  attribute: 'density',
  description: 'Holgada por defecto; `compact` baja alturas, rellenos y separaciones en un solo punto.',
  options: {
    compact: {
      'size-control': '2rem',
      'size-control-sm': '1.75rem',
      'size-row': '1.75rem',
      'size-row-comfortable': '2rem',
      'inset-row': '0.5rem',
      'inset-control': '0.75rem',
      'inset-sidebar': '0.5rem',
      'gap-inline': '0.375rem',
      'gap-related': '0.5rem',
    },
  },
});

export const sheet = axis({
  attribute: 'sheet',
  description:
    'Hoja: lo que flota y se queda (instrumentos de la mesa). Hover, pulsado y selección son translúcidos con el relieve del Badge, en lugar de un relleno opaco que tapa el material.',
  options: {
    '': {
      fill: 'var(--ph-sheet-hover)',
      'fill-hover': 'var(--ph-sheet-press)',
      'fill-press': 'var(--ph-sheet-press)',
      selection: 'var(--ph-sheet-selected)',
      'state-relief': 'var(--ph-sheet-relief)',
    },
  },
});

export const dots = axis({
  attribute: 'dots',
  description: 'Puntos planos: sin halo, para listas que se leen de un vistazo.',
  options: { plain: { 'dot-halo': '0%' } },
});

export const canvas = axis({
  attribute: 'canvas',
  description: 'Lienzo profundo: el lienzo toma el índigo del satín profundo.',
  options: { deep: { canvas: 'var(--ph-canvas-deep)' } },
});

export const press = axis({
  attribute: 'press',
  description: 'Lo que aplica un control al pulsarse.',
  options: {
    dim: { 'press-opacity': 'var(--ph-press-dim)' },
    scale: { 'press-transform': 'scale(var(--ph-press-scale))' },
  },
});

export const motionPause = axis({
  attribute: 'motion',
  description: 'Pausa todas las animaciones infinitas de un subárbol sin tocar su interior (STANDARDS §3).',
  options: { paused: { 'motion-state': 'paused' } },
});

/** Ejes de usuario: los que guarda y aplica `useTheme()`. */
export const userAxes = { ambient, sans, mono, density } as const;

/** Ejes de composición: los pone un patrón en un ancestro. */
export const compositionAxes = { sheet, dots, canvas, press, motionPause } as const;

/** Con movimiento reducido, todo lo que dura o escala se vuelve instantáneo. */
export const reducedMotion: Overrides = {
  'duration-press': '0ms',
  'duration-control': '0ms',
  'duration-float': '0ms',
  'duration-exit': '0ms',
  'scale-in': '1',
  'scale-out': '1',
  'scale-grab': '1',
  'press-scale': '1',
};

export type Ambient = keyof typeof ambient.options;
export type Sans = keyof typeof sans.options;
export type Mono = keyof typeof mono.options;
export type Density = 'comfortable' | keyof typeof density.options;

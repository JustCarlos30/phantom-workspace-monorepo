/**
 * Emite todos los tokens como variables CSS. Es el único sitio que escribe `--ph-*` de fundamento
 * (STANDARDS §2), y se evalúa en build: el registro no llega al bundle.
 *
 * El orden importa. Varios bloques tienen la misma especificidad, así que gana el último:
 * tema → roles → ambiente → derivados del ambiente → hoja, puntos y lienzo → familias →
 * tipografía → escalas fijas → densidad y pulsado → temas personalizados → movimiento reducido.
 */
import { globalStyle } from '@vanilla-extract/css';
import {
  canvas,
  cssVar,
  density,
  dots,
  groups,
  mono,
  motionPause,
  press,
  reducedMotion,
  sans,
  sheet,
  themedGroups,
  ambient,
  type Axis,
  type Group,
  type Overrides,
  type Scope,
  type ThemedGroup,
} from '../tokens/index.ts';
import { customThemes, themeSelector } from './themes.ts';

const SCOPE_SELECTOR: Record<Scope, string> = {
  root: ':root',
  theme: ':root, [data-theme]',
  ambient: ':root, [data-theme], [data-ambient], [data-ambient] [data-theme]',
  font: ':root, [data-sans], [data-mono]',
};

const toVars = (overrides: Overrides) =>
  Object.fromEntries(Object.entries(overrides).map(([name, value]) => [cssVar(name), value]));

function emitThemes() {
  for (const scheme of ['light', 'dark'] as const) {
    const values: Record<string, string> = {};
    for (const g of themedGroups as readonly ThemedGroup[]) {
      for (const [name, t] of Object.entries(g.tokens)) values[name] = t[scheme];
    }
    const selector = scheme === 'light' ? ':root, [data-theme="light"]' : '[data-theme="dark"]';
    globalStyle(selector, { colorScheme: scheme, vars: toVars(values) });
  }
}

function emitScope(scope: Scope) {
  for (const g of groups as readonly Group[]) {
    if (g.scope !== scope) continue;
    globalStyle(SCOPE_SELECTOR[scope], {
      vars: toVars(Object.fromEntries(Object.entries(g.tokens).map(([name, t]) => [name, t.value]))),
    });
  }
}

function emitAxis(a: Axis) {
  for (const [option, overrides] of Object.entries(a.options)) {
    const own = option === '' ? `[data-${a.attribute}]` : `[data-${a.attribute}="${option}"]`;
    const selectors = [own];
    if (option === a.default) selectors.unshift(':root');
    if (a.throughThemes) selectors.push(`${own} [data-theme]`);
    globalStyle(selectors.join(', '), { vars: toVars(overrides) });
  }
}

emitThemes();
emitScope('theme');
emitAxis(ambient);
emitScope('ambient');
emitAxis(sheet);
emitAxis(dots);
emitAxis(canvas);
emitAxis(sans);
emitAxis(mono);
emitScope('font');
emitScope('root');
emitAxis(density);
emitAxis(press);
emitAxis(motionPause);

for (const theme of customThemes) {
  globalStyle(themeSelector(theme.id), { vars: toVars(theme.overrides) });
}

globalStyle(':root', { '@media': { '(prefers-reduced-motion: reduce)': { vars: toVars(reducedMotion) } } });

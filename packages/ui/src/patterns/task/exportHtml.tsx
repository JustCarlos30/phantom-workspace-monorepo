import { renderToStaticMarkup } from 'react-dom/server';
import { shortId, taskTitle, type TaskRecord } from './model';
import { TaskDocument } from './TaskDocument';

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** La ficha como marcado estático: el mismo `TaskDocument` de la hoja, con su título de página. */
export const taskMarkup = (task: TaskRecord) => renderToStaticMarkup(<TaskDocument task={task} level={1} />);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Las clases que usa un marcado. */
function classesOf(markup: string): Set<string> {
  const found = new Set<string>();
  for (const match of markup.matchAll(/class="([^"]+)"/g)) for (const name of match[1]!.split(/\s+/)) if (name) found.add(name);
  return found;
}

/** Reglas de tokens: selectores hechos solo de `:root`, `html` y atributos (`[data-theme]`, `[data-sans]`…) que declaran `--ph-*`. */
const TOKEN_SELECTOR = /^(:root|html|(\[[^\]]+\])+)(\s+(\[[^\]]+\])+)*$/;
const isTokenRule = (rule: CSSStyleRule) =>
  rule.selectorText.split(',').every((selector) => TOKEN_SELECTOR.test(selector.trim())) &&
  Array.from(rule.style).some((name) => name.startsWith('--ph-'));

/**
 * El CSS que necesita un marcado, sacado de las hojas cargadas en la página: las reglas de tokens (`--ph-*`
 * en `:root` y `[data-theme]`), las que nombran alguna de sus clases y las animaciones que estas usan.
 * Las clases son las que genera vanilla-extract (`TaskSheet_doc__1a2b3c` en desarrollo, un hash corto en
 * producción): se buscan por su nombre literal en el selector, así que valen igual las reglas de `style()`
 * que los `globalStyle` que las citan (`.a > summary`, `details[open] .b`). Los keyframes también llevan
 * nombre generado y se encuentran igual. Las fuentes no se incrustan: el `.html` cae en las del sistema.
 */
export function collectCss(markup: string, sheets: Iterable<CSSStyleSheet> = typeof document === 'undefined' ? [] : document.styleSheets): string {
  const classes = [...classesOf(markup)];
  const patterns = classes.map((name) => new RegExp(`\\.${escapeRegExp(name)}(?![\\w-])`));
  const named = (selector: string) => patterns.some((pattern) => pattern.test(selector));
  const out: string[] = [];
  const keyframes = new Map<string, string>();

  const walk = (rules: CSSRuleList): string[] => {
    const kept: string[] = [];
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        if (isTokenRule(rule) || named(rule.selectorText)) kept.push(rule.cssText);
      } else if (rule instanceof CSSKeyframesRule) {
        keyframes.set(rule.name, rule.cssText);
      } else if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
        const inner = walk(rule.cssRules);
        if (inner.length) kept.push(`${rule instanceof CSSMediaRule ? `@media ${rule.conditionText}` : `@supports ${rule.conditionText}`} {\n${inner.join('\n')}\n}`);
      }
    }
    return kept;
  };

  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    out.push(...walk(rules));
  }
  const css = out.join('\n');
  const animations = [...keyframes].filter(([name]) => new RegExp(`(animation(-name)?:[^;]*(?<![\\w-])${escapeRegExp(name)}(?![\\w-]))`).test(css)).map(([, text]) => text);
  return [css, ...animations].join('\n');
}

export interface TaskHtmlOptions {
  /** CSS de la ficha; en el navegador, `collectCss(taskMarkup(task))`. */
  css: string;
  theme?: 'dark' | 'light';
  /** Cuándo se exportó; por defecto, ahora. */
  exportedAt?: Date;
}

/** Un `.html` autónomo: sin scripts ni recursos externos, se abre con doble clic y se puede mandar. */
export function taskHtml(task: TaskRecord, { css, theme = 'dark', exportedAt = new Date() }: TaskHtmlOptions): string {
  const title = `${taskTitle(task)} · ${shortId(task.id)}`;
  const stamp = exportedAt.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
  return `<!doctype html>
<html lang="es" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Phantom · ficha de tarea">
<title>${escape(title)}</title>
<style>
${css}
html, body { margin: 0; background: var(--ph-canvas); color: var(--ph-ink); font: var(--ph-type-body); letter-spacing: var(--ph-tracking-body); }
body { padding: var(--ph-space-32) var(--ph-space-16); }
.ph-export-foot { max-inline-size: calc(var(--ph-measure) * 2.4); margin: var(--ph-space-24) auto 0; color: var(--ph-ink-2); font: var(--ph-type-micro); }
</style>
</head>
<body>
<main>
${taskMarkup(task)}
<p class="ph-export-foot">Exportada el ${escape(stamp)} desde <code>${escape(task.id)}</code>. Fuente: <code>phantom show ${escape(task.id)}</code>.</p>
</main>
</body>
</html>
`;
}

/** Margen antes de soltar la URL del blob: revocarla en el mismo tick puede cortar la descarga. */
const REVOKE_AFTER_MS = 10_000;

export interface DownloadTaskHtmlOptions {
  /** Tema del `.html`. Por defecto, el del elemento origen (ver `themeOf`). */
  theme?: 'dark' | 'light';
  /** Elemento desde el que se exporta (p. ej. el botón): su tema manda sobre el de `<html>`. */
  source?: Element | null;
}

/**
 * Tema efectivo de un elemento: el `data-theme` de su ancestro más cercano que lo tenga (él incluido),
 * y si no hay ninguno, el de `<html>`. Un panel puede fijar su propio tema dentro de la ventana; la
 * exportación debe salir como se ve ahí. Todo lo que no sea `light` cuenta como `dark`.
 */
export function themeOf(source?: Element | null): 'dark' | 'light' {
  const value = source?.closest('[data-theme]')?.getAttribute('data-theme') ?? document.documentElement.dataset.theme;
  return value === 'light' ? 'light' : 'dark';
}

/**
 * Descarga el `.html` de la ficha (navegador). Devuelve una limpieza que revoca la URL del blob ya
 * (y cancela el temporizador que lo haría solo): quien la llame desde un componente la ejecuta al
 * desmontarse. Si nadie la llama, la URL se revoca sola pasados `REVOKE_AFTER_MS`.
 */
export function downloadTaskHtml(task: TaskRecord, { theme, source }: DownloadTaskHtmlOptions = {}): () => void {
  const html = taskHtml(task, { css: collectCss(taskMarkup(task)), theme: theme ?? themeOf(source) });
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `ficha-${shortId(task.id)}.html`;
  link.click();
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    timer = undefined;
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
  return () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    URL.revokeObjectURL(url);
  };
}

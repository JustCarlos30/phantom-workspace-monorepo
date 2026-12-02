import { useState } from 'react';
import './specimen.css';

export type Theme = 'light' | 'dark';

interface Option<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>(props: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="spec-control">
      <span className="spec-control-label">{props.label}</span>
      <div className="spec-segmented" role="group" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === props.value}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const THEME_OPTIONS: Option<Theme>[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

const a = (name: string) => ({ color: `var(--ph-ansi-${name})` });
const s = (role: string) => ({ color: `var(--ph-syntax-${role})` });

const ANSI = [
  { name: 'black', light: '= ink', dark: '= fill', bLight: '= ink-3', bDark: '= ink-3' },
  { name: 'red', light: '.55 .21 27', dark: '.72 .17 25', bLight: '.65 .22 27', bDark: '.80 .114 25' },
  { name: 'green', light: '.52 .15 148', dark: '.78 .17 148', bLight: '.86 .20 128', bDark: '.90 .21 128' },
  { name: 'yellow', light: '.54 .116 80', dark: '.84 .14 88', bLight: '.82 .16 85', bDark: '.90 .14 95' },
  { name: 'blue', light: '.52 .19 258', dark: '.72 .14 255', bLight: '.65 .17 255', bDark: '.80 .102 255' },
  { name: 'magenta', light: '.52 .21 325', dark: '.75 .16 325', bLight: '.68 .20 325', bDark: '.83 .12 325' },
  { name: 'cyan', light: '.53 .09 205', dark: '.80 .11 200', bLight: '.75 .12 200', bDark: '.88 .09 200' },
  { name: 'white', light: '= border-strong', dark: '= ink-2', bLight: '= surface', bDark: '= ink' },
];

const NEUTRALS: [string, string, string][] = [
  ['canvas', '.955 .002', '.155 .003'],
  ['surface', '.995 0', '.20 .003'],
  ['well', '.975 .002', '.135 .003'],
  ['fill', '.93 .002', '.255 .003'],
  ['fill-hover', '.905 .002', '.295 .003'],
  ['fill-press', '.88 .002', '.23 .003'],
  ['border', '.89 .002', '.285 .003'],
  ['border-strong', '.75 .003', '.42 .004'],
  ['ink-disabled', '.70 .003', '.46 .004'],
  ['ink-3', '.53 .004', '.62 .004'],
  ['ink-2', '.42 .004', '.74 .004'],
  ['ink', '.18 .004', '.94 .003'],
];

type Sample = 'fill' | 'text' | 'ring';
const ROLES: [string, string, Sample][] = [
  ['action', 'ink', 'fill'],
  ['focus', 'ansi-blue', 'ring'],
  ['selection', 'ansi-blue-soft', 'fill'],
  ['link', 'ansi-blue', 'text'],
  ['cursor', 'ansi-bright-green', 'fill'],
  ['working', 'ansi-bright-green', 'fill'],
  ['attention', 'ansi-bright-yellow', 'fill'],
  ['danger', 'ansi-red', 'text'],
  ['success', 'ansi-green', 'text'],
  ['diff-add', 'ansi-green', 'text'],
  ['diff-add-bg', 'ansi-green-soft', 'fill'],
  ['diff-del', 'ansi-red', 'text'],
  ['diff-del-bg', 'ansi-red-soft', 'fill'],
  ['syntax-keyword', 'ansi-magenta', 'text'],
  ['syntax-string', 'ansi-green', 'text'],
  ['syntax-number', 'ansi-yellow', 'text'],
  ['syntax-function', 'ansi-blue', 'text'],
  ['syntax-type', 'ansi-cyan', 'text'],
  ['syntax-comment', 'ink-3', 'text'],
  ['terminal-bg', 'well', 'fill'],
];

const DIFF: [' ' | '+' | '-', number | null, number | null, string][] = [
  [' ', 12, 12, ':root,'],
  [' ', 13, 13, '[data-theme="light"] {'],
  ['-', 14, null, '  --ph-ink: oklch(0.22 0.02 275);'],
  ['-', 15, null, '  --ph-focus: oklch(0.52 0.22 264);'],
  ['+', null, 14, '  --ph-ink: oklch(0.18 0.004 90);'],
  ['+', null, 15, '  --ph-focus: var(--ph-ansi-blue);'],
  [' ', 16, 16, '}'],
];

const SESSIONS = [
  { name: 'Rediseño del color', state: 'working', label: 'Trabajando', time: '00:12:40', selected: true },
  { name: 'Radar Git', state: 'attention', label: 'Necesita atención', time: '00:03:05' },
  { name: 'Servicios Docker', state: 'danger', label: 'Error', time: '01:15:59' },
  { name: 'Dictado por voz', state: 'success', label: 'Listo', time: '00:00:48' },
];

const value = (v: string) => (v.startsWith('=') ? v : `oklch(${v})`);

function Prompt({ cmd, cursor }: { cmd?: string; cursor?: boolean }) {
  return (
    <span className="spec-line">
      <span style={a('cyan')}>~/proyectos/phantom-workspace</span> <span style={a('magenta')}>(main)</span> ${' '}
      {cmd}
      {cursor && <span className="spec-cursor" aria-hidden="true" />}
    </span>
  );
}

function PanelHead({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="spec-panel-head">
      <h3 className="spec-panel-title">{title}</h3>
      <span className="spec-panel-meta">{meta}</span>
    </div>
  );
}

function Scene() {
  return (
    <div className="spec-scene">
      <div className="spec-panel spec-a-term spec-focused">
        <PanelHead title="Terminal" meta="zsh · 120×32" />
        <div className="spec-mono-block spec-term" tabIndex={0} role="region" aria-label="Salida de terminal">
          <Prompt cmd="git status" />
          <span className="spec-line">En la rama main</span>
          <span className="spec-line">Cambios a confirmar:</span>
          <span className="spec-line" style={a('green')}>{'  modificado:   src/foundations/tokens.css'}</span>
          <span className="spec-line">Cambios no preparados:</span>
          <span className="spec-line" style={a('red')}>{'  modificado:   src/foundations/ColorSpecimen.tsx'}</span>
          <span className="spec-line" style={a('red')}>{'  modificado:   PRODUCT.md'}</span>
          <Prompt cmd="npm test" />
          <span className="spec-line"><span style={a('green')}>ok  </span> tokens › ansi definidos        12 ms</span>
          <span className="spec-line"><span style={a('green')}>ok  </span> tokens › roles resuelven        4 ms</span>
          <span className="spec-line"><span style={a('red')}>FAIL</span> especimen › sin desborde 360   31 ms</span>
          <span className="spec-line">Tests: <span style={a('red')}>1 fallido</span>, <span style={a('green')}>2 correctos</span>, 3 en total</span>
          <span className="spec-line" style={a('yellow')}>aviso: 2 archivos sin formatear</span>
          <Prompt cursor />
        </div>
      </div>

      <div className="spec-panel spec-a-sess">
        <PanelHead title="Sesiones" meta="4 abiertas" />
        <ul className="spec-sessions" aria-label="Sesiones">
          {SESSIONS.map((x) => (
            <li key={x.name} aria-current={x.selected ? 'true' : undefined}>
              <span className="spec-session-name">{x.name}</span>
              <span className="spec-state">
                <span className="spec-dot" style={{ background: `var(--ph-${x.state})` }} aria-hidden="true" />
                {x.label}
              </span>
              <span className="spec-session-time">{x.time}</span>
            </li>
          ))}
        </ul>
        <div className="spec-row spec-actions">
          <button type="button" className="spec-btn spec-btn-primary">Nueva sesión</button>
          <button type="button" className="spec-btn spec-btn-secondary">Retomar</button>
        </div>
      </div>

      <div className="spec-panel spec-a-diff">
        <PanelHead title="Diff" meta="tokens.css +2 −2" />
        <div className="spec-mono-block" tabIndex={0} role="region" aria-label="Diff de tokens.css">
          {DIFF.map(([sign, from, to, text], i) => (
            <span
              key={i}
              className="spec-diff-row"
              style={{
                background: sign === '+' ? 'var(--ph-diff-add-bg)' : sign === '-' ? 'var(--ph-diff-del-bg)' : undefined,
              }}
            >
              <span className="spec-ln">{from ?? ''}</span>
              <span className="spec-ln">{to ?? ''}</span>
              <span
                style={{
                  color: sign === '+' ? 'var(--ph-diff-add)' : sign === '-' ? 'var(--ph-diff-del)' : undefined,
                }}
              >
                {sign}
              </span>
              <span>{text}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="spec-panel spec-a-code">
        <PanelHead title="sesion.ts" meta="TypeScript · 6 líneas" />
        <div className="spec-mono-block" tabIndex={0} role="region" aria-label="Código TypeScript">
          <span className="spec-line">
            <span style={s('keyword')}>type</span> <span style={s('type')}>Estado</span> ={' '}
            <span style={s('string')}>'trabajando'</span> | <span style={s('string')}>'error'</span>;
          </span>
          <span className="spec-line" style={s('comment')}>// reintenta antes de marcar error</span>
          <span className="spec-line">
            <span style={s('keyword')}>export async function</span> <span style={s('function')}>abrir</span>(id:{' '}
            <span style={s('type')}>string</span>): <span style={s('type')}>Promise</span>&lt;
            <span style={s('type')}>Estado</span>&gt; {'{'}
          </span>
          <span className="spec-line">
            {'  '}
            <span style={s('keyword')}>const</span> intentos = <span style={s('number')}>3</span>;
          </span>
          <span className="spec-line">
            {'  '}
            <span style={s('keyword')}>return</span> <span style={s('function')}>reintentar</span>(id, intentos);
          </span>
          <span className="spec-line">{'}'}</span>
        </div>
      </div>
    </div>
  );
}

export function ColorSpecimen() {
  const [theme, setTheme] = useState<Theme>('light');
  const v = (light: string, dark: string) => (theme === 'light' ? light : dark);

  return (
    <div className="spec spec-root" data-theme={theme}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <section className="spec-section" aria-labelledby="spec-c-lienzo">
        <h2 className="spec-h" id="spec-c-lienzo">Lienzo</h2>
        <p className="spec-lede">Ejemplo con datos sintéticos.</p>
        <Scene />
      </section>

      <section className="spec-section" aria-labelledby="spec-c-ansi">
        <h2 className="spec-h" id="spec-c-ansi">Los 16 ANSI</h2>
        <p className="spec-lede">Normal para texto sobre well y surface; bright para rellenos, puntos y cursor.</p>
        <div className="spec-mono-block spec-term spec-ansi" tabIndex={0} role="region" aria-label="Tabla de los 16 ANSI">
          <table>
            <thead>
              <tr>
                {['#', 'nombre', 'token', 'valor', 'texto', ''].map((h, i) => (
                  <th key={i} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ANSI.map((c, i) => (
                <tr key={c.name}>
                  <AnsiCells index={i} name={c.name} val={v(c.light, c.dark)} />
                </tr>
              ))}
            </tbody>
            <tbody className="spec-ansi-bright">
              {ANSI.map((c, i) => (
                <tr key={c.name}>
                  <AnsiCells index={i + 8} name={`bright-${c.name}`} val={v(c.bLight, c.bDark)} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-neutros">
        <h2 className="spec-h" id="spec-c-neutros">Neutros</h2>
        <p className="spec-lede">Papel y grafito, H 90 casi sin croma.</p>
        <div className="spec-ramp" tabIndex={0} role="region" aria-label="Rampa de neutros">
          {NEUTRALS.map(([name, light, dark]) => (
            <div key={name} className="spec-ramp-step">
              <div className="spec-ramp-cell" style={{ background: `var(--ph-${name})` }} />
              <div className="spec-ramp-label">{name}</div>
              <div className="spec-ramp-label spec-ramp-value">{v(light, dark)}</div>
            </div>
          ))}
        </div>
        <p className="spec-lede">Los nombres omiten el prefijo --ph-.</p>
      </section>

      <section className="spec-section" aria-labelledby="spec-c-roles">
        <h2 className="spec-h" id="spec-c-roles">Roles</h2>
        <p className="spec-lede">Alias sobre neutros y ANSI; iguales en ambos temas.</p>
        <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Tabla de roles">
          <table className="spec-roles-table">
            <thead>
              <tr>
                <th scope="col">Rol</th>
                <th scope="col">Origen</th>
                <th scope="col">Muestra</th>
              </tr>
            </thead>
            <tbody>
              {ROLES.map(([role, origin, kind]) => (
                <tr key={role}>
                  <td>--ph-{role}</td>
                  <td>--ph-{origin}</td>
                  <td>
                    {kind === 'text' ? (
                      <span style={{ color: `var(--ph-${role})` }}>Aa</span>
                    ) : (
                      <span
                        className={kind === 'ring' ? 'spec-chip spec-chip-ring' : 'spec-chip'}
                        style={kind === 'fill' ? { background: `var(--ph-${role})` } : undefined}
                        aria-hidden="true"
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function AnsiCells({ index, name, val }: { index: number; name: string; val: string }) {
  return (
    <>
      <td className="spec-ansi-idx">{index}</td>
      <td>{name}</td>
      <td>--ph-ansi-{name}</td>
      <td>{value(val)}</td>
      <td style={a(name)}>phantom $</td>
      <td>
        <span className="spec-ansi-fill" style={{ background: `var(--ph-ansi-${name})` }} aria-hidden="true" />
      </td>
    </>
  );
}

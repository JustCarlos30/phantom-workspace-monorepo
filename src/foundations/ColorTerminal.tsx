import type { ReactNode } from 'react';
import { Surface } from '../components/Surface/Surface';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { ANSI, ROLES } from './ColorSistema';
import './specimen.css';
import './color-extra.specimen.css';

const value = (v: string) => (v.startsWith('=') ? v : `oklch(${v})`);
const tag = (theme: string) => (theme === 'light' ? 'claro' : 'oscuro');
const s = (role: string) => ({ color: `var(--ph-syntax-${role})` });

/** Color ANSI para un tramo de salida de terminal. */
export const ansi = (name: string) => ({ color: `var(--ph-ansi-${name})` });

/* [signo, línea antes, línea después, texto] */
export const DIFF: [' ' | '+' | '-', number | null, number | null, string][] = [
  [' ', 12, 12, ':root,'],
  [' ', 13, 13, '[data-theme="light"] {'],
  ['-', 14, null, '  --ph-ink: oklch(0.22 0.02 275);'],
  ['-', 15, null, '  --ph-focus: oklch(0.52 0.22 264);'],
  ['+', null, 14, '  --ph-ink: oklch(0.18 0.004 90);'],
  ['+', null, 15, '  --ph-focus: var(--ph-tint);'],
  [' ', 16, 16, '}'],
];

/** Línea de prompt: ruta en cian, rama en magenta y, si se pide, el cursor. */
export function Prompt({ cmd, cursor }: { cmd?: string; cursor?: boolean }) {
  return (
    <span className="cx-line">
      <span style={ansi('cyan')}>~/proyectos/phantom-workspace</span> <span style={ansi('magenta')}>(main)</span> ${' '}
      {cmd}
      {cursor && <span className="cx-cursor" aria-hidden="true" />}
    </span>
  );
}

/** Las líneas del diff de ejemplo: números, signo en la versión texto y fondo en la versión suave. */
export function DiffLines({ label = 'Diff de tokens.css' }: { label?: string }) {
  return (
    <div className="cx-diff" tabIndex={0} role="region" aria-label={label}>
      {DIFF.map(([sign, from, to, text], i) => (
        <span key={i} className="cx-diff-row" data-sign={sign}>
          <span className="cx-ln">{from ?? ''}</span>
          <span className="cx-ln">{to ?? ''}</span>
          <span className="cx-diff-sign">{sign}</span>
          <span>{text}</span>
        </span>
      ))}
    </div>
  );
}

function AnsiCells({ index, name, val }: { index: number; name: string; val: string }) {
  return (
    <>
      <td className="cx-ansi-idx">{index}</td>
      <td style={ansi(name)}>{name}</td>
      <td>{value(val)}</td>
      <td>
        <span className="cx-ansi-fill" style={{ background: `var(--ph-ansi-${name})` }} aria-hidden="true" />
      </td>
    </>
  );
}

const SYNTAX: [string, string, string][] = [
  ['keyword', 'ansi-magenta', 'sys-purple-text'],
  ['string', 'ansi-green', 'sys-green-text'],
  ['number', 'ansi-yellow', 'sys-yellow-text'],
  ['function', 'ansi-blue', 'sys-blue-text'],
  ['type', 'ansi-cyan', 'sys-cyan-text'],
  ['comment', 'ink-3', 'neutro'],
];

const DIFF_MAP: [string, string][] = [
  ['diff-add', 'sys-green-text'],
  ['diff-add-bg', 'sys-green-soft'],
  ['diff-del', 'sys-red-text'],
  ['diff-del-bg', 'sys-red-soft'],
];

function Code() {
  return (
    <Surface radius="group" inset="group">
      <Surface.Header title="sesion.ts" meta="TypeScript" />
      <Surface plane="well" radius="control" inset="group">
        <pre className="cx-term" tabIndex={0} role="region" aria-label="Código TypeScript">
          <span className="cx-line">
            <span style={s('keyword')}>type</span> <span style={s('type')}>Estado</span> ={' '}
            <span style={s('string')}>'trabajando'</span> | <span style={s('string')}>'error'</span>;
          </span>
          <span className="cx-line" style={s('comment')}>// reintenta antes de marcar error</span>
          <span className="cx-line">
            <span style={s('keyword')}>export function</span> <span style={s('function')}>abrir</span>(id: <span style={s('type')}>string</span>) {'{'}
          </span>
          <span className="cx-line">
            {'  '}<span style={s('keyword')}>const</span> intentos = <span style={s('number')}>3</span>;
          </span>
          <span className="cx-line">
            {'  '}<span style={s('keyword')}>return</span> <span style={s('function')}>reintentar</span>(id, intentos);
          </span>
          <span className="cx-line">{'}'}</span>
        </pre>
      </Surface>
    </Surface>
  );
}

function DiffBlock() {
  return (
    <Surface radius="group" inset="group">
      <Surface.Header title="Diff" meta="tokens.css +2 −2" />
      <Surface plane="well" radius="control" inset="group">
        <DiffLines />
      </Surface>
    </Surface>
  );
}

function MapTable({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="cx-map">
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} style={i === 0 && !c.endsWith('-bg') ? { color: `var(--ph-${c})` } : undefined}>
                  {i === 0 ? (
                    <span className="cx-map-role">
                      --ph-{c}
                      {c.endsWith('-bg') && <span className="cx-sample" style={{ background: `var(--ph-${c})` }} aria-hidden="true" />}
                    </span>
                  ) : c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ColorTerminal() {
  return (
    <div className="spec spec-root">
      <Section id="spec-t-ansi" title="Los 16 ANSI" lede="Normal = sys-*-text para texto sobre well y surface; bright = sys-* vivo. Magenta sale de purple. Cada nombre va escrito en su propio color.">
        <ThemePair>
          {(t) => (
            <Surface plane="well" radius="group" inset="group">
              <div className="cx-ansi" tabIndex={0} role="region" aria-label={`Tabla de los 16 ANSI, tema ${tag(t)}`}>
                <table>
                  <thead>
                    <tr>
                      {['#', '--ph-ansi-…', 'valor', 'relleno'].map((h, i) => (
                        <th key={h} scope="col" className={i === 0 ? 'cx-ansi-idx' : undefined}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ANSI.map((c, i) => (
                      <tr key={c.name}>
                        <AnsiCells index={i} name={c.name} val={t === 'light' ? c.light : c.dark} />
                      </tr>
                    ))}
                  </tbody>
                  <tbody className="cx-ansi-bright">
                    {ANSI.map((c, i) => (
                      <tr key={c.name}>
                        <AnsiCells index={i + 8} name={`bright-${c.name}`} val={t === 'light' ? c.bLight : c.bDark} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          )}
        </ThemePair>
      </Section>

      <Section id="spec-t-sintaxis" title="Sintaxis" lede="Cada rol de sintaxis es un ANSI normal, y por tanto un color de sistema en su versión texto.">
        <ThemePair>
          <div className="cx-stack cx-stack-group">
            <Code />
            <MapTable label="Mapeo de sintaxis" head={['Rol', 'ANSI', 'Sistema']} rows={SYNTAX.map(([r, an, sys]) => [`syntax-${r}`, an, sys])} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-t-diff" title="Diff" lede="Signo y texto en la versión texto; el fondo de la línea en la versión suave.">
        <ThemePair>
          <div className="cx-stack cx-stack-group">
            <DiffBlock />
            <MapTable label="Mapeo de diff" head={['Rol', 'Sistema']} rows={DIFF_MAP} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-t-roles" title="Roles" lede="Alias sobre neutros y colores de sistema; el mismo nombre en ambos temas.">
        <ThemePair>
          {(t) => (
            <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label={`Tabla de roles, tema ${tag(t)}`}>
              <table className="cx-map">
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
                      <td>{origin}</td>
                      <td>
                        {kind === 'text' ? (
                          <span style={{ color: `var(--ph-${role})` }}>Aa</span>
                        ) : (
                          <span
                            className={kind === 'ring' ? 'cx-sample cx-sample-ring' : 'cx-sample'}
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
          )}
        </ThemePair>
      </Section>
    </div>
  );
}

/* Bloque de terminal pequeño para los casos de Uso. */
function Mini({ children }: { children: ReactNode }) {
  return (
    <Surface className="cx-fill" plane="well" radius="control" inset="group">
      <pre className="cx-term">{children}</pre>
    </Surface>
  );
}

export function TerminalUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Mini>
              <span className="cx-line"><span style={ansi('red')}>FAIL</span> vidrio › respaldo opaco</span>
            </Mini>
          ),
          texto: 'Salida de herramientas con ANSI normal: legible sobre terminal-bg.',
        },
        {
          ejemplo: <Mini><Prompt cursor /></Mini>,
          texto: 'El cursor en sys-green vivo: es lo único que debe saltar a la vista.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Mini>
              {/* Color fuera del sistema, a propósito: es el caso que se desaconseja. */}
              <span className="cx-line" style={{ color: 'oklch(0.7 0.25 330)' }}>const intentos = 3;</span>
            </Mini>
          ),
          texto: 'Colores de sintaxis propios fuera de los ocho tonos: el tema de terminal es el sistema.',
        },
        {
          ejemplo: (
            <Mini>
              <span className="cx-line" style={{ background: 'var(--ph-sys-green)', color: 'var(--ph-on-sys)' }}>+ --ph-focus: var(--ph-tint);</span>
            </Mini>
          ),
          texto: 'Línea de diff con fondo vivo: el fondo va en -soft y el signo en -text.',
        },
      ]}
    />
  );
}

export function TerminalTokens() {
  return (
    <TablaTokens
      label="Tokens de terminal"
      filas={[
        ['terminal-bg', '= well', '= well', 'Fondo de terminal y bloques de código.'],
        ['terminal-ink', '= ink', '= ink', 'Texto por defecto de la terminal.'],
        ['cursor', '= sys-green', '= sys-green', 'Cursor de la terminal.'],
        ['ansi-<color>', '= sys-<tono>-text', '= sys-<tono>-text', 'ANSI normal 1–6.'],
        ['ansi-bright-<color>', '= sys-<tono>', '= sys-<tono>', 'ANSI bright 9–14.'],
        ['ansi-black · ansi-white', '= ink · ink-3', '= fill · ink-2', 'Extremos neutros de la paleta.'],
        ['syntax-<rol>', '= ansi-<color>', '= ansi-<color>', 'Resaltado de código.'],
        ['diff-add · diff-del', '= sys-green-text · sys-red-text', 'igual', 'Signo y texto del diff.'],
        ['diff-add-bg · diff-del-bg', '= sys-green-soft · sys-red-soft', 'igual', 'Fondo de línea del diff.'],
      ]}
    />
  );
}

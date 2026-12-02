import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { ANSI, ROLES } from './ColorSistema';
import { DIFF, PanelHead, Prompt } from './ColorSpecimen';
import './specimen.css';

const value = (v: string) => (v.startsWith('=') ? v : `oklch(${v})`);
const tag = (theme: string) => (theme === 'light' ? 'claro' : 'oscuro');
const s = (role: string) => ({ color: `var(--ph-syntax-${role})` });

function AnsiCells({ index, name, val }: { index: number; name: string; val: string }) {
  return (
    <>
      <td className="spec-ansi-idx">{index}</td>
      <td>{name}</td>
      <td>--ph-ansi-{name}</td>
      <td>{value(val)}</td>
      <td style={{ color: `var(--ph-ansi-${name})` }}>phantom $</td>
      <td>
        <span className="spec-ansi-fill" style={{ background: `var(--ph-ansi-${name})` }} aria-hidden="true" />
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
    <div className="spec-panel">
      <PanelHead title="sesion.ts" meta="TypeScript" />
      <div className="spec-mono-block spec-term" tabIndex={0} role="region" aria-label="Código TypeScript">
        <span className="spec-line">
          <span style={s('keyword')}>type</span> <span style={s('type')}>Estado</span> ={' '}
          <span style={s('string')}>'trabajando'</span> | <span style={s('string')}>'error'</span>;
        </span>
        <span className="spec-line" style={s('comment')}>// reintenta antes de marcar error</span>
        <span className="spec-line">
          <span style={s('keyword')}>export function</span> <span style={s('function')}>abrir</span>(id: <span style={s('type')}>string</span>) {'{'}
        </span>
        <span className="spec-line">
          {'  '}<span style={s('keyword')}>const</span> intentos = <span style={s('number')}>3</span>;
        </span>
        <span className="spec-line">
          {'  '}<span style={s('keyword')}>return</span> <span style={s('function')}>reintentar</span>(id, intentos);
        </span>
        <span className="spec-line">{'}'}</span>
      </div>
    </div>
  );
}

function DiffBlock() {
  return (
    <div className="spec-panel">
      <PanelHead title="Diff" meta="tokens.css +2 −2" />
      <div className="spec-mono-block" style={{ padding: '8px 0' }} tabIndex={0} role="region" aria-label="Diff de tokens.css">
        {DIFF.map(([sign, from, to, text], i) => (
          <span
            key={i}
            className="spec-diff-row"
            style={{ background: sign === '+' ? 'var(--ph-diff-add-bg)' : sign === '-' ? 'var(--ph-diff-del-bg)' : undefined }}
          >
            <span className="spec-ln">{from ?? ''}</span>
            <span className="spec-ln">{to ?? ''}</span>
            <span style={{ color: sign === '+' ? 'var(--ph-diff-add)' : sign === '-' ? 'var(--ph-diff-del)' : undefined }}>{sign}</span>
            <span>{text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function MapTable({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="spec-map">
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} style={i === 0 ? { color: `var(--ph-${c})` } : undefined}>--ph-{c}</td>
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
      <Section id="spec-t-ansi" title="Los 16 ANSI" lede="Normal = sys-*-text para texto sobre well y surface; bright = sys-* vivo. Magenta sale de purple.">
        <ThemePair>
          {(t) => (
            <div className="spec-mono-block spec-term spec-ansi" tabIndex={0} role="region" aria-label={`Tabla de los 16 ANSI, tema ${tag(t)}`}>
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
                      <AnsiCells index={i} name={c.name} val={t === 'light' ? c.light : c.dark} />
                    </tr>
                  ))}
                </tbody>
                <tbody className="spec-ansi-bright">
                  {ANSI.map((c, i) => (
                    <tr key={c.name}>
                      <AnsiCells index={i + 8} name={`bright-${c.name}`} val={t === 'light' ? c.bLight : c.bDark} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ThemePair>
      </Section>

      <Section id="spec-t-sintaxis" title="Sintaxis" lede="Cada rol de sintaxis es un ANSI normal, y por tanto un color de sistema en su versión texto.">
        <ThemePair>
          <div className="spec-stack">
            <Code />
            <MapTable label="Mapeo de sintaxis" head={['Rol', 'ANSI', 'Sistema']} rows={SYNTAX.map(([r, an, sys]) => [`syntax-${r}`, an, sys])} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-t-diff" title="Diff" lede="Signo y texto en la versión texto; el fondo de la línea en la versión suave.">
        <ThemePair>
          <div className="spec-stack">
            <DiffBlock />
            <MapTable label="Mapeo de diff" head={['Rol', 'Sistema']} rows={DIFF_MAP} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-t-roles" title="Roles" lede="Alias sobre neutros y colores de sistema; el mismo nombre en ambos temas.">
        <ThemePair>
          {(t) => (
            <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label={`Tabla de roles, tema ${tag(t)}`}>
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
          )}
        </ThemePair>
      </Section>
    </div>
  );
}

const term = { flex: '1 1 220px', borderRadius: 4 };

export function TerminalUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="spec-mono-block spec-term" style={term}>
              <span className="spec-line"><span style={{ color: 'var(--ph-ansi-red)' }}>FAIL</span> vidrio › respaldo opaco</span>
            </div>
          ),
          texto: 'Salida de herramientas con ANSI normal: legible sobre terminal-bg.',
        },
        {
          ejemplo: (
            <div className="spec-mono-block spec-term" style={term}>
              <Prompt cursor />
            </div>
          ),
          texto: 'El cursor en sys-green vivo: es lo único que debe saltar a la vista.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="spec-mono-block spec-term" style={term}>
              <span className="spec-line" style={{ color: 'oklch(0.7 0.25 330)' }}>const intentos = 3;</span>
            </div>
          ),
          texto: 'Colores de sintaxis propios fuera de los ocho tonos: el tema de terminal es el sistema.',
        },
        {
          ejemplo: (
            <div className="spec-mono-block spec-term" style={term}>
              <span className="spec-line" style={{ background: 'var(--ph-sys-green)', color: 'var(--ph-on-sys)' }}>+ --ph-focus: var(--ph-tint);</span>
            </div>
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

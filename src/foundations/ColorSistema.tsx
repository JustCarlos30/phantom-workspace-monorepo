import { Section, Swatch, ThemePair, TokenName } from './ColorKit';
import { AMBIENT_OPTIONS } from './ColorSpecimen';
import './specimen.css';

/* [token, nombre, vivo claro, vivo oscuro, texto claro, texto oscuro, uso] */
const SYSTEM: [string, string, string, string, string, string, string][] = [
  ['red', 'Rojo', '.66 .22 25', '.70 .21 25', '.50 .17 25', '.80 .14 25', 'Error, peligro, botón destructivo y líneas borradas.'],
  ['orange', 'Naranja', '.75 .18 55', '.79 .17 55', '.52 .15 55', '.80 .14 55', 'Ambiente de proyecto y objetos del lienzo.'],
  ['yellow', 'Amarillo', '.86 .18 95', '.90 .17 95', '.52 .11 95', '.88 .14 95', 'Aviso, necesita atención y números.'],
  ['green', 'Verde', '.72 .20 150', '.76 .20 150', '.50 .15 150', '.80 .14 150', 'Trabajando, éxito, cursor, líneas añadidas y cadenas.'],
  ['cyan', 'Cian', '.74 .14 215', '.78 .13 215', '.50 .10 215', '.80 .12 215', 'Tipos y ruta en el prompt.'],
  ['blue', 'Azul', '.66 .19 255', '.70 .18 255', '.50 .17 255', '.80 .12 255', 'Ambiente por defecto: enlace, foco, selección e información.'],
  ['purple', 'Morado', '.66 .22 305', '.70 .21 305', '.50 .17 305', '.80 .14 305', 'Palabras clave y rama en el prompt (ANSI magenta).'],
  ['pink', 'Rosa', '.66 .22 5', '.70 .21 5', '.50 .17 5', '.80 .14 5', 'Ambiente de proyecto y objetos del lienzo.'],
];

const ANSI = [
  { name: 'black', light: '= ink', dark: '= fill', bLight: '= ink-3', bDark: '= ink-3' },
  { name: 'red', light: '= sys-red-text', dark: '= sys-red-text', bLight: '= sys-red', bDark: '= sys-red' },
  { name: 'green', light: '= sys-green-text', dark: '= sys-green-text', bLight: '= sys-green', bDark: '= sys-green' },
  { name: 'yellow', light: '= sys-yellow-text', dark: '= sys-yellow-text', bLight: '= sys-yellow', bDark: '= sys-yellow' },
  { name: 'blue', light: '= sys-blue-text', dark: '= sys-blue-text', bLight: '= sys-blue', bDark: '= sys-blue' },
  { name: 'magenta', light: '= sys-purple-text', dark: '= sys-purple-text', bLight: '= sys-purple', bDark: '= sys-purple' },
  { name: 'cyan', light: '= sys-cyan-text', dark: '= sys-cyan-text', bLight: '= sys-cyan', bDark: '= sys-cyan' },
  { name: 'white', light: '= ink-3', dark: '= ink-2', bLight: '= ink-disabled', bDark: '= ink' },
];

type Sample = 'fill' | 'text' | 'ring';
const ROLES: [string, string, Sample][] = [
  ['action', 'ink', 'fill'],
  ['ambient', 'sys-blue (data-ambient)', 'fill'],
  ['tint', 'sys-blue-text (data-ambient)', 'fill'],
  ['tint-soft', 'sys-blue-soft (data-ambient)', 'fill'],
  ['on-tint', 'surface / canvas', 'fill'],
  ['on-sys', '.14 .004 265', 'fill'],
  ['focus', 'tint', 'ring'],
  ['selection', 'tint-soft', 'fill'],
  ['link', 'tint', 'text'],
  ['cursor', 'sys-green', 'fill'],
  ['bg-elevated', '1 0 / .23 .006', 'fill'],
  ['bg-scrim', 'ink 32% / negro 56%', 'fill'],
  ['glass-bg', 'blanco 62% / .24 .006 al 52%', 'fill'],
  ['glass-tinted-bg', 'ambient 22% + glass-bg', 'fill'],
  ['working', 'sys-green', 'fill'],
  ['attention', 'sys-yellow', 'fill'],
  ['danger', 'sys-red-text', 'text'],
  ['success', 'sys-green-text', 'text'],
  ['alert-info-bg', 'bg-elevated', 'fill'],
  ['alert-info-border', 'border', 'fill'],
  ['alert-info-ink', 'sys-blue-text', 'text'],
  ['alert-info-solid', 'sys-blue', 'fill'],
  ['alert-success-bg', 'bg-elevated', 'fill'],
  ['alert-success-border', 'border', 'fill'],
  ['alert-success-ink', 'sys-green-text', 'text'],
  ['alert-success-solid', 'sys-green', 'fill'],
  ['alert-warning-bg', 'bg-elevated', 'fill'],
  ['alert-warning-border', 'border', 'fill'],
  ['alert-warning-ink', 'sys-yellow-text', 'text'],
  ['alert-warning-solid', 'sys-yellow', 'fill'],
  ['alert-danger-bg', 'bg-elevated', 'fill'],
  ['alert-danger-border', 'border', 'fill'],
  ['alert-danger-ink', 'sys-red-text', 'text'],
  ['alert-danger-solid', 'sys-red', 'fill'],
  ['diff-add', 'sys-green-text', 'text'],
  ['diff-add-bg', 'sys-green-soft', 'fill'],
  ['diff-del', 'sys-red-text', 'text'],
  ['diff-del-bg', 'sys-red-soft', 'fill'],
  ['syntax-keyword', 'ansi-magenta', 'text'],
  ['syntax-string', 'ansi-green', 'text'],
  ['syntax-number', 'ansi-yellow', 'text'],
  ['syntax-function', 'ansi-blue', 'text'],
  ['syntax-type', 'ansi-cyan', 'text'],
  ['syntax-comment', 'ink-3', 'text'],
  ['terminal-bg', 'well', 'fill'],
];

const value = (v: string) => (v.startsWith('=') ? v : `oklch(${v})`);
const tag = (theme: string) => (theme === 'light' ? 'claro' : 'oscuro');

function SystemTable() {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Colores de sistema">
      <table className="spec-sys-table">
        <thead>
          <tr>
            <th scope="col">Nombre</th>
            <th scope="col">Oscuro · vivo / texto</th>
            <th scope="col">Claro · vivo / texto</th>
            <th scope="col">Tokens</th>
            <th scope="col">oklch oscuro · claro</th>
            <th scope="col">Uso en Phantom</th>
          </tr>
        </thead>
        <tbody>
          {SYSTEM.map(([name, label, vL, vD, tL, tD, use]) => (
            <tr key={name}>
              <th scope="row">{label}</th>
              {(['dark', 'light'] as const).map((t) => (
                <td key={t}>
                  <span className="spec-sys-swatches" data-theme={t}>
                    <Swatch color={`var(--ph-sys-${name})`} />
                    <span className="spec-sys-sample" style={{ color: `var(--ph-sys-${name}-text)` }}>Aa</span>
                  </span>
                </td>
              ))}
              <td className="spec-sys-tokens">
                <TokenName name={`sys-${name}`} />
                <TokenName name={`sys-${name}-text`} />
              </td>
              <td className="spec-sys-tokens spec-mono">
                <span>{vD} · {vL}</span>
                <span>{tD} · {tL}</span>
              </td>
              <td className="spec-sys-use">{use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TintBlock() {
  return (
    <div className="spec-tints">
      {AMBIENT_OPTIONS.filter((o) => o.value !== 'none').map((o) => (
        <div key={o.value} className="spec-tint-card" data-ambient={o.value}>
          <span className="spec-pair-label">{o.label}</span>
          <a href="#spec-s-tinte" className="spec-link">Abrir rama main</a>
          <ul className="spec-tint-list" aria-label={`Sesiones, ambiente ${o.label}`}>
            <li aria-current="true">Rediseño del color</li>
            <li>Radar Git</li>
          </ul>
          <div className="spec-row">
            <span className="spec-switch is-on" role="switch" aria-checked="true" aria-label="Interruptor encendido">
              <span />
            </span>
            <button type="button" className="spec-btn spec-btn-secondary is-focus">Foco</button>
          </div>
        </div>
      ))}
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
      <td style={{ color: `var(--ph-ansi-${name})` }}>phantom $</td>
      <td>
        <span className="spec-ansi-fill" style={{ background: `var(--ph-ansi-${name})` }} aria-hidden="true" />
      </td>
    </>
  );
}

export function ColorSistema() {
  return (
    <div className="spec spec-root">
      <Section id="spec-s-sistema" title="Colores de sistema" lede="Ocho tonos fuertes, sin pasteles. Cada uno tiene un vivo para rellenos, puntos, iconos y cursor, y un texto accesible.">
        <p className="spec-lede">
          Regla de extensión: un tono es solo un ángulo H. El vivo va a L .66 con el croma máximo en sRGB y sube .04 en oscuro; el texto va a L .50 en claro y .80 en oscuro con C ≈ .17 / .14, y se ajusta lo justo para dar 4,5:1 sobre surface y well. Añadir un tono es elegir su H y aplicar la regla.
        </p>
        <SystemTable />
      </Section>

      <Section id="spec-s-tinte" title="Ambiente de proyecto" lede="El ambiente del proyecto da el tinte: enlace, fila seleccionada, interruptor encendido y aro de foco. La acción sigue en tinta.">
        <ThemePair>
          <TintBlock />
        </ThemePair>
      </Section>

      <Section id="spec-s-ansi" title="Los 16 ANSI" lede="Prueba de color de terminal. Normal = sys-*-text para texto sobre well y surface; bright = sys-* vivo. Magenta sale de purple.">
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

      <Section id="spec-s-roles" title="Roles" lede="Alias sobre neutros y colores de sistema; el mismo nombre en ambos temas.">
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

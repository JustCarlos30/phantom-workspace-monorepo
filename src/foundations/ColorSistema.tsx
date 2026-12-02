import { Section, Swatch, ThemePair, TokenName } from './ColorKit';
import { TINT_OPTIONS } from './ColorSpecimen';
import './specimen.css';

const SYSTEM: [string, string, string][] = [
  ['red', 'Rojo', 'Error, peligro y líneas borradas del diff.'],
  ['green', 'Verde', 'Éxito, líneas añadidas, cadenas y sesión trabajando.'],
  ['yellow', 'Amarillo', 'Aviso, necesita atención y números.'],
  ['blue', 'Azul', 'Tinte por defecto: enlace, foco, selección e información.'],
  ['magenta', 'Magenta', 'Palabras clave y rama en el prompt.'],
  ['cyan', 'Cian', 'Tipos y ruta en el prompt.'],
];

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

type Sample = 'fill' | 'text' | 'ring';
const ROLES: [string, string, Sample][] = [
  ['action', 'ink', 'fill'],
  ['tint', 'ansi-blue (data-tint)', 'fill'],
  ['tint-soft', 'ansi-blue-soft (data-tint)', 'fill'],
  ['on-tint', 'surface / canvas', 'fill'],
  ['focus', 'tint', 'ring'],
  ['selection', 'tint-soft', 'fill'],
  ['link', 'tint', 'text'],
  ['cursor', 'ansi-bright-green', 'fill'],
  ['bg-elevated', 'surface / .235 .003', 'fill'],
  ['bg-scrim', 'ink 32% / negro 56%', 'fill'],
  ['working', 'ansi-bright-green', 'fill'],
  ['attention', 'ansi-bright-yellow', 'fill'],
  ['danger', 'ansi-red', 'text'],
  ['success', 'ansi-green', 'text'],
  ['alert-info-bg', 'ansi-blue-soft', 'fill'],
  ['alert-info-border', 'ansi-blue 35% + surface', 'fill'],
  ['alert-info-ink', 'ansi-blue', 'text'],
  ['alert-info-solid', 'ansi-bright-blue', 'fill'],
  ['alert-success-bg', 'ansi-green-soft', 'fill'],
  ['alert-success-border', 'ansi-green 35% + surface', 'fill'],
  ['alert-success-ink', 'ansi-green', 'text'],
  ['alert-success-solid', 'ansi-bright-green', 'fill'],
  ['alert-warning-bg', 'ansi-yellow-soft', 'fill'],
  ['alert-warning-border', 'ansi-yellow 35% + surface', 'fill'],
  ['alert-warning-ink', 'ansi-yellow', 'text'],
  ['alert-warning-solid', 'ansi-bright-yellow', 'fill'],
  ['alert-danger-bg', 'ansi-red-soft', 'fill'],
  ['alert-danger-border', 'ansi-red 35% + surface', 'fill'],
  ['alert-danger-ink', 'ansi-red', 'text'],
  ['alert-danger-solid', 'ansi-bright-red', 'fill'],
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

const value = (v: string) => (v.startsWith('=') ? v : `oklch(${v})`);
const tag = (theme: string) => (theme === 'light' ? 'claro' : 'oscuro');

function SystemTable() {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Colores de sistema">
      <table className="spec-sys-table">
        <thead>
          <tr>
            <th scope="col">Nombre</th>
            <th scope="col">Claro · normal / bright</th>
            <th scope="col">Oscuro · normal / bright</th>
            <th scope="col">Tokens</th>
            <th scope="col">Uso en Phantom</th>
          </tr>
        </thead>
        <tbody>
          {SYSTEM.map(([name, label, use]) => (
            <tr key={name}>
              <th scope="row">{label}</th>
              {(['light', 'dark'] as const).map((t) => (
                <td key={t}>
                  <span className="spec-sys-swatches" data-theme={t}>
                    <Swatch color={`var(--ph-ansi-${name})`} />
                    <Swatch color={`var(--ph-ansi-bright-${name})`} />
                  </span>
                </td>
              ))}
              <td className="spec-sys-tokens">
                <TokenName name={`ansi-${name}`} />
                <TokenName name={`ansi-bright-${name}`} />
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
      {TINT_OPTIONS.map((o) => (
        <div key={o.value} className="spec-tint-card" data-tint={o.value}>
          <span className="spec-pair-label">{o.label}</span>
          <a href="#spec-s-tinte" className="spec-link">Abrir rama main</a>
          <ul className="spec-tint-list" aria-label={`Sesiones, tinte ${o.label}`}>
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
      <Section id="spec-s-sistema" title="Colores de sistema" lede="Seis colores con nombre; cada uno tiene una versión normal para texto y una bright para rellenos.">
        <SystemTable />
      </Section>

      <Section id="spec-s-tinte" title="Tinte de proyecto" lede="Un solo color de acento por proyecto: enlace, fila seleccionada, interruptor encendido y aro de foco.">
        <ThemePair>
          <TintBlock />
        </ThemePair>
      </Section>

      <Section id="spec-s-ansi" title="Los 16 ANSI" lede="Prueba de color de terminal. Normal para texto sobre well y surface; bright para rellenos, puntos y cursor.">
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

      <Section id="spec-s-roles" title="Roles" lede="Alias sobre neutros y ANSI; el mismo nombre en ambos temas.">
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

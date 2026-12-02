import { Button } from '../components/Button/Button';
import { RowItem, RowList } from '../components/Row/Row';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { Section, Swatch, TablaTokens, TokenName, Uso } from './ColorKit';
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

export const ANSI = [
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
export const ROLES: [string, string, Sample][] = [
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
  ['glass-bg', 'blanco 46% / .24 .006 al 34%', 'fill'],
  ['glass-tinted-bg', 'ambient 15% + glass-bg', 'fill'],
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


function SystemTable() {
  return (
    <Surface inset="none" className="spec-table-wrap" tabIndex={0} role="region" aria-label="Colores de sistema">
      <table className="spec-table spec-sys-table">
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
              <td>
                <span className="spec-sys-tokens">
                  <TokenName name={`sys-${name}`} />
                  <TokenName name={`sys-${name}-text`} />
                </span>
              </td>
              <td>
                <span className="spec-sys-tokens spec-mono">
                  <span>{vD} · {vL}</span>
                  <span>{tD} · {tL}</span>
                </span>
              </td>
              <td className="spec-sys-use">{use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Surface>
  );
}

/** Una tarjeta por ambiente: enlace, selección, interruptor y foco siguen al color del proyecto. */
export function TintBlock() {
  return (
    <div className="spec-tints">
      {AMBIENT_OPTIONS.filter((o) => o.value !== 'none').map((o) => (
        <Surface key={o.value} radius="group" inset="group" data-ambient={o.value}>
          <span className="spec-tint-name">{o.label}</span>
          <a href="#spec-am-sigue" className="spec-link">Abrir rama main</a>
          <RowList aria-label={`Sesiones, ambiente ${o.label}`} defaultSelectedKeys={['color']} disallowEmptySelection>
            <RowItem id="color">Rediseño del color</RowItem>
            <RowItem id="git">Radar Git</RowItem>
          </RowList>
          <div className="spec-row">
            <Switch defaultSelected aria-label={`Interruptor, ambiente ${o.label}`} />
            <Button size="sm">Foco</Button>
          </div>
        </Surface>
      ))}
    </div>
  );
}

export function ColorSistema() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-s-sistema" title="Ocho tonos" lede="Cada tono tiene un vivo para rellenos, puntos, iconos y cursor, y un texto accesible.">
        <SystemTable />
      </Section>

      <Section id="spec-s-extension" title="Regla de extensión" lede="Un tono es solo un ángulo H; L y C salen de la regla.">
        <Surface>
          <div className="spec-rules">
          <p><strong>Vivo</strong> (sys-&lt;tono&gt;): claro L .66 con el croma máximo en sRGB; oscuro L +.04.</p>
          <p><strong>Texto</strong> (sys-&lt;tono&gt;-text): claro L .50 y C ≈ .17; oscuro L .80 y C ≈ .14. Se ajusta lo justo para dar 4,5:1 sobre surface y well.</p>
          <p><strong>Suave</strong> (sys-&lt;tono&gt;-soft): el vivo mezclado con surface, 16% en claro y 24% en oscuro. Solo selección y diff.</p>
          <p>Los tonos claros por naturaleza suben L: amarillo vivo .86, naranja .75, cian .74, verde .72. Añadir un tono es elegir su H y aplicar la regla.</p>
          </div>
        </Surface>
      </Section>
    </div>
  );
}

export function SistemaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Status status="working" live>Tests de tokens</Status>,
          texto: 'El vivo en lo pequeño: punto, icono, cursor o relleno de una pieza pequeña.',
        },
        {
          ejemplo: <span className="spec-mono spec-ink-danger">FAIL especimen › 360 px</span>,
          texto: 'Texto de color siempre con la variante -text, que cumple 4,5:1.',
        },
      ]}
      no={[
        {
          ejemplo: <span className="spec-mono" style={{ color: 'var(--ph-on-sys)', background: 'var(--ph-sys-yellow)', padding: '0 var(--ph-space-4)' }}>aviso: 2 archivos sin formatear</span>,
          texto: 'Un vivo como fondo de una línea de texto: grita y compite con el contenido.',
        },
        {
          ejemplo: <span className="spec-mono" style={{ color: 'var(--ph-sys-blue)' }}>Abrir rama main</span>,
          texto: 'El vivo como color de texto: no garantiza contraste; usa -text.',
        },
      ]}
    />
  );
}

export function SistemaTokens() {
  return (
    <TablaTokens
      label="Tokens de colores de sistema"
      filas={[
        ['sys-<tono>', 'L .66, C máx. sRGB', 'L .70, C máx. sRGB', 'Vivo: rellenos, puntos, iconos, cursor.'],
        ['sys-<tono>-text', 'L .50, C ≈ .17', 'L .80, C ≈ .14', 'Texto de color sobre surface y well.'],
        ['sys-<tono>-soft', 'vivo 16% + surface', 'vivo 24% + surface', 'Solo selección y diff.'],
        ['on-sys', '.14 .004 265', '.14 .004 265', 'Texto sobre un relleno vivo.'],
      ]}
    />
  );
}

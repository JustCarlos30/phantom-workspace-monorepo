import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { SegmentedControl } from '../components/SegmentedControl/SegmentedControl';
import { Select } from '../components/Select/Select';
import { Status, type StatusKey } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Section, Swatch, TablaTokens, Uso } from './ColorKit';
import './specimen.css';

export type Theme = 'light' | 'dark';

interface Option<T extends string> {
  value: T;
  label: string;
  swatch?: string;
}

/**
 * Control de página con su rótulo. Pocas opciones de texto: `SegmentedControl`.
 * Listas largas (los nueve ambientes): `Select`.
 */
export function Segmented<T extends string>(props: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const largo = props.options.length > 5 || props.options.some((o) => o.swatch);
  return (
    <div className="spec-control">
      <span className="spec-control-label" aria-hidden="true">{props.label}</span>
      {largo ? (
        <Select
          aria-label={props.label}
          size="sm"
          className="spec-control-select"
          options={props.options.map((o) => ({ id: o.value, label: o.label }))}
          selectedKey={props.value}
          onSelectionChange={(key) => key != null && props.onChange(String(key) as T)}
        />
      ) : (
        <SegmentedControl
          aria-label={props.label}
          size="sm"
          options={props.options.map((o) => ({ id: o.value, label: o.label }))}
          value={props.value}
          onChange={props.onChange}
        />
      )}
    </div>
  );
}

export const THEME_OPTIONS: Option<Theme>[] = [
  { value: 'dark', label: 'Oscuro' },
  { value: 'light', label: 'Claro' },
];

const a = (name: string) => ({ color: `var(--ph-ansi-${name})` });
const s = (role: string) => ({ color: `var(--ph-syntax-${role})` });

export type Hue = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';
export type Ambient = Hue | 'none';

export const HUES: [Hue, string][] = [
  ['blue', 'Azul'],
  ['purple', 'Morado'],
  ['pink', 'Rosa'],
  ['red', 'Rojo'],
  ['orange', 'Naranja'],
  ['yellow', 'Amarillo'],
  ['green', 'Verde'],
  ['cyan', 'Cian'],
];

export const AMBIENT_OPTIONS: Option<Ambient>[] = [
  ...HUES.map(([value, label]) => ({ value, label, swatch: `var(--ph-sys-${value})` })),
  { value: 'none', label: 'Ninguno' },
];

const PAGES: [string, string, string][] = [
  ['foundations-color-neutros-y-fondos--docs', 'Neutros y fondos', 'Capas de fondo, niveles de texto, rellenos de control y separadores, todos neutros.'],
  ['foundations-color-colores-de-sistema--docs', 'Colores de sistema', 'Los ocho tonos, vivo y texto, y la regla para añadir uno.'],
  ['foundations-color-ambiente--docs', 'Ambiente', 'El color del proyecto: qué tiñe, qué lo sigue y qué no.'],
  ['foundations-color-estados--docs', 'Estados', 'Estados de control y estados de proceso de una sesión.'],
  ['foundations-color-contrato-de-uso--docs', 'Contrato de uso', 'Qué color aparece, cuándo y sobre qué.'],
  ['foundations-color-alertas--docs', 'Alertas', 'Información, éxito, aviso y peligro en línea, flotante y en diálogo.'],
  ['foundations-color-terminal--docs', 'Terminal', 'Los 16 ANSI, sintaxis, diff y la tabla de roles.'],
  ['foundations-material-vidrio-y-profundidad--docs', 'Vidrio y profundidad', 'El vidrio de lo que flota y su respaldo opaco.'],
];

function Rules() {
  const rules: [string, string, ReactNode][] = [
    [
      'Calma en lo grande, color fuerte en lo pequeño',
      'Superficies neutras; el color vivo solo en puntos, iconos y piezas pequeñas.',
      <Surface radius="group" inset="group" className="spec-grow">
        <Status status="working" live>Rediseño del color</Status>
      </Surface>,
    ],
    [
      'Vivo y texto',
      'Cada color tiene versión viva para puntos, iconos y rellenos, y versión texto accesible.',
      <>
        <Swatch color="var(--ph-sys-red)" />
        <span className="spec-mono spec-ink-danger">FAIL especimen › 360 px</span>
      </>,
    ],
    [
      'El estado nunca es un fondo lavado',
      'Punto o icono más palabra, sobre el fondo de siempre.',
      <>
        <Status status="attention" />
        <Status status="error" />
        <Status status="done" />
      </>,
    ],
    [
      'El color del proyecto es el ambiente',
      'Tiñe el lienzo y lo recoge el vidrio; foco, selección y enlace lo siguen.',
      <>
        <Chip variant="tinted" icon="folder">phantom-workspace</Chip>
        <Row icon="branch" defaultSelected className="spec-fit">Radar Git</Row>
        <a href="#spec-c-reglas" className="spec-link">Abrir rama main</a>
      </>,
    ],
    [
      'Vidrio solo en lo que flota',
      'Barras, dock y menús en vidrio; terminal, código y listas opacos.',
      <>
        <Surface plane="well" radius="control" inset="group" className="spec-grow">
          <span className="spec-mono">$ npm test</span>
        </Surface>
        <Chip variant="glass" status="working" className="spec-thumb-over">Trabajando</Chip>
      </>,
    ],
  ];
  return (
    <ol className="spec-principles">
      {rules.map(([title, text, thumb], i) => (
        <Surface as="li" key={title} inset="group">
          <div className="spec-principle">
            <div className="spec-principle-copy">
              <h3>{i + 1}. {title}</h3>
              <p>{text}</p>
            </div>
            <div className="spec-thumb">{thumb}</div>
          </div>
        </Surface>
      ))}
    </ol>
  );
}

export const DIFF:[' ' | '+' | '-', number | null, number | null, string][] = [
  [' ', 12, 12, ':root,'],
  [' ', 13, 13, '[data-theme="light"] {'],
  ['-', 14, null, '  --ph-ink: oklch(0.22 0.02 275);'],
  ['-', 15, null, '  --ph-focus: oklch(0.52 0.22 264);'],
  ['+', null, 14, '  --ph-ink: oklch(0.18 0.004 90);'],
  ['+', null, 15, '  --ph-focus: var(--ph-tint);'],
  [' ', 16, 16, '}'],
];

export const SESSIONS = [
  { name: 'Rediseño del color', state: 'working', label: 'Trabajando', time: '00:12:40', selected: true },
  { name: 'Radar Git', state: 'attention', label: 'Necesita atención', time: '00:03:05' },
  { name: 'Servicios Docker', state: 'danger', label: 'Error', time: '01:15:59' },
  { name: 'Dictado por voz', state: 'success', label: 'Listo', time: '00:00:48' },
];

const SESSION_STATUS: Record<string, StatusKey> = { working: 'working', attention: 'attention', danger: 'error', success: 'done' };

export function Prompt({ cmd, cursor }: { cmd?: string; cursor?: boolean }) {
  return (
    <span className="spec-line">
      <span style={a('cyan')}>~/proyectos/phantom-workspace</span> <span style={a('magenta')}>(main)</span> ${' '}
      {cmd}
      {cursor && <span className="spec-cursor" aria-hidden="true" />}
    </span>
  );
}

function Scene() {
  return (
    <div className="spec-scene">
      <Surface as="section" inset="none" className="spec-clip spec-a-term" aria-label="Terminal">
        <Surface.Header title="Terminal" meta="zsh · 120×32" />
        <div className="spec-mono-block spec-term spec-fill-rest" tabIndex={0} role="region" aria-label="Salida de terminal">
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
      </Surface>

      <Surface as="section" inset="none" className="spec-a-sess" aria-label="Sesiones">
        <Surface.Header title="Sesiones" meta="4 abiertas" />
        <RowList aria-label="Sesiones" inset="menu" size="comfortable" defaultSelectedKeys={['Rediseño del color']} disallowEmptySelection>
          {SESSIONS.map((x) => (
            <RowItem key={x.name} id={x.name} status={SESSION_STATUS[x.state]} live={x.state === 'working'} meta={x.label}>
              {x.name}
            </RowItem>
          ))}
        </RowList>
        <div className="spec-actions">
          <Button variant="primary" icon="plus">Nueva sesión</Button>
          <Button icon="play">Retomar</Button>
        </div>
      </Surface>

      <Surface as="section" inset="none" className="spec-clip spec-a-diff" aria-label="Diff">
        <Surface.Header title="Diff" meta="tokens.css +2 −2" />
        <div className="spec-mono-block spec-diff" tabIndex={0} role="region" aria-label="Diff de tokens.css">
          {DIFF.map(([sign, from, to, text], i) => (
            <span
              key={i}
              className="spec-diff-row"
              data-sign={sign === ' ' ? undefined : sign}
            >
              <span className="spec-ln">{from ?? ''}</span>
              <span className="spec-ln">{to ?? ''}</span>
              <span className="spec-diff-sign">{sign}</span>
              <span>{text}</span>
            </span>
          ))}
        </div>
      </Surface>

      <Surface as="section" inset="none" className="spec-clip spec-a-code" aria-label="sesion.ts">
        <Surface.Header title="sesion.ts" meta="TypeScript · 6 líneas" />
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
      </Surface>
    </div>
  );
}

export function ColorSpecimen() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [ambient, setAmbient] = useState<Ambient>('blue');

  return (
    <div className="spec spec-root" data-theme={theme} data-ambient={ambient}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
      </div>

      <Section id="spec-c-reglas" title="Las cinco reglas" lede="Cada una con una miniatura que la demuestra.">
        <Rules />
      </Section>

      <Section id="spec-c-lienzo" title="Lienzo" lede="Ejemplo con datos sintéticos.">
        <Scene />
      </Section>

      <section className="spec-section" aria-labelledby="spec-c-indice">
        <header className="spec-section-head">
          <h2 className="spec-h" id="spec-c-indice">En esta sección</h2>
        </header>
        <ul className="spec-index">
          {PAGES.map(([id, title, text]) => (
            <Surface as="li" key={id} radius="group" inset="group">
              <div className="spec-index-item">
                <a href={`./?path=/docs/${id}`} target="_top" className="spec-link">{title}</a>
                <p>{text}</p>
              </div>
            </Surface>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function PrincipiosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Status status="working" live />,
          texto: 'Estado de sesión: punto vivo pequeño y la palabra en tinta.',
        },
        {
          ejemplo: <Button variant="primary" icon="plus">Nueva sesión</Button>,
          texto: 'La acción principal en tinta, igual en cualquier proyecto.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface radius="group" inset="group" className="spec-grow" style={{ background: 'var(--ph-sys-blue)', color: 'var(--ph-on-sys)' }}>
              Panel de sesiones
            </Surface>
          ),
          texto: 'Un color vivo en una superficie grande: rompe la calma del lienzo.',
        },
        {
          ejemplo: <Chip style={{ background: 'var(--ph-sys-green-soft)' }}>Rediseño del color</Chip>,
          texto: 'Estado como fondo lavado sin palabra: no se lee qué pasa.',
        },
      ]}
    />
  );
}

export function PrincipiosTokens() {
  return (
    <TablaTokens
      label="Familias de tokens"
      filas={[
        ['canvas · surface · ink', '.955 · 1 · .20', '.12 · .185 · .96', 'Neutros: fondos y texto.'],
        ['sys-<tono> · sys-<tono>-text', 'L .66 · L .50', 'L .70 · L .80', 'Colores de sistema, vivo y texto.'],
        ['ambient · tint', '= sys-<tono> · -text', '= sys-<tono> · -text', 'Color del proyecto.'],
        ['glass-bg', 'blanco / .46', '.24 / .34', 'Vidrio de lo que flota.'],
        ['action', '= ink', '= ink', 'Acción principal en tinta.'],
      ]}
    />
  );
}

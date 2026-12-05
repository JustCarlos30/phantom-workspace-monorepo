import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Icon } from '../components/Icon/Icon';
import { Menu } from '../components/Menu/Menu';
import { PopoverSurface } from '../components/Popover/Popover';
import { Row, RowItem, RowList, RowSection } from '../components/Row/Row';
import { SegmentedControl } from '../components/SegmentedControl/SegmentedControl';
import { Select, type SelectOption } from '../components/Select/Select';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { TextField } from '../components/TextField/TextField';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';
import './espaciado.specimen.css';

/* ---------- Datos ---------- */

const SCALE: [number, string][] = [
  [2, 'Hilo entre filas'],
  [4, 'Relleno de menú'],
  [6, 'Icono y texto, compacta'],
  [8, 'Icono y texto'],
  [12, 'Entre hermanos'],
  [16, 'Lados de control'],
  [20, 'Entre grupos'],
  [24, 'Relleno de ventana'],
  [32, 'Entre secciones'],
  [48, 'Margen mayor'],
];

type Density = 'compact' | 'comfortable';

const DENSITY_OPTIONS = [
  { id: 'comfortable', label: 'Holgada' },
  { id: 'compact', label: 'Compacta' },
] as const;

const RAMAS: SelectOption[] = [
  { id: 'main', label: 'main', icon: 'branch' },
  { id: 'canvas', label: 'feature/canvas', icon: 'branch' },
  { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
];

/* ---------- Anotaciones de medida (demostración propia, con tokens) ---------- */

const medida = (token: string, extra?: Record<string, string>) =>
  ({ '--esp-size': `var(--ph-${token})`, ...extra }) as CSSProperties;

/** Hueco en el flujo: mide exactamente su token y se pinta para verlo. */
function Gap({ axis, token, label }: { axis: 'x' | 'y'; token: string; label?: string }) {
  return <span className="esp-gap" data-axis={axis} data-label={label} style={medida(token)} aria-hidden="true" />;
}

type Radio = 'control' | 'group' | 'panel' | 'window';

/** Marco del grosor del token encima de la pieza real: enseña su relleno. */
function Relleno({ token, lados = 'todos', radio, borde, ancho, children }: {
  token: string;
  lados?: 'todos' | 'x';
  radio?: Radio;
  /** La pieza lleva borde de 1px: el marco empieza dentro. */
  borde?: boolean;
  ancho?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="esp-cota" data-ancho={ancho ? '' : undefined}>
      {children}
      <span
        className="esp-cota-relleno"
        data-lados={lados}
        data-borde={borde ? '' : undefined}
        style={medida(token, radio ? { '--esp-radius': `var(--ph-radius-${radio})` } : undefined)}
        aria-hidden="true"
      />
    </div>
  );
}

/** Franja sobre un hueco interior de la pieza real, colocada con los tokens que usa la pieza. */
function Hueco({ axis, token, inicio, children }: { axis: 'x' | 'y'; token: string; inicio: string; children: ReactNode }) {
  return (
    <div className="esp-cota" data-ancho="">
      {children}
      <span className="esp-cota-hueco" data-axis={axis} style={medida(token, { '--esp-inicio': inicio })} aria-hidden="true" />
    </div>
  );
}

function Pieza({ titulo, token, px, children }: { titulo: string; token?: string; px: string; children: ReactNode }) {
  return (
    <li className="esp-item">
      <div className="esp-demo">{children}</div>
      <span className="esp-measure">
        {titulo}
        {token && <code className="spec-token">--ph-{token}</code>}
        <span className="esp-px">{px}</span>
      </span>
    </li>
  );
}

/* ---------- Escala ---------- */

export function EspaciadoEscala() {
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <Section id="esp-escala" title="Diez pasos" lede="Cada barra mide lo que dice su número.">
        <ThemePair>
          <ul className="esp-scale" aria-label="Escala de espaciado">
            {SCALE.map(([n, use]) => (
              <li key={n} className="esp-scale-row">
                <span className="esp-px">{n} px</span>
                <span className="esp-scale-track" aria-hidden="true">
                  <span className="esp-scale-bar" style={{ width: `var(--ph-space-${n})` }} />
                </span>
                <span className="esp-scale-use">{use}</span>
              </li>
            ))}
          </ul>
        </ThemePair>
      </Section>
    </div>
  );
}

function PanelNuevaSesion({ mal }: { mal?: boolean }) {
  return (
    <Surface inset="group" radius="group" className={mal ? 'esp-ancho esp-mal-relleno' : 'esp-ancho'}>
      <Surface.Header headingLevel={4} title="Nueva sesión" />
      <TextField label="Nombre" placeholder="Rediseño del color" />
    </Surface>
  );
}

export function EscalaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-actions">
              <Button size="sm">Retomar</Button>
              <Button size="sm">Pausar</Button>
            </div>
          ),
          texto: 'El contenedor separa con gap: los botones no llevan margen propio.',
        },
        {
          ejemplo: <PanelNuevaSesion />,
          texto: 'Solo valores de la escala: el ritmo se reconoce de una pantalla a otra.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="esp-flow" data-axis="x">
              <Button size="sm" className="esp-mal-margen-a">Retomar</Button>
              <Button size="sm" className="esp-mal-margen-b">Pausar</Button>
            </div>
          ),
          texto: 'Margen propio en cada componente: al ocultar uno, la separación se descuadra.',
        },
        {
          ejemplo: <PanelNuevaSesion mal />,
          texto: '13 y 11 px no están en la escala: el ritmo se pierde.',
        },
      ]}
    />
  );
}

export function EscalaTokens() {
  return (
    <TablaTokens
      label="Tokens de la escala"
      filas={[
        ['space-2 · space-4 · space-6 · space-8', '2 · 4 · 6 · 8 px', '2 · 4 · 6 · 8 px', 'Escala corta: hilos, menú, icono y texto, hermanos.'],
        ['space-12 · space-16 · space-20 · space-24', '12 · 16 · 20 · 24 px', '12 · 16 · 20 · 24 px', 'Escala media: hermanos, controles, grupos y ventana.'],
        ['space-32 · space-48', '32 · 48 px', '32 · 48 px', 'Escala larga: secciones y margen mayor.'],
      ]}
    />
  );
}

/* ---------- Separación ---------- */

function Formulario() {
  return (
    <div className="esp-form">
      <Relleno token="inset-panel" radio="panel" borde ancho>
        <Surface className="esp-sin-gap">
          <Surface.Header headingLevel={4} title="Nueva sesión" />
          <Gap axis="y" token="gap-group" label="20 · grupos" />
          <Surface.Body className="esp-sin-gap">
            <TextField label="Nombre" placeholder="Rediseño del color" />
            <Gap axis="y" token="gap-related" label="12 · hermanos" />
            <Select label="Rama base" options={RAMAS} defaultSelectedKey="main" />
          </Surface.Body>
          <Gap axis="y" token="gap-group" label="20 · grupos" />
          <Switch defaultSelected>Crear worktree aislado</Switch>
          <Gap axis="y" token="gap-group" label="20 · grupos" />
          <div className="esp-flow" data-axis="x">
            <Button variant="primary">Crear</Button>
            <Gap axis="x" token="gap-related" />
            <Button variant="ghost">Cancelar</Button>
          </div>
        </Surface>
      </Relleno>
    </div>
  );
}

export function EspaciadoSeparacion() {
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <Section id="esp-separacion" title="Según la relación" lede="La separación va en el color del proyecto: cuanto más cerca la relación, menos espacio.">
        <ThemePair>
          <ul className="esp-list" aria-label="Separación por relación">
            <Pieza titulo="Icono y texto" token="gap-inline" px="8 px">
              <Hueco axis="x" token="gap-inline" inicio="calc(var(--ph-inset-row) + var(--ph-size-icon))">
                <Row icon="folder" meta="3">phantom-workspace</Row>
              </Hueco>
            </Pieza>
            <Pieza titulo="Hermanos" token="gap-related" px="12 px">
              <div className="esp-flow" data-axis="x">
                <Button size="sm">Retomar</Button>
                <Gap axis="x" token="gap-related" />
                <Button size="sm">Pausar</Button>
              </div>
            </Pieza>
            <Pieza titulo="Filas de una lista" token="gap-stack" px="2 px">
              <Hueco axis="y" token="gap-stack" inicio="var(--ph-size-row)">
                <RowList aria-label="Ejemplo: filas de una lista" defaultSelectedKeys={['ws']}>
                  <RowItem id="ws" icon="folder" meta="3">phantom-workspace</RowItem>
                  <RowItem id="term" icon="terminal" meta="1">Terminal</RowItem>
                </RowList>
              </Hueco>
            </Pieza>
            <Pieza titulo="Grupos" token="gap-group" px="20 px">
              <div className="esp-flow">
                <RowList aria-label="Ejemplo: grupo de proyectos" selectionMode="none">
                  <RowSection title="Proyectos">
                    <RowItem id="ws" icon="folder">phantom-workspace</RowItem>
                    <RowItem id="ds" icon="folder">sistema-de-diseno</RowItem>
                  </RowSection>
                </RowList>
                <Gap axis="y" token="gap-group" />
                <RowList aria-label="Ejemplo: grupo de sesiones" selectionMode="none">
                  <RowSection title="Sesiones">
                    <RowItem id="color" status="working" live>Rediseño del color</RowItem>
                    <RowItem id="git" status="paused">Radar Git</RowItem>
                  </RowSection>
                </RowList>
              </div>
            </Pieza>
            <Pieza titulo="Secciones" token="gap-section" px="32 px">
              <div className="esp-flow">
                <Surface plane="flat" inset="group" radius="group">
                  <Surface.Header headingLevel={4} title="Archivos" meta={<Status status="done" />} />
                </Surface>
                <Gap axis="y" token="gap-section" />
                <Surface plane="flat" inset="group" radius="group">
                  <Surface.Header headingLevel={4} title="Sesiones" meta={<Status status="working" live />} />
                </Surface>
              </div>
            </Pieza>
          </ul>
        </ThemePair>
      </Section>

      <Section id="esp-cajas" title="Relleno por nivel de caja" lede="Cuanto mayor es la caja, más relleno lleva. El marco de color mide el relleno de cada pieza real.">
        <ThemePair>
          <ul className="esp-list" aria-label="Relleno por nivel de caja">
            <Pieza titulo="Menú" token="inset-menu" px="4 px">
              <Relleno token="inset-menu" radio="group" borde>
                <PopoverSurface>
                  <Menu aria-label="Ejemplo: acciones de la sesión">
                    <Menu.Item id="resume" icon="play" shortcut="⌘↵">Retomar</Menu.Item>
                    <Menu.Item id="terminal" icon="terminal" shortcut="⌘T">Abrir terminal</Menu.Item>
                    <Menu.Item id="copy" icon="copy">Copiar ruta</Menu.Item>
                  </Menu>
                </PopoverSurface>
              </Relleno>
            </Pieza>
            <Pieza titulo="Fila" token="inset-row" px="12 px a cada lado">
              <Relleno token="inset-row" lados="x" radio="control" ancho>
                <Row icon="folder" meta="3">phantom-workspace</Row>
              </Relleno>
            </Pieza>
            <Pieza titulo="Control" token="inset-control" px="16 px a cada lado">
              <Relleno token="inset-control" lados="x" radio="control">
                <Button>Retomar sesión</Button>
              </Relleno>
            </Pieza>
            <Pieza titulo="Grupo" token="inset-group" px="16 px">
              <Relleno token="inset-group" radio="group" borde ancho>
                <Surface inset="group" radius="group">
                  <Surface.Header headingLevel={4} title="Archivos" meta="3 cambios" />
                </Surface>
              </Relleno>
            </Pieza>
            <Pieza titulo="Panel" token="inset-panel" px="20 px">
              <Relleno token="inset-panel" radio="panel" borde ancho>
                <Surface inset="panel" radius="panel">
                  <Surface.Header headingLevel={4} title="Sesiones" meta={<Status status="working" live />} />
                </Surface>
              </Relleno>
            </Pieza>
            <Pieza titulo="Ventana" token="inset-window" px="24 px">
              <Relleno token="inset-window" radio="window" borde ancho>
                <Surface plane="raised" inset="window" radius="window">
                  <Surface.Header headingLevel={4} title="Preferencias" meta="Phantom Workspace" />
                </Surface>
              </Relleno>
            </Pieza>
          </ul>
        </ThemePair>
      </Section>

      <Section id="esp-formulario" title="Todo junto, en un formulario" lede="Un panel real con sus huecos a la vista: 12 px entre campos hermanos, 20 px entre grupos y 20 px de relleno de panel.">
        <ThemePair>
          <Formulario />
        </ThemePair>
      </Section>
    </div>
  );
}

function IconoTexto({ token }: { token: string }) {
  return (
    <div className="esp-flow" data-axis="x">
      <Icon name="branch" />
      <Gap axis="x" token={token} />
      <span>Rama main</span>
    </div>
  );
}

export function SeparacionUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <IconoTexto token="space-6" />,
          texto: 'Icono y texto casi pegados: se leen como una sola pieza.',
        },
        {
          ejemplo: (
            <div className="esp-flow">
              <Row icon="folder">phantom-workspace</Row>
              <Gap axis="y" token="gap-group" />
              <Row icon="terminal">Terminal</Row>
            </div>
          ),
          texto: 'Más distancia entre grupos que entre hermanos: la distancia dice qué va junto.',
        },
      ]}
      no={[
        {
          ejemplo: <IconoTexto token="space-32" />,
          texto: 'Icono lejos de su texto: parecen dos piezas sin relación.',
        },
        {
          ejemplo: (
            <div className="esp-actions esp-mal-lejos">
              <Button size="sm">Retomar</Button>
              <Button size="sm">Pausar</Button>
            </div>
          ),
          texto: 'Hermanos separados como secciones: se pierde que son del mismo nivel.',
        },
      ]}
    />
  );
}

export function SeparacionTokens() {
  return (
    <TablaTokens
      label="Tokens de separación"
      filas={[
        ['gap-inline', '8 px', '6 px en compacta', 'Icono y texto.'],
        ['gap-related', '12 px', '8 px en compacta', 'Hermanos del mismo nivel.'],
        ['gap-stack', '2 px', '2 px', 'Filas de una lista.'],
        ['gap-group', '20 px', '20 px', 'Entre grupos con su propio rótulo.'],
        ['gap-section', '32 px', '32 px', 'Entre secciones de la página.'],
        ['inset-control', '16 px', '12 px en compacta', 'Lados de un control.'],
        ['inset-row', '12 px', '8 px en compacta', 'Lados de una fila.'],
        ['inset-group', '16 px', '16 px', 'Relleno de grupo.'],
        ['inset-panel · inset-window · inset-menu', '20 · 24 · 4 px', '20 · 24 · 4 px', 'Relleno de panel, ventana y menú.'],
      ]}
    />
  );
}

/* ---------- Alturas ---------- */

/** Pieza real con una regla al lado que mide el token de altura dentro del mismo contenedor de densidad. */
function Altura({ titulo, token, px, ancho, children }: { titulo: string; token: string; px: number; ancho?: boolean; children: ReactNode }) {
  return (
    <li className="esp-altura" data-ancho={ancho ? '' : undefined}>
      <div className="esp-altura-pieza">
        <span className="esp-regla" style={medida(token)} aria-hidden="true" />
        {children}
      </div>
      <span className="esp-measure">
        {titulo}
        <span className="esp-px">{px} px</span>
      </span>
    </li>
  );
}

export function EspaciadoAlturas() {
  const [density, setDensity] = useState<Density>('comfortable');
  const rotulo = useId();
  const holgada = density === 'comfortable';
  const dens = holgada ? undefined : 'compact';
  const sm = holgada ? 32 : 28;
  const md = holgada ? 36 : 32;
  return (
    <div className="spec spec-root esp" data-theme="dark">
      <div className="esp-controles">
        <span className="esp-rotulo" id={rotulo}>Densidad</span>
        <SegmentedControl aria-labelledby={rotulo} options={DENSITY_OPTIONS} value={density} onChange={setDensity} />
      </div>

      <Section id="esp-control" title="Control" lede="Botones y campos en tres alturas. Cambia la densidad: pequeño y medio bajan un paso; grande no cambia.">
        <ThemePair>
          <div data-density={dens}>
            <ul className="esp-alturas" aria-label="Alturas de botón">
              <Altura titulo="Pequeño" token="size-control-sm" px={sm}>
                <Button size="sm" icon="play">Retomar</Button>
              </Altura>
              <Altura titulo="Medio" token="size-control" px={md}>
                <Button icon="play">Retomar</Button>
              </Altura>
              <Altura titulo="Grande" token="size-control-lg" px={44}>
                <Button size="lg" icon="play">Retomar</Button>
              </Altura>
            </ul>
            <ul className="esp-alturas" aria-label="Alturas de campo">
              <Altura titulo="Pequeño" token="size-control-sm" px={sm} ancho>
                <TextField aria-label="Rama, campo pequeño" size="sm" icon="branch" placeholder="main" />
              </Altura>
              <Altura titulo="Medio" token="size-control" px={md} ancho>
                <TextField aria-label="Rama, campo medio" icon="branch" placeholder="main" />
              </Altura>
              <Altura titulo="Grande" token="size-control-lg" px={44} ancho>
                <TextField aria-label="Rama, campo grande" size="lg" icon="branch" placeholder="main" />
              </Altura>
            </ul>
          </div>
        </ThemePair>
      </Section>

      <Section id="esp-fila" title="Fila" lede="Dos alturas para listas. La fila normal sigue la densidad; la amplia no cambia.">
        <ThemePair>
          <div data-density={dens}>
            <ul className="esp-alturas" data-pila="" aria-label="Alturas de fila">
              <Altura titulo="Fila" token="size-row" px={sm} ancho>
                <Row icon="folder" meta="3">phantom-workspace</Row>
              </Altura>
              <Altura titulo="Fila amplia" token="size-row-comfortable" px={40} ancho>
                <Row size="comfortable" icon="folder" meta="1">sistema-de-diseno</Row>
              </Altura>
            </ul>
          </div>
        </ThemePair>
      </Section>
    </div>
  );
}

export function AlturasUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="esp-actions">
              <Button variant="primary">Crear</Button>
              <Button>Cancelar</Button>
            </div>
          ),
          texto: 'Piezas vecinas con la misma altura: la línea queda limpia.',
        },
        {
          ejemplo: (
            <div className="esp-ancho">
              <Row icon="folder" meta="3">phantom-workspace</Row>
            </div>
          ),
          texto: 'La fila toma su altura de la densidad, sin fijarla a mano.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="esp-actions">
              <Button size="sm" variant="primary">Crear</Button>
              <Button size="lg">Cancelar</Button>
            </div>
          ),
          texto: 'Alturas distintas en una misma línea: los bordes no alinean.',
        },
        {
          ejemplo: (
            <div className="esp-actions">
              <Button className="esp-mal-altura">Retomar</Button>
              <Button>Pausar</Button>
            </div>
          ),
          texto: '30 px no es una altura del sistema: se descuadra con el resto.',
        },
      ]}
    />
  );
}

export function AlturasTokens() {
  return (
    <TablaTokens
      label="Tokens de alturas"
      filas={[
        ['size-control-sm', '32 px', '28 px en compacta', 'Botón o campo pequeño.'],
        ['size-control', '36 px', '32 px en compacta', 'Botón o campo estándar.'],
        ['size-control-lg', '44 px', '44 px', 'Botón o campo grande.'],
        ['size-row', '32 px', '28 px en compacta', 'Fila de lista.'],
        ['size-row-comfortable', '40 px', '40 px', 'Fila amplia.'],
        ['size-icon-sm · size-icon · size-icon-lg', '14 · 16 · 20 px', '14 · 16 · 20 px', 'Tamaños de icono.'],
      ]}
    />
  );
}

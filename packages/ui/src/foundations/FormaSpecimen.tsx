import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Checkbox } from '../components/Checkbox/Checkbox';
import { Chip } from '../components/Chip/Chip';
import { IconButton } from '../components/IconButton/IconButton';
import { Kbd } from '../components/Kbd/Kbd';
import { Menu, type MenuEntry } from '../components/Menu/Menu';
import { PopoverSurface } from '../components/Popover/Popover.specimen';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { Select, type SelectOption } from '../components/Select/Select';
import { Separator } from '../components/Separator/Separator';
import { Slider } from '../components/Slider/Slider';
import { Status } from '../components/Status/Status';
import { Surface, type SurfaceRadius } from '../components/Surface/Surface';
import { TextField } from '../components/TextField/TextField';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './forma.specimen.css';

/** Radio de ventana en px: debe coincidir con --ph-radius-window (1.375rem). */
const OUTER = 22;

/** El relleno de la demostración, en rem para que siga la escala de la página. */
const padStyle = (px: number) => ({ '--forma-pad': `${px / 16}rem` }) as CSSProperties;

const ACCIONES: MenuEntry[] = [
  { id: 'ren', label: 'Renombrar', icon: 'file' },
  { id: 'dup', label: 'Duplicar', icon: 'copy' },
  { id: 'del', label: 'Eliminar', icon: 'trash', tone: 'danger' },
];

const RAMAS: SelectOption[] = [
  { id: 'main', label: 'main', icon: 'branch' },
  { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
  { id: 'foco', label: 'fix/foco-teclado', icon: 'branch' },
];

/* ---------- Radios ---------- */

function Level({ children, name, px }: { children: ReactNode; name: string; px: string }) {
  return (
    <li>
      <div className="forma-piece">{children}</div>
      <div className="forma-meta">
        <span className="forma-case-title">{name}</span>
        <span>{px}</span>
      </div>
    </li>
  );
}

function Scale() {
  return (
    <ul className="forma-scale" aria-label="Escala de radios">
      <Level name="Marca" px="6 px">
        <Checkbox defaultSelected>Avisarme al terminar</Checkbox>
        <Kbd keys={['⌘', 'K']} label="Comando K" />
      </Level>
      <Level name="Control" px="10 px">
        <Button variant="primary" icon="play">Retomar</Button>
        <div className="forma-field">
          <TextField aria-label="Nombre de la sesión" placeholder="Nombre de la sesión" />
        </div>
      </Level>
      <Level name="Grupo" px="14 px">
        <PopoverSurface>
          <Menu aria-label="Menú de ejemplo" items={ACCIONES} />
        </PopoverSurface>
      </Level>
      <Level name="Panel" px="18 px">
        <Surface as="section" aria-label="Panel de ejemplo" className="forma-box">
          <Surface.Header headingLevel={4} title="Sesiones" meta="3 activas" />
          <Status status="working" live />
        </Surface>
      </Level>
      <Level name="Ventana" px="22 px">
        <Surface as="section" plane="raised" radius="window" inset="window" aria-label="Ventana de ejemplo" className="forma-box">
          <Surface.Header headingLevel={4}
            title="Phantom"
            meta={<Chip icon="branch">main</Chip>}
            actions={<IconButton size="sm" icon="more" aria-label="Más acciones" />}
          />
          <RowList aria-label="Proyectos" defaultSelectedKeys={['color']}>
            <RowItem id="color" icon="folder" meta="12 min">Rediseño del color</RowItem>
            <RowItem id="radar" icon="folder" meta="1 h">Radar Git</RowItem>
          </RowList>
        </Surface>
      </Level>
      <Level name="Píldora" px="Totalmente redonda">
        <Chip status="working">Trabajando</Chip>
        <Chip icon="branch">feature/vidrio</Chip>
        <Button shape="pill" icon="plus">Nueva sesión</Button>
      </Level>
    </ul>
  );
}

const CAJAS: [SurfaceRadius, string][] = [
  ['control', '10 px'],
  ['group', '14 px'],
  ['panel', '18 px'],
  ['window', '22 px'],
];

function Boxes() {
  return (
    <div className="forma-boxes">
      {CAJAS.map(([radius, px]) => (
        <Surface key={radius} plane="raised" radius={radius} inset="group">
          <span className="forma-case-title">radius="{radius}"</span>
          <span className="forma-note">{px}</span>
        </Surface>
      ))}
    </div>
  );
}

export function FormaRadios() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-radios-niveles" title="Los seis niveles" lede="Cuanto más grande el contenedor, mayor el radio. Cada nivel, sobre las piezas reales que lo llevan.">
        <ThemePair>
          <Scale />
        </ThemePair>
      </Section>

      <Section id="spec-radios-cajas" title="La misma caja en cada nivel" lede="Surface toma su radio del nivel de la caja: control, grupo, panel o ventana.">
        <ThemePair>
          <Boxes />
        </ThemePair>
      </Section>
    </div>
  );
}

/** Control dentro de un grupo: la fila elegida enseña el radio de control dentro del radio de grupo. */
function GrupoConFila() {
  return (
    <Surface radius="group" inset="none" className="forma-ex-box">
      <RowList aria-label="Acción elegida" inset="menu" defaultSelectedKeys={['ren']}>
        <RowItem id="ren" icon="file">Renombrar sesión</RowItem>
      </RowList>
    </Surface>
  );
}

/** Niveles mezclados: un interior con radio de panel dentro de una caja con radio de control. */
function Mezcla() {
  return (
    <Surface radius="control" inset="none" className="forma-ex-box forma-tight">
      <Surface plane="well" radius="panel" inset="group">Renombrar sesión</Surface>
    </Surface>
  );
}

export function RadiosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="forma-ex">
              <Button variant="primary">Retomar</Button>
              <Chip status="working">Trabajando</Chip>
            </div>
          ),
          texto: 'Cada pieza con el radio de su nivel: botón en control, etiqueta en píldora.',
        },
        {
          ejemplo: <GrupoConFila />,
          texto: 'Un control dentro de un grupo usa el radio del control, no el del grupo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="forma-ex">
              <Button variant="primary" className="forma-radio-9">Retomar</Button>
              <Button className="forma-radio-15">Pausar</Button>
            </div>
          ),
          texto: 'Radios inventados (9 y 15 px): si no está en la escala, no existe.',
        },
        {
          ejemplo: <Mezcla />,
          texto: 'Mezclar niveles: un interior con radio de panel dentro de un control se abulta en las esquinas.',
        },
      ]}
    />
  );
}

export function RadiosTokens() {
  return (
    <TablaTokens
      label="Tokens de radio"
      filas={[
        ['radius-mark', '6 px', '6 px', 'Marcas e indicadores pequeños.'],
        ['radius-control', '10 px', '10 px', 'Botones, campos y selectores.'],
        ['radius-group', '14 px', '14 px', 'Grupos, menús y avisos.'],
        ['radius-panel', '18 px', '18 px', 'Paneles de contenido.'],
        ['radius-window', '22 px', '22 px', 'La ventana y los diálogos.'],
        ['radius-pill', '9999 px', '9999 px', 'Chips y etiquetas.'],
      ]}
    />
  );
}

/* ---------- Concéntrico ---------- */

function Cases({ pad }: { pad: number }) {
  const inner = Math.max(0, OUTER - pad);
  return (
    <div className="forma-cases" style={padStyle(pad)}>
      <div className="forma-case">
        <span className="forma-case-title">Concéntrico</span>
        <Surface plane="raised" radius="window" inset="none" className="forma-outer">
          <Surface plane="well" inset="group" className="forma-inner forma-inner-ok">{inner} px</Surface>
        </Surface>
      </div>
      <div className="forma-case">
        <span className="forma-case-title">Mismo radio</span>
        <Surface plane="raised" radius="window" inset="none" className="forma-outer">
          <Surface plane="well" radius="window" inset="group" className="forma-inner">{OUTER} px</Surface>
        </Surface>
      </div>
    </div>
  );
}

function Nesting() {
  return (
    <Surface as="section" plane="raised" radius="window" inset="none" aria-label="Ventana" className="forma-nest">
      <span className="forma-tag">Ventana · 22 px</span>
      <Surface as="section" radius="panel" inset="none" aria-label="Panel" className="forma-nest">
        <span className="forma-tag">Panel · 18 px</span>
        <Surface plane="well" radius="group" inset="none" aria-label="Grupo" role="group" className="forma-nest">
          <span className="forma-tag">Grupo · 14 px</span>
          <RowList aria-label="Niveles interiores" defaultSelectedKeys={['control']}>
            <RowItem id="control" icon="terminal" meta={<Kbd label="Comando 1">⌘1</Kbd>}>Control · 10 px</RowItem>
          </RowList>
          <span className="forma-tag">Marca · 6 px: la tecla dentro de la fila</span>
        </Surface>
      </Surface>
    </Surface>
  );
}

export function FormaConcentrico() {
  const [pad, setPad] = useState(8);
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-conc-relleno" title="Concéntrico frente a mismo radio" lede="Mueve el relleno: con el radio concéntrico las esquinas siguen paralelas.">
        <div className="forma-slider">
          <Slider
            label="Relleno, en px"
            minValue={0}
            maxValue={20}
            step={2}
            value={pad}
            onChange={setPad}
          />
        </div>
        <ThemePair>
          <Cases pad={pad} />
        </ThemePair>
      </Section>

      <Section id="spec-conc-anidacion" title="Anidación" lede="Ventana, panel, grupo, control y marca: cada nivel cae en el siguiente, con 4 px de relleno entre uno y otro.">
        <ThemePair>
          <Nesting />
        </ThemePair>
      </Section>
    </div>
  );
}

export function ConcentricoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <GrupoConFila />,
          texto: 'Grupo de 14, relleno de 4 y control de 10: las esquinas quedan paralelas.',
        },
        {
          ejemplo: (
            <div className="forma-ex-box">
              <PopoverSurface>
                <Menu aria-label="Acciones con atajo" items={[{ id: 'buscar', label: 'Buscar en el proyecto', icon: 'search', shortcut: '⌘K' }]} />
              </PopoverSurface>
            </div>
          ),
          texto: 'Cada nivel baja un escalón de la escala al anidarse.',
        },
      ]}
      no={[
        {
          ejemplo: <Mezcla />,
          texto: 'Mismo radio o mayor dentro: la esquina se abulta donde las curvas se alejan.',
        },
        {
          ejemplo: (
            <Surface radius="group" inset="none" className="forma-ex-box forma-tight">
              <Surface plane="well" inset="group" className="forma-square">Renombrar sesión</Surface>
            </Surface>
          ),
          texto: 'Interior cuadrado dentro de un grupo redondeado: salta a la vista.',
        },
      ]}
    />
  );
}

export function ConcentricoTokens() {
  return (
    <TablaTokens
      label="Tokens de anidación"
      filas={[
        ['radius-window', '22 px', '22 px', 'Nivel exterior.'],
        ['radius-panel', '18 px', '18 px', 'Ventana menos 4 px de relleno.'],
        ['radius-group', '14 px', '14 px', 'Panel menos 4 px de relleno.'],
        ['radius-control', '10 px', '10 px', 'Grupo menos 4 px de relleno.'],
        ['radius-mark', '6 px', '6 px', 'Control menos 4 px de relleno.'],
      ]}
    />
  );
}

/* ---------- Bordes ---------- */

function Borders() {
  return (
    <div className="forma-borders">
      <div className="forma-border-col">
        <span className="forma-case-title">Borde fino</span>
        <Surface radius="group" inset="none" className="forma-rows">
          <Row icon="folder">Rediseño del color</Row>
          <Separator />
          <Row icon="folder">Radar Git</Row>
        </Surface>
        <TextField label="Campo" placeholder="Nombre de la sesión" />
        <p className="forma-note">Contorno de la caja, línea entre filas y campo en reposo.</p>
      </div>
      <div className="forma-border-col">
        <span className="forma-case-title">Borde fuerte</span>
        <Surface radius="group" inset="none" className="forma-rows">
          <Row icon="folder">Rediseño del color</Row>
          <Separator tone="strong" />
          <Row icon="branch">feature/vidrio</Row>
        </Surface>
        <Select label="Rama" options={RAMAS} defaultSelectedKey="main" />
        <p className="forma-note">Entre un grupo y otro. En el selector, pasa el cursor o ábrelo.</p>
      </div>
    </div>
  );
}

export function FormaBordes() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-bordes-grosor" title="Fino y fuerte" lede="El fino contornea lo que está en reposo; el fuerte separa grupos.">
        <ThemePair>
          <Borders />
        </ThemePair>
      </Section>
    </div>
  );
}

export function BordesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <div className="forma-ex-box"><TextField label="Campo" placeholder="Nombre de la sesión" /></div>,
          texto: 'Campo en reposo con borde fino: contorna sin pesar.',
        },
        {
          ejemplo: <div className="forma-ex-box"><Select aria-label="Rama" options={RAMAS} defaultSelectedKey="main" /></div>,
          texto: 'El borde fuerte aparece con el cursor encima o con el selector abierto.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface radius="group" inset="none" className="forma-ex-box forma-rows">
              <Row icon="folder">Radar Git</Row>
              <Separator tone="strong" />
              <Row icon="folder">Dictado por voz</Row>
              <Separator tone="strong" />
              <Row icon="folder">Rediseño del color</Row>
            </Surface>
          ),
          texto: 'Borde fuerte entre todas las filas: la lista pesa y se pierde la jerarquía.',
        },
        {
          ejemplo: <Surface radius="group" inset="group" className="forma-ex-box forma-thick">Renombrar sesión</Surface>,
          texto: 'Bordes gruesos: la profundidad la dan el tono y la sombra, no el grosor.',
        },
      ]}
    />
  );
}

export function BordesTokens() {
  return (
    <TablaTokens
      label="Tokens de borde"
      filas={[
        ['border', 'negro / .10', 'blanco / .10', 'Contorno en reposo y línea entre filas.'],
        ['border-strong', 'negro / .20', 'blanco / .18', 'Separa grupos; hover y selector abierto.'],
      ]}
    />
  );
}

import { useState } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Icon, type IconSize } from '../components/Icon/Icon';
import { ICON_NAMES } from '../components/Icon/iconNames';
import type { IconName } from '../components/Icon/icons';
import { IconButton } from '../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../components/Menu/Menu';
import { Notice } from '../components/Notice/Notice';
import { PopoverSurface } from '../components/Popover/Popover.specimen';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { SegmentedControl, type SegmentedOption } from '../components/SegmentedControl/SegmentedControl';
import { Surface } from '../components/Surface/Surface';
import { Tab, TabList, TabPanel, Tabs } from '../components/Tabs/Tabs';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './iconos.specimen.css';

/* ---------- Catálogo: sale del registro real ---------- */

/** Nombre humano de cada icono del registro. Al añadir uno al registro, el tipo obliga a nombrarlo aquí. */
const NOMBRES: Record<IconName, string> = {
  folder: 'Carpeta',
  file: 'Archivo',
  terminal: 'Terminal',
  branch: 'Rama',
  play: 'Reproducir',
  stop: 'Detener',
  pause: 'Pausa',
  search: 'Buscar',
  settings: 'Ajustes',
  plus: 'Añadir',
  x: 'Cerrar',
  'chevron-down': 'Flecha abajo',
  'chevron-right': 'Flecha derecha',
  check: 'Confirmar',
  warning: 'Aviso',
  bot: 'Agente',
  sparkles: 'Destellos',
  sidebar: 'Barra lateral',
  bell: 'Notificaciones',
  more: 'Más opciones',
  info: 'Información',
  copy: 'Copiar',
  edit: 'Editar',
  trash: 'Papelera',
  user: 'Usuario',
  lock: 'Candado',
  download: 'Descargar',
  'chevron-up': 'Flecha arriba',
  'arrow-up': 'Enviar',
  'chevron-left': 'Flecha izquierda',
  minus: 'Quitar',
  refresh: 'Actualizar',
  eye: 'Mostrar',
  cursor: 'Seleccionar',
  hand: 'Mano',
  map: 'Minimapa',
  help: 'Ayuda',
  clock: 'Reloj',
  inbox: 'Bandeja',
  external: 'Abrir fuera',
  error: 'Fallo',
  success: 'Correcto',
  browser: 'Navegador',
  note: 'Nota',
  code: 'Código',
  layers: 'Capas',
  plug: 'Conexión',
  activity: 'Actividad',
  gauge: 'Uso',
  image: 'Imagen',
  comment: 'Comentario',
  grid: 'Comparar',
  moon: 'Dormida',
  mic: 'Voz',
  phone: 'Teléfono',
  keyboard: 'Atajos',
  palette: 'Apariencia',
  database: 'Datos',
  qr: 'Emparejar',
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
};

const GRUPOS: { title: string; items: IconName[] }[] = [
  {
    title: 'Navegación y archivos',
    items: ['folder', 'file', 'inbox', 'external', 'sidebar', 'arrow-up', 'chevron-up', 'chevron-down', 'chevron-left', 'chevron-right'],
  },
  { title: 'Git y código', items: ['branch', 'terminal', 'code'] },
  { title: 'Lienzo y proveedores', items: ['layers', 'browser', 'note', 'image', 'comment', 'grid', 'moon', 'plug', 'activity', 'gauge'] },
  { title: 'Herramientas del lienzo', items: ['cursor', 'hand', 'map', 'help'] },
  { title: 'Ajustes', items: ['palette', 'mic', 'phone', 'keyboard', 'database', 'qr'] },
  { title: 'Sesiones y agentes', items: ['bot', 'sparkles', 'play', 'pause', 'stop', 'clock'] },
  { title: 'Acciones', items: ['plus', 'minus', 'x', 'copy', 'edit', 'trash', 'download', 'refresh', 'search'] },
  { title: 'Estado y avisos', items: ['check', 'success', 'error', 'warning', 'info', 'bell', 'lock', 'eye'] },
  { title: 'Interfaz', items: ['settings', 'more', 'user'] },
  /* Las marcas no son iconografía sino la firma de cada agente: rellenas, en la tinta del texto. */
  { title: 'Marcas de agentes', items: ['claude', 'codex', 'opencode'] },
];

/** Lo que haya en el registro y aún no tenga grupo aparece al final: el catálogo nunca omite un icono. */
const AGRUPADOS = new Set(GRUPOS.flatMap((g) => g.items));
const SIN_GRUPO = ICON_NAMES.filter((name) => !AGRUPADOS.has(name));
const CATALOGO = SIN_GRUPO.length > 0 ? [...GRUPOS, { title: 'Otros', items: SIN_GRUPO }] : GRUPOS;

const SIZE_OPTIONS: SegmentedOption<IconSize>[] = [
  { id: 'sm', label: '14' },
  { id: 'md', label: '16' },
  { id: 'lg', label: '20' },
];

function Catalogo({ size }: { size: IconSize }) {
  return (
    <div className="ico-catalog">
      {CATALOGO.map((g) => (
        <div key={g.title} className="ico-group">
          <p className="ico-group-title">{g.title}</p>
          <ul className="ico-grid" aria-label={g.title}>
            {g.items.map((name) => (
              <Surface key={name} as="li" plane="flat" radius="group" inset="group" className="ico-cell">
                <span className="ico-cell-glyph"><Icon name={name} size={size} /></span>
                <span className="ico-cell-name">{NOMBRES[name]}</span>
                <code className="ico-cell-id">{name}</code>
              </Surface>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function IconosFamilia() {
  const [size, setSize] = useState<IconSize>('lg');
  return (
    <div className="spec spec-root" data-theme="dark">
      <div className="ico-bar">
        <span className="ico-bar-label" id="ico-size-label">Tamaño (px)</span>
        <SegmentedControl aria-labelledby="ico-size-label" options={SIZE_OPTIONS} value={size} onChange={setSize} />
      </div>
      <Section
        id="ico-catalogo"
        title="Los iconos de Phantom"
        lede={`Una sola familia, agrupada por uso; el nombre humano va debajo de cada icono y, en mono, el que se escribe en <Icon name>. Son los ${ICON_NAMES.length} del registro. La única excepción a la familia son las marcas de los agentes: rellenas, porque son su firma, dibujadas más pequeñas para pesar como un trazo y en la tinta del texto.`}
      >
        <ThemePair>
          <Catalogo size={size} />
        </ThemePair>
      </Section>
    </div>
  );
}

export function IconosFamiliaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="ico-wrap">
              <Icon name="folder" size="lg" />
              <Icon name="branch" size="lg" />
              <Icon name="terminal" size="lg" />
              <Icon name="bot" size="lg" />
            </div>
          ),
          texto: 'Una sola familia, Hugeicons de trazo redondeado, con el mismo trazo 1.5 en todos.',
        },
        {
          ejemplo: (
            <div className="ico-lines">
              <div className="ico-line" data-type="support">
                <Icon name="folder" />
                Carpeta del proyecto
              </div>
              <div className="ico-line" data-type="support" data-muted="">
                <Icon name="branch" />
                feature/vidrio
              </div>
            </div>
          ),
          texto: 'Color heredado: el icono toma la tinta del texto o del control que lo contiene.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="ico-wrap">
              <Icon name="search" size="lg" />
              <Icon name="folder" size="lg" className="ico-bad-solid" />
              <Icon name="settings" size="lg" />
            </div>
          ),
          texto: 'Mezclar con otra familia: un glifo relleno junto a iconos de línea rompe el conjunto. Solo las marcas de los agentes van rellenas.',
        },
        {
          ejemplo: (
            <div className="ico-wrap">
              <Icon name="folder" size="lg" className="ico-bad-thin" />
              <Icon name="branch" size="lg" className="ico-bad-thick" />
              <Icon name="bot" size="lg" />
            </div>
          ),
          texto: 'Cambiar el trazo por icono: el grosor es 1.5 en todos, siempre.',
        },
      ]}
    />
  );
}

export function IconosFamiliaTokens() {
  return (
    <TablaTokens
      label="Tokens de icono"
      filas={[
        ['size-icon-sm', '0.875rem · 14 px', '0.875rem · 14 px', 'Metadatos, chips y filas densas.'],
        ['size-icon', '1rem · 16 px', '1rem · 16 px', 'Tamaño base: botones, filas y campos.'],
        ['size-icon-lg', '1.25rem · 20 px', '1.25rem · 20 px', 'Cabeceras y estados vacíos.'],
        ['ink · ink-2', '.20 · .45', '.96 · .74', 'Tinta del icono: hereda currentColor del texto.'],
      ]}
    />
  );
}

/* ---------- En contexto ---------- */

const ALINEACION: { size: IconSize; type: 'micro' | 'support' | 'body'; label: string; texto: string }[] = [
  { size: 'sm', type: 'micro', label: '14 px', texto: 'Micro · metadatos' },
  { size: 'md', type: 'support', label: '16 px', texto: 'Support · texto de apoyo' },
  { size: 'lg', type: 'body', label: '20 px', texto: 'Body · texto de lectura' },
];

const ACCIONES: MenuEntry[] = [
  { id: 'resume', label: 'Retomar', icon: 'play', shortcut: '⌘↵' },
  { id: 'copy', label: 'Copiar ruta', icon: 'copy', shortcut: '⇧⌘C' },
  { id: 'sep', separator: true },
  { id: 'delete', label: 'Eliminar sesión', icon: 'trash', tone: 'danger' },
];

function Alineacion() {
  return (
    <div className="ico-lines">
      {ALINEACION.map((a) => (
        <div key={a.size} className="ico-line" data-type={a.type}>
          <Icon name="folder" size={a.size} />
          {a.label} · {a.texto}
        </div>
      ))}
    </div>
  );
}

function Piezas() {
  return (
    <div className="ico-pieces">
      <div className="ico-wrap">
        <Button variant="primary" icon="plus">Nueva sesión</Button>
        <Button iconEnd="chevron-down">main</Button>
        <IconButton icon="settings" variant="secondary" aria-label="Ajustes" />
        <Chip icon="branch">feature/vidrio</Chip>
      </div>

      <Tabs defaultSelectedKey="terminal">
        <TabList aria-label="Vistas de la sesión">
          <Tab id="terminal" icon="terminal">Terminal</Tab>
          <Tab id="archivos" icon="folder">Archivos</Tab>
          <Tab id="agente" icon="bot">Agente</Tab>
        </TabList>
        <TabPanel id="terminal">
          <div className="ico-rows">
            <Row icon="folder" meta="3 archivos">Rediseño del color</Row>
            <Row icon="terminal" meta="2 activos">Servicios Docker</Row>
          </div>
        </TabPanel>
        <TabPanel id="archivos">
          <div className="ico-rows">
            <Row icon="file" meta="hoy">tokens.css</Row>
            <Row icon="file" meta="ayer">DESIGN.md</Row>
          </div>
        </TabPanel>
        <TabPanel id="agente">
          <div className="ico-rows">
            <Row icon="bot" meta="12 min">Agente de revisión</Row>
            <Row icon="sparkles" meta="en cola">Resumen de la sesión</Row>
          </div>
        </TabPanel>
      </Tabs>

      <PopoverSurface>
        <Menu aria-label="Acciones de la sesión" items={ACCIONES} />
      </PopoverSurface>

      <Notice tone="warning" title="Rama sin subir">3 commits locales en feature/vidrio.</Notice>
    </div>
  );
}

function Seleccionado() {
  return (
    <Surface plane="raised" radius="group" inset="none" className="ico-narrow">
      <RowList aria-label="Filas con selección" inset="menu" defaultSelectedKeys={['color']} disallowEmptySelection>
        <RowItem id="color" icon="folder">Rediseño del color</RowItem>
        <RowItem id="git" icon="branch">Radar Git</RowItem>
        <RowItem id="docker" icon="terminal">Servicios Docker</RowItem>
      </RowList>
    </Surface>
  );
}

export function IconosContexto() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="ico-alineacion" title="Junto al texto" lede="Cada tamaño con la tipografía que le toca: micro, support y body.">
        <ThemePair>
          <Alineacion />
        </ThemePair>
      </Section>
      <Section id="ico-piezas" title="En las piezas" lede="Botón, botón de icono, chip, pestañas, fila, menú y aviso, con los iconos a su tamaño real.">
        <ThemePair>
          <Piezas />
        </ThemePair>
      </Section>
      <Section id="ico-seleccion" title="Seleccionado" lede="No hay variante rellena gratuita: la fila se marca con relleno de selección y tinta plena, y el icono no cambia.">
        <ThemePair>
          <Seleccionado />
        </ThemePair>
      </Section>
    </div>
  );
}

export function IconosContextoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="ico-lines">
              <div className="ico-line" data-type="micro"><Icon name="branch" size="sm" />feature/vidrio</div>
              <div className="ico-line" data-type="body"><Icon name="folder" size="lg" />Rediseño del color</div>
            </div>
          ),
          texto: 'El tamaño sigue al texto: 14 con micro, 16 con support y 20 con body.',
        },
        {
          ejemplo: <Row icon="branch" defaultSelected>Radar Git</Row>,
          texto: 'Seleccionado: relleno de selección y tinta plena, con el mismo icono.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="ico-line" data-type="micro">
              <Icon name="folder" size="lg" />
              feature/vidrio
            </div>
          ),
          texto: 'Un icono de 20 px junto a texto micro: desbalancea la línea y rompe la alineación.',
        },
        {
          ejemplo: (
            <div className="ico-line" data-type="support">
              <Icon name="folder" />
              <Icon name="chevron-right" className="ico-arrow" />
              <Icon name="inbox" />
              Rediseño del color
            </div>
          ),
          texto: 'Cambiar de icono al seleccionar: el estado se marca con relleno y tinta, no con otro icono.',
        },
      ]}
    />
  );
}

export function IconosContextoTokens() {
  return (
    <TablaTokens
      label="Tokens de icono en contexto"
      filas={[
        ['size-icon-sm', '0.875rem · 14 px', '0.875rem · 14 px', 'Junto a texto micro y en chips.'],
        ['size-icon', '1rem · 16 px', '1rem · 16 px', 'Junto a texto support, en botones y filas.'],
        ['size-icon-lg', '1.25rem · 20 px', '1.25rem · 20 px', 'Junto a texto body y en cabeceras.'],
        ['selection', 'tinta suave', 'tinta suave', 'Relleno de la fila seleccionada.'],
        ['gap-inline', '0.5rem · 8 px', '0.5rem · 8 px', 'Separación entre icono y texto.'],
      ]}
    />
  );
}

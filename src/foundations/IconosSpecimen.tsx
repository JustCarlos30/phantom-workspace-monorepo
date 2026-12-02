import { useState } from 'react';
import type { ComponentProps } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon, AiBrain01Icon, Alert02Icon, Archive01Icon, ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon,
  ArrowUp01Icon, Attachment01Icon, BotIcon, BrowserIcon, Bug01Icon, Cancel01Icon, CancelCircleIcon,
  CheckListIcon, CheckmarkCircle02Icon, Clock01Icon, CodeIcon, CommandIcon, ComputerTerminal01Icon,
  Copy01Icon, CpuIcon, DatabaseIcon, Delete02Icon, Download01Icon, Edit02Icon, File01Icon, FilterIcon,
  Folder01Icon, FolderOpenIcon, GitBranchIcon, GitCommitIcon, GitMergeIcon, GitPullRequestIcon, Globe02Icon,
  GridViewIcon, HelpCircleIcon, Home01Icon, Image01Icon, InformationCircleIcon, Key01Icon, KeyboardIcon,
  Link01Icon, LockIcon, MagicWand01Icon, MaximizeScreenIcon, Menu01Icon, Message01Icon, Mic01Icon,
  MinimizeScreenIcon, Moon01Icon, MoreHorizontalIcon, MoreVerticalIcon, Notification01Icon, PauseIcon,
  PinIcon, PlayIcon, PlugIcon, Redo02Icon, Refresh01Icon, Remove01Icon, Search01Icon, SentIcon,
  Settings01Icon, SidebarLeftIcon, SidebarRightIcon, SourceCodeIcon, SparklesIcon, StarIcon, StopIcon,
  Sun01Icon, Task01Icon, Tick02Icon, Undo02Icon, Upload01Icon, UserIcon, ViewIcon, ViewOffIcon, ZapIcon,
} from '@hugeicons/core-free-icons';
import { DemoButton, DemoChip, DemoIconButton, DemoRow, DemoToast, Icon } from './FoundationKit';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { Segmented } from './ColorSpecimen';
import './specimen.css';
import './iconos.specimen.css';

/* ---------- Catálogo ---------- */

type HgIcon = ComponentProps<typeof HugeiconsIcon>['icon'];

const GROUPS: { title: string; items: [HgIcon, string][] }[] = [
  {
    title: 'Navegación y archivos',
    items: [
      [Folder01Icon, 'Carpeta'], [FolderOpenIcon, 'Carpeta abierta'], [File01Icon, 'Archivo'], [Home01Icon, 'Inicio'],
      [Link01Icon, 'Enlace'], [Globe02Icon, 'Web'], [BrowserIcon, 'Navegador'], [Archive01Icon, 'Archivar'],
      [ArrowUp01Icon, 'Flecha arriba'], [ArrowDown01Icon, 'Flecha abajo'], [ArrowLeft01Icon, 'Flecha izquierda'],
      [ArrowRight01Icon, 'Flecha derecha'], [SidebarLeftIcon, 'Barra lateral izquierda'],
      [SidebarRightIcon, 'Barra lateral derecha'], [Menu01Icon, 'Menú'], [GridViewIcon, 'Cuadrícula'], [PinIcon, 'Fijar'],
    ],
  },
  {
    title: 'Git y código',
    items: [
      [GitBranchIcon, 'Rama'], [GitCommitIcon, 'Commit'], [GitMergeIcon, 'Fusión'], [GitPullRequestIcon, 'Pull request'],
      [CodeIcon, 'Código'], [SourceCodeIcon, 'Código fuente'], [ComputerTerminal01Icon, 'Terminal'], [Bug01Icon, 'Error'],
      [DatabaseIcon, 'Base de datos'], [CpuIcon, 'Procesador'], [KeyboardIcon, 'Teclado'], [CommandIcon, 'Comando'],
      [PlugIcon, 'Conexión'],
    ],
  },
  {
    title: 'Sesiones y agentes',
    items: [
      [BotIcon, 'Agente'], [SparklesIcon, 'Destellos'], [AiBrain01Icon, 'Razonamiento'], [MagicWand01Icon, 'Varita'],
      [Task01Icon, 'Tarea'], [CheckListIcon, 'Lista de tareas'], [PlayIcon, 'Reproducir'], [PauseIcon, 'Pausa'],
      [StopIcon, 'Detener'], [Message01Icon, 'Mensaje'], [SentIcon, 'Enviar'], [Mic01Icon, 'Micrófono'],
      [Clock01Icon, 'Reloj'], [ZapIcon, 'Rayo'],
    ],
  },
  {
    title: 'Acciones',
    items: [
      [Add01Icon, 'Añadir'], [Remove01Icon, 'Quitar'], [Cancel01Icon, 'Cerrar'], [Copy01Icon, 'Copiar'],
      [Delete02Icon, 'Papelera'], [Edit02Icon, 'Editar'], [Download01Icon, 'Descargar'], [Upload01Icon, 'Subir'],
      [Refresh01Icon, 'Actualizar'], [Undo02Icon, 'Deshacer'], [Redo02Icon, 'Rehacer'], [Search01Icon, 'Buscar'],
      [FilterIcon, 'Filtrar'], [Attachment01Icon, 'Adjuntar'], [Image01Icon, 'Imagen'],
    ],
  },
  {
    title: 'Estado y avisos',
    items: [
      [Tick02Icon, 'Confirmar'], [CheckmarkCircle02Icon, 'Correcto'], [CancelCircleIcon, 'Fallo'], [Alert02Icon, 'Aviso'],
      [InformationCircleIcon, 'Información'], [HelpCircleIcon, 'Ayuda'], [Notification01Icon, 'Notificaciones'],
      [LockIcon, 'Candado'], [Key01Icon, 'Llave'], [ViewIcon, 'Mostrar'], [ViewOffIcon, 'Ocultar'], [StarIcon, 'Favorito'],
    ],
  },
  {
    title: 'Interfaz',
    items: [
      [Settings01Icon, 'Ajustes'], [MoreHorizontalIcon, 'Más opciones'], [MoreVerticalIcon, 'Más opciones (vertical)'],
      [UserIcon, 'Usuario'], [Sun01Icon, 'Tema claro'], [Moon01Icon, 'Tema oscuro'],
      [MaximizeScreenIcon, 'Maximizar'], [MinimizeScreenIcon, 'Minimizar'],
    ],
  },
];

type IconSize = 'sm' | 'md' | 'lg';
const PX: Record<IconSize, number> = { sm: 14, md: 16, lg: 20 };
const SIZE_OPTIONS: { value: IconSize; label: string }[] = [
  { value: 'sm', label: '14' }, { value: 'md', label: '16' }, { value: 'lg', label: '20' },
];

function Glyph({ icon, px }: { icon: HgIcon; px: number }) {
  return (
    <span className="ico-box">
      <HugeiconsIcon icon={icon} size={px} strokeWidth={1.5} color="currentColor" aria-hidden />
    </span>
  );
}

function Catalogo({ px }: { px: number }) {
  return (
    <div className="ico-catalog">
      {GROUPS.map((g) => (
        <div key={g.title} className="ico-group">
          <h3 className="ico-group-title">{g.title}</h3>
          <ul className="ico-grid" aria-label={g.title}>
            {g.items.map(([icon, name]) => (
              <li key={name} className="ico-cell">
                <Glyph icon={icon} px={px} />
                <span className="ico-cell-name">{name}</span>
              </li>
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
      <div className="spec-controls">
        <Segmented label="Tamaño (px)" options={SIZE_OPTIONS} value={size} onChange={setSize} />
      </div>
      <Section id="ico-catalogo" title="Los iconos de Phantom" lede="Una sola familia, agrupada por uso; el nombre humano va debajo de cada icono.">
        <ThemePair>
          <Catalogo px={PX[size]} />
        </ThemePair>
      </Section>
    </div>
  );
}

/** Glifo relleno que no es de la familia: el caso a evitar. */
function GlyphRelleno() {
  return (
    <svg className="ico-glyph-solid" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.5 3.5A1.5 1.5 0 0 1 3 2h3l1.5 2H13a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5Z" />
    </svg>
  );
}

export function IconosFamiliaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="ico-wrap">
              <Glyph icon={Folder01Icon} px={20} />
              <Glyph icon={GitBranchIcon} px={20} />
              <Glyph icon={ComputerTerminal01Icon} px={20} />
              <Glyph icon={BotIcon} px={20} />
            </div>
          ),
          texto: 'Una sola familia, Hugeicons de trazo redondeado, con el mismo trazo 1.5 en todos.',
        },
        {
          ejemplo: (
            <div className="ico-demo">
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
              <Glyph icon={Search01Icon} px={20} />
              <GlyphRelleno />
              <Glyph icon={Settings01Icon} px={20} />
            </div>
          ),
          texto: 'Mezclar con otra familia: un glifo relleno junto a iconos de línea rompe el conjunto.',
        },
        {
          ejemplo: (
            <div className="ico-wrap">
              <HugeiconsIcon icon={Folder01Icon} size={20} strokeWidth={1} color="currentColor" aria-hidden />
              <HugeiconsIcon icon={GitBranchIcon} size={20} strokeWidth={2.5} color="currentColor" aria-hidden />
              <HugeiconsIcon icon={BotIcon} size={20} strokeWidth={1.5} color="currentColor" aria-hidden />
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
    <div className="ico-demo">
      <div className="ico-wrap">
        <DemoButton variant="primary" icon="plus">Nueva sesión</DemoButton>
        <DemoIconButton icon="settings" aria-label="Ajustes" />
        <DemoChip><Icon name="branch" size="sm" />feature/vidrio</DemoChip>
      </div>
      <div className="ico-list" role="group" aria-label="Filas">
        <DemoRow icon="folder" meta="3 archivos">Rediseño del color</DemoRow>
        <DemoRow icon="terminal" meta="2 activos">Servicios Docker</DemoRow>
      </div>
      <DemoToast tone="warning" title="Rama sin subir">3 commits locales en feature/vidrio.</DemoToast>
    </div>
  );
}

function Seleccionado() {
  const [marcada, setMarcada] = useState('color');
  return (
    <div className="ico-list" role="group" aria-label="Filas con selección">
      {([['color', 'folder', 'Rediseño del color'], ['git', 'branch', 'Radar Git'], ['docker', 'terminal', 'Servicios Docker']] as const).map(
        ([id, icon, label]) => (
          <DemoRow key={id} icon={icon} isSelected={marcada === id} onChange={() => setMarcada(id)}>
            {label}
          </DemoRow>
        ),
      )}
    </div>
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
      <Section id="ico-piezas" title="En las piezas" lede="Botón, botón de icono, chip, fila y aviso, con los iconos a su tamaño real.">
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
          ejemplo: (
            <div className="ico-demo">
              <DemoRow icon="branch" isSelected>Radar Git</DemoRow>
            </div>
          ),
          texto: 'Seleccionado: relleno de selección y tinta plena, con el mismo icono.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="ico-line" data-type="micro">
              <Glyph icon={Folder01Icon} px={20} />
              feature/vidrio
            </div>
          ),
          texto: 'Un icono de 20 px junto a texto micro: desbalancea la línea y rompe la alineación.',
        },
        {
          ejemplo: (
            <div className="ico-line" data-type="support">
              <Glyph icon={Folder01Icon} px={16} />
              <span className="ico-arrow"><Glyph icon={ArrowRight01Icon} px={16} /></span>
              <Glyph icon={FolderOpenIcon} px={16} />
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


import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { ToggleButton } from 'react-aria-components';
import {
  Bell as LuBell, Bot as LuBot, Check as LuCheck, ChevronDown as LuChevronDown, ChevronRight as LuChevronRight,
  Copy as LuCopy, Download as LuDownload, Ellipsis as LuEllipsis, File as LuFile, Folder as LuFolder,
  GitBranch as LuGitBranch, Info as LuInfo, Lock as LuLock, PanelLeft as LuPanelLeft, Pause as LuPause,
  Play as LuPlay, Plus as LuPlus, Search as LuSearch, Settings as LuSettings, Sparkles as LuSparkles,
  Square as LuSquare, Terminal as LuTerminal, Trash2 as LuTrash2, TriangleAlert as LuTriangleAlert,
  User as LuUser, X as LuX,
} from 'lucide-react';
import {
  Bell as PhBell, CaretDown as PhCaretDown, CaretRight as PhCaretRight, Check as PhCheck, Copy as PhCopy,
  DotsThree as PhDotsThree, DownloadSimple as PhDownloadSimple, File as PhFile, Folder as PhFolder,
  Gear as PhGear, GitBranch as PhGitBranch, Info as PhInfo, Lock as PhLock, MagnifyingGlass as PhMagnifyingGlass,
  Pause as PhPause, Play as PhPlay, Plus as PhPlus, Robot as PhRobot, SidebarSimple as PhSidebarSimple,
  Sparkle as PhSparkle, Stop as PhStop, Terminal as PhTerminal, Trash as PhTrash, User as PhUser,
  Warning as PhWarning, X as PhX,
} from '@phosphor-icons/react';
import {
  IconAlertTriangle, IconBell, IconCheck, IconChevronDown, IconChevronRight, IconCopy, IconDots,
  IconDownload, IconFile, IconFolder, IconGitBranch, IconInfoCircle, IconLayoutSidebar, IconLock,
  IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconPlus, IconRobot, IconSearch, IconSettings,
  IconSparkles, IconTerminal2, IconTrash, IconUser, IconX,
} from '@tabler/icons-react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon, Alert02Icon, ArrowDown01Icon, ArrowRight01Icon, BotIcon as HgBotIcon, Cancel01Icon,
  ComputerTerminal01Icon, Copy01Icon, Delete02Icon, Download01Icon, File01Icon, Folder01Icon,
  GitBranchIcon as HgGitBranchIcon, InformationCircleIcon, LockIcon as HgLockIcon, MoreHorizontalIcon,
  Notification01Icon, PauseIcon as HgPauseIcon, PlayIcon as HgPlayIcon, Search01Icon, Settings01Icon,
  SidebarLeftIcon, SparklesIcon as HgSparklesIcon, StopIcon as HgStopIcon, Tick02Icon,
  UserIcon as HgUserIcon,
} from '@hugeicons/core-free-icons';
import {
  AddIcon, AltArrowDownIcon, AltArrowRightIcon, BellIcon, BotIcon, CheckIcon, CloseIcon, CodeSquareIcon,
  CopyIcon, DangerTriangleIcon, DownloadMinimalisticIcon, FileIcon, FolderIcon, GitBranchIcon,
  InfoCircleIcon, LockIcon, MagnifierIcon, MenuDotsIcon, PauseIcon, PlayIcon, SettingsIcon,
  SidebarMinimalisticIcon, StarsMinimalisticIcon, StopIcon, TrashBinMinimalisticIcon, UserIcon,
} from '@solar-icons/react/linear';
import {
  AddIcon as SbAddIcon, AltArrowDownIcon as SbAltArrowDownIcon, AltArrowRightIcon as SbAltArrowRightIcon,
  BellIcon as SbBellIcon, BotIcon as SbBotIcon, CheckIcon as SbCheckIcon, CloseIcon as SbCloseIcon,
  CodeSquareIcon as SbCodeSquareIcon, CopyIcon as SbCopyIcon, DangerTriangleIcon as SbDangerTriangleIcon,
  DownloadMinimalisticIcon as SbDownloadMinimalisticIcon, FileIcon as SbFileIcon, FolderIcon as SbFolderIcon,
  GitBranchIcon as SbGitBranchIcon, InfoCircleIcon as SbInfoCircleIcon, LockIcon as SbLockIcon,
  MagnifierIcon as SbMagnifierIcon, MenuDotsIcon as SbMenuDotsIcon, PauseIcon as SbPauseIcon,
  PlayIcon as SbPlayIcon, SettingsIcon as SbSettingsIcon, SidebarMinimalisticIcon as SbSidebarMinimalisticIcon,
  StarsMinimalisticIcon as SbStarsMinimalisticIcon, StopIcon as SbStopIcon,
  TrashBinMinimalisticIcon as SbTrashBinMinimalisticIcon, UserIcon as SbUserIcon,
} from '@solar-icons/react/bold';
import { DemoButton, DemoPanel } from './FoundationKit';
import { Section, TablaTokens } from './ColorKit';
import { Segmented, THEME_OPTIONS } from './ColorSpecimen';
import type { Theme } from './ColorSpecimen';
import './iconos.specimen.css';

/* ---------- Conceptos ---------- */

type Concept =
  | 'folder' | 'file' | 'terminal' | 'branch' | 'play' | 'stop' | 'search' | 'settings' | 'plus'
  | 'close' | 'chevronDown' | 'chevronRight' | 'check' | 'warning' | 'agent' | 'sparkles' | 'sidebar'
  | 'copy' | 'trash' | 'bell' | 'user' | 'lock' | 'download' | 'more' | 'info' | 'pause';

const CONCEPTS: [Concept, string][] = [
  ['folder', 'Carpeta'], ['file', 'Archivo'], ['terminal', 'Terminal'], ['branch', 'Rama git'],
  ['play', 'Reproducir'], ['stop', 'Detener'], ['search', 'Buscar'], ['settings', 'Ajustes'],
  ['plus', 'Añadir'], ['close', 'Cerrar'], ['chevronDown', 'Chevron abajo'], ['chevronRight', 'Chevron derecha'],
  ['check', 'Confirmar'], ['warning', 'Aviso'], ['agent', 'Agente'], ['sparkles', 'Destellos'],
  ['sidebar', 'Barra lateral'], ['copy', 'Copiar'], ['trash', 'Papelera'], ['bell', 'Notificaciones'],
  ['user', 'Usuario'], ['lock', 'Candado'], ['download', 'Descargar'], ['more', 'Más opciones'],
  ['info', 'Información'], ['pause', 'Pausa'],
];

/* ---------- Controles ---------- */

type IconSize = 'sm' | 'md' | 'lg';
type StrokeKey = '1.25' | '1.5' | '1.75' | '2';
type IconStyle = 'line' | 'fill' | 'duotone';
type Guides = 'off' | 'on';

const PX: Record<IconSize, number> = { sm: 14, md: 16, lg: 20 };

const SIZE_OPTIONS: { value: IconSize; label: string }[] = [
  { value: 'sm', label: '14' }, { value: 'md', label: '16' }, { value: 'lg', label: '20' },
];
const STROKE_OPTIONS: { value: StrokeKey; label: string }[] = [
  { value: '1.25', label: '1.25' }, { value: '1.5', label: '1.5' }, { value: '1.75', label: '1.75' }, { value: '2', label: '2' },
];
const STYLE_OPTIONS: { value: IconStyle; label: string }[] = [
  { value: 'line', label: 'Línea' }, { value: 'fill', label: 'Relleno' }, { value: 'duotone', label: 'Duotono' },
];
const GUIDE_OPTIONS: { value: Guides; label: string }[] = [
  { value: 'off', label: 'Sin guías' }, { value: 'on', label: 'Cajas' },
];

interface View {
  size: IconSize;
  stroke: number;
  style: IconStyle;
}

/* ---------- Familias ---------- */

type Fn<P> = (props: P) => ReactNode;
type PhWeight = 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone';
type HgIcon = ComponentProps<typeof HugeiconsIcon>['icon'];

interface Opts {
  px: number;
  stroke: number;
  style: IconStyle;
}

interface Family {
  id: string;
  name: string;
  fills: boolean;
  duotone: boolean;
  render: (c: Concept, o: Opts) => ReactNode;
  /** Qué se está viendo realmente con los controles actuales. */
  eff: (style: IconStyle, stroke: number) => string;
  ficha: [string, string][];
}

const LU: Record<Concept, Fn<{ size?: number; strokeWidth?: number }>> = {
  folder: LuFolder, file: LuFile, terminal: LuTerminal, branch: LuGitBranch, play: LuPlay, stop: LuSquare,
  search: LuSearch, settings: LuSettings, plus: LuPlus, close: LuX, chevronDown: LuChevronDown,
  chevronRight: LuChevronRight, check: LuCheck, warning: LuTriangleAlert, agent: LuBot, sparkles: LuSparkles,
  sidebar: LuPanelLeft, copy: LuCopy, trash: LuTrash2, bell: LuBell, user: LuUser, lock: LuLock,
  download: LuDownload, more: LuEllipsis, info: LuInfo, pause: LuPause,
};

const PH: Record<Concept, Fn<{ size?: number; weight?: PhWeight }>> = {
  folder: PhFolder, file: PhFile, terminal: PhTerminal, branch: PhGitBranch, play: PhPlay, stop: PhStop,
  search: PhMagnifyingGlass, settings: PhGear, plus: PhPlus, close: PhX, chevronDown: PhCaretDown,
  chevronRight: PhCaretRight, check: PhCheck, warning: PhWarning, agent: PhRobot, sparkles: PhSparkle,
  sidebar: PhSidebarSimple, copy: PhCopy, trash: PhTrash, bell: PhBell, user: PhUser, lock: PhLock,
  download: PhDownloadSimple, more: PhDotsThree, info: PhInfo, pause: PhPause,
};

const TA: Record<Concept, Fn<{ size?: number; stroke?: number }>> = {
  folder: IconFolder, file: IconFile, terminal: IconTerminal2, branch: IconGitBranch, play: IconPlayerPlay,
  stop: IconPlayerStop, search: IconSearch, settings: IconSettings, plus: IconPlus, close: IconX,
  chevronDown: IconChevronDown, chevronRight: IconChevronRight, check: IconCheck, warning: IconAlertTriangle,
  agent: IconRobot, sparkles: IconSparkles, sidebar: IconLayoutSidebar, copy: IconCopy, trash: IconTrash,
  bell: IconBell, user: IconUser, lock: IconLock, download: IconDownload, more: IconDots,
  info: IconInfoCircle, pause: IconPlayerPause,
};

const HG: Record<Concept, HgIcon> = {
  folder: Folder01Icon, file: File01Icon, terminal: ComputerTerminal01Icon, branch: HgGitBranchIcon,
  play: HgPlayIcon, stop: HgStopIcon, search: Search01Icon, settings: Settings01Icon, plus: Add01Icon,
  close: Cancel01Icon, chevronDown: ArrowDown01Icon, chevronRight: ArrowRight01Icon, check: Tick02Icon,
  warning: Alert02Icon, agent: HgBotIcon, sparkles: HgSparklesIcon, sidebar: SidebarLeftIcon, copy: Copy01Icon,
  trash: Delete02Icon, bell: Notification01Icon, user: HgUserIcon, lock: HgLockIcon, download: Download01Icon,
  more: MoreHorizontalIcon, info: InformationCircleIcon, pause: HgPauseIcon,
};

type SoProps = { size?: number; strokeWidth?: number };

const SO_LINE: Record<Concept, Fn<SoProps>> = {
  folder: FolderIcon, file: FileIcon, terminal: CodeSquareIcon, branch: GitBranchIcon, play: PlayIcon,
  stop: StopIcon, search: MagnifierIcon, settings: SettingsIcon, plus: AddIcon, close: CloseIcon,
  chevronDown: AltArrowDownIcon, chevronRight: AltArrowRightIcon, check: CheckIcon, warning: DangerTriangleIcon,
  agent: BotIcon, sparkles: StarsMinimalisticIcon, sidebar: SidebarMinimalisticIcon, copy: CopyIcon,
  trash: TrashBinMinimalisticIcon, bell: BellIcon, user: UserIcon, lock: LockIcon,
  download: DownloadMinimalisticIcon, more: MenuDotsIcon, info: InfoCircleIcon, pause: PauseIcon,
};

const SO_BOLD: Record<Concept, Fn<SoProps>> = {
  folder: SbFolderIcon, file: SbFileIcon, terminal: SbCodeSquareIcon, branch: SbGitBranchIcon, play: SbPlayIcon,
  stop: SbStopIcon, search: SbMagnifierIcon, settings: SbSettingsIcon, plus: SbAddIcon, close: SbCloseIcon,
  chevronDown: SbAltArrowDownIcon, chevronRight: SbAltArrowRightIcon, check: SbCheckIcon,
  warning: SbDangerTriangleIcon, agent: SbBotIcon, sparkles: SbStarsMinimalisticIcon,
  sidebar: SbSidebarMinimalisticIcon, copy: SbCopyIcon, trash: SbTrashBinMinimalisticIcon, bell: SbBellIcon,
  user: SbUserIcon, lock: SbLockIcon, download: SbDownloadMinimalisticIcon, more: SbMenuDotsIcon,
  info: SbInfoCircleIcon, pause: SbPauseIcon,
};

/** Phosphor no tiene trazo continuo: se elige el peso cuyo grosor (en 24 px) queda más cerca. */
function phWeight(stroke: number): PhWeight {
  if (stroke <= 1.25) return 'light';
  if (stroke <= 1.75) return 'regular';
  return 'bold';
}

const lineEff = (style: IconStyle, stroke: number) =>
  style === 'line' ? `Línea · ${stroke}` : `Sin ${style === 'fill' ? 'relleno' : 'duotono'} · línea ${stroke}`;

const FAMILIES: Family[] = [
  {
    id: 'lucide',
    name: 'Lucide',
    fills: false,
    duotone: false,
    render: (c, o) => {
      const I = LU[c];
      return <I size={o.px} strokeWidth={o.stroke} />;
    },
    eff: lineEff,
    ficha: [
      ['Iconos', 'Más de 1 500 (cifra aproximada).'],
      ['Estilos y pesos', 'Solo línea; trazo libre (strokeWidth), 2 por defecto.'],
      ['Licencia', 'ISC.'],
      ['Carácter', 'Geométrico y neutro, esquinas y remates redondeados. Heredero de Feather: limpio pero algo genérico; no se parece a SF Symbols ni a One UI en el peso variable.'],
      ['Riesgo', 'Bajo. Mantenimiento muy activo y buena cobertura de desarrollo (terminal, git-branch, bot). Sin variante rellena para el estado seleccionado.'],
    ],
  },
  {
    id: 'phosphor',
    name: 'Phosphor',
    fills: true,
    duotone: true,
    render: (c, o) => {
      const I = PH[c];
      const weight: PhWeight = o.style === 'fill' ? 'fill' : o.style === 'duotone' ? 'duotone' : phWeight(o.stroke);
      return <I size={o.px} weight={weight} />;
    },
    eff: (style, stroke) =>
      style === 'fill' ? 'Fill' : style === 'duotone' ? 'Duotone' : `Línea · peso ${phWeight(stroke)}`,
    ficha: [
      ['Iconos', 'Unos 1 500 conceptos × 6 pesos (cifra aproximada).'],
      ['Estilos y pesos', 'thin, light, regular, bold, fill y duotone; el trazo es por peso, no continuo (light ≈ 1.1, regular = 1.5, bold ≈ 2.25 en 24 px).'],
      ['Licencia', 'MIT.'],
      ['Carácter', 'Redondeado y amable, formas algo más llenas. La familia con pesos más parecida a la lógica de SF Symbols; el relleno sirve para el estado seleccionado.'],
      ['Riesgo', 'Bajo-medio. Cobertura correcta (terminal, git-branch, robot); el ritmo de lanzamientos es más lento que el de Lucide o Tabler.'],
    ],
  },
  {
    id: 'tabler',
    name: 'Tabler',
    fills: false,
    duotone: false,
    render: (c, o) => {
      const I = TA[c];
      return <I size={o.px} stroke={o.stroke} />;
    },
    eff: lineEff,
    ficha: [
      ['Iconos', 'Más de 5 000 de contorno, más un conjunto relleno aparte (cifra aproximada).'],
      ['Estilos y pesos', 'Contorno con trazo libre (stroke), 2 por defecto. El relleno vive en iconos distintos (Filled), no en una prop.'],
      ['Licencia', 'MIT.'],
      ['Carácter', 'Geométrico y técnico, trazo uniforme con remates redondeados; algo más denso y «de herramienta» que One UI o SF.'],
      ['Riesgo', 'Bajo. Cobertura enorme (terminal, git, robot, agentes) y muy mantenido; al ser tantos iconos, exige disciplina para no mezclar estilos.'],
    ],
  },
  {
    id: 'hugeicons',
    name: 'Hugeicons',
    fills: false,
    duotone: false,
    render: (c, o) => <HugeiconsIcon icon={HG[c]} size={o.px} strokeWidth={o.stroke} />,
    eff: lineEff,
    ficha: [
      ['Iconos', 'Miles en el paquete gratuito (cifra aproximada).'],
      ['Estilos y pesos', 'Free: solo stroke-rounded, trazo libre (strokeWidth), 1.5 por defecto. Los demás estilos son de pago.'],
      ['Licencia', 'MIT para el paquete free; los estilos Pro tienen otra licencia.'],
      ['Carácter', 'Redondeado y ligero, aspecto contemporáneo y suave; el más cercano al trazo fino de One UI entre las líneas puras.'],
      ['Riesgo', 'Medio. Producto comercial con empuje hacia Pro: el free no tiene relleno ni duotono, y los nombres (Folder01Icon…) son menos legibles en el código.'],
    ],
  },
  {
    id: 'solar',
    name: 'Solar',
    fills: true,
    duotone: false,
    render: (c, o) => {
      const I = o.style === 'fill' ? SO_BOLD[c] : SO_LINE[c];
      return <I size={o.px} strokeWidth={o.stroke} />;
    },
    eff: (style, stroke) =>
      style === 'fill' ? 'Bold' : style === 'duotone' ? `Sin duotono · línea ${stroke}` : `Linear · ${stroke}`,
    ficha: [
      ['Iconos', 'Más de 1 000 conceptos × 6 estilos (cifra aproximada).'],
      ['Estilos y pesos', 'Linear, Bold, Broken, Line Duotone, Bold Duotone y Outline; aquí solo se usan Linear y Bold. Comprueba en la rejilla que strokeWidth cambia el trazo.'],
      ['Licencia', 'MIT para el paquete; el set Solar es de 480 Design, CC BY 4.0: exige atribución.'],
      ['Carácter', 'Muy redondeado y suave, curvas generosas; el más cercano a One UI y a los iconos de iOS.'],
      ['Riesgo', 'Medio. Pocos iconos de desarrollo (no hay terminal: se usa CodeSquare), paquete comunitario de mantenimiento irregular y atribución obligatoria.'],
    ],
  },
];

/* ---------- Pieza de icono ---------- */

function Ico({ family, concept, view, filled }: { family: Family; concept: Concept; view: View; filled?: boolean }) {
  const style: IconStyle = filled && family.fills ? 'fill' : view.style;
  return (
    <span className="ico" data-size={view.size} aria-hidden="true">
      {family.render(concept, { px: PX[view.size], stroke: view.stroke, style })}
    </span>
  );
}

/* ---------- (a) Rejilla ---------- */

function Grid({ view }: { view: View }) {
  const [on, setOn] = useState<Concept | null>(null);
  return (
    <>
      <div className="ico-scroll" tabIndex={0} role="region" aria-label="Rejilla comparativa de iconos por familia">
        <table className="ico-table">
          <thead>
            <tr>
              <th scope="col">Concepto</th>
              {FAMILIES.map((f) => (
                <th scope="col" key={f.id}>
                  {f.name}
                  <span className="ico-eff">{f.eff(view.style, view.stroke)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CONCEPTS.map(([c, label]) => (
              <tr key={c} data-on={on === c ? '' : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    className="ico-row-btn"
                    aria-pressed={on === c}
                    onClick={() => setOn(on === c ? null : c)}
                  >
                    {label}
                  </button>
                </th>
                {FAMILIES.map((f) => (
                  <td key={f.id}>
                    <Ico family={f} concept={c} view={view} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ico-note">
        Pulsa un concepto para resaltar su fila. El trazo se aplica a 24 px y escala con el tamaño; Phosphor lo traduce al peso más cercano.
      </p>
    </>
  );
}

/* ---------- (b) Mini-interfaz ---------- */

function MiniUi({ family, view, guides }: { family: Family; view: View; guides: boolean }) {
  const [sel, setSel] = useState<'folder' | 'branch'>('folder');
  const [running, setRunning] = useState(false);
  const [toast, setToast] = useState(true);
  const ico = (concept: Concept, filled?: boolean) => <Ico family={family} concept={concept} view={view} filled={filled} />;

  return (
    <DemoPanel plane="raised" title={family.name} className="ico-card" aria-label={`Interfaz con ${family.name}`}>
      <div className="demo-sidebar ico-side">
        {([['folder', 'phantom-workspace', 'main'], ['branch', 'feature/vidrio', '+3']] as const).map(([id, text, meta]) => (
          <ToggleButton key={id} className="demo-row" isSelected={sel === id} onChange={() => setSel(id)}>
            {ico(id, sel === id)}
            <span className="demo-text">{text}</span>
            <span className="demo-meta">{meta}</span>
          </ToggleButton>
        ))}
      </div>

      <div className="ico-bar" role="group" aria-label="Barra de acciones">
        <DemoButton variant="ghost" data-icon-only="" aria-label={running ? 'Pausar' : 'Reproducir'} onPress={() => setRunning(!running)}>
          {ico(running ? 'pause' : 'play')}
        </DemoButton>
        <DemoButton variant="ghost" data-icon-only="" aria-label="Detener" isDisabled={!running} onPress={() => setRunning(false)}>
          {ico('stop')}
        </DemoButton>
        <DemoButton variant="ghost" data-icon-only="" aria-label="Buscar">{ico('search')}</DemoButton>
        <DemoButton variant="ghost" data-icon-only="" aria-label="Ajustes">{ico('settings')}</DemoButton>
      </div>

      <div className="ico-actions">
        <DemoButton variant="primary">{ico('plus')}Nueva sesión</DemoButton>
        <DemoButton>{ico('agent')}Preguntar al agente</DemoButton>
      </div>

      {toast ? (
        <div role="status" className="demo-toast ico-toast" data-tone="warning">
          {ico('warning')}
          <div className="demo-toast-body">
            <div className="demo-toast-title">Rama sin subir</div>
            <div className="demo-toast-text">3 commits locales en feature/vidrio.</div>
          </div>
          <DemoButton variant="ghost" size="sm" data-icon-only="" aria-label="Cerrar aviso" onPress={() => setToast(false)}>
            {ico('close')}
          </DemoButton>
        </div>
      ) : (
        <DemoButton variant="ghost" size="sm" onPress={() => setToast(true)}>{ico('bell')}Mostrar aviso</DemoButton>
      )}

      <div>
        <span className="ico-cap">Línea base: body y support</span>
        <div className="ico-base" data-guides={guides ? '' : undefined}>
          <p className="ico-line ico-line-body">{ico('check')}<span>Cambios guardados en la rama</span></p>
          <p className="ico-line ico-line-support">{ico('info')}<span>3 archivos modificados · hace 2 min</span></p>
        </div>
      </div>
    </DemoPanel>
  );
}

/* ---------- (c) Fichas ---------- */

function Fichas() {
  return (
    <div className="ico-fichas">
      {FAMILIES.map((f) => (
        <DemoPanel key={f.id} plane="flat" title={f.name} aria-label={`Ficha de ${f.name}`}>
          <dl className="ico-dl">
            {f.ficha.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </DemoPanel>
      ))}
      <p className="ico-note">Cifras aproximadas y carácter son impresión de diseño, no medición: verifícalas en cada paquete antes de decidir.</p>
    </div>
  );
}

/* ---------- Espécimen ---------- */

export function IconosSpecimen() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [size, setSize] = useState<IconSize>('md');
  const [stroke, setStroke] = useState<StrokeKey>('1.5');
  const [style, setStyle] = useState<IconStyle>('line');
  const [guides, setGuides] = useState<Guides>('off');
  const view: View = { size, stroke: Number(stroke), style };

  return (
    <div className="spec spec-root" data-theme={theme}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Tamaño (px)" options={SIZE_OPTIONS} value={size} onChange={setSize} />
        <Segmented label="Trazo" options={STROKE_OPTIONS} value={stroke} onChange={setStroke} />
        <Segmented label="Estilo" options={STYLE_OPTIONS} value={style} onChange={setStyle} />
        <Segmented label="Línea base" options={GUIDE_OPTIONS} value={guides} onChange={setGuides} />
      </div>

      <Section
        id="ico-rejilla"
        title="Rejilla comparativa"
        lede="Los mismos 26 conceptos en cinco familias. Cada columna indica lo que muestra de verdad con los controles actuales."
      >
        <Grid view={view} />
      </Section>

      <Section
        id="ico-contexto"
        title="En contexto"
        lede="La misma interfaz por familia, con las piezas del sistema. La fila seleccionada usa la variante rellena si la familia la tiene; el play alterna con pausa y el aviso se cierra."
      >
        <div className="ico-minis">
          {FAMILIES.map((f) => (
            <MiniUi key={f.id} family={f} view={view} guides={guides === 'on'} />
          ))}
        </div>
      </Section>

      <Section id="ico-fichas" title="Fichas" lede="Qué trae cada familia, con qué licencia y qué riesgo supone.">
        <Fichas />
      </Section>
    </div>
  );
}

export function IconosTokens() {
  return (
    <TablaTokens
      label="Tokens de icono"
      filas={[
        ['size-icon-sm', '0.875rem · 14 px', '0.875rem · 14 px', 'Metadatos, chips y filas densas.'],
        ['size-icon', '1rem · 16 px', '1rem · 16 px', 'Tamaño base: botones, filas y campos.'],
        ['size-icon-lg', '1.25rem · 20 px', '1.25rem · 20 px', 'Cabeceras y estados vacíos.'],
        ['ink-2 · ink', '.45 · .20', '.74 · .96', 'Tinta del icono: hereda currentColor del texto.'],
      ]}
    />
  );
}

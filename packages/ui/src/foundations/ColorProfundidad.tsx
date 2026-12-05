import { useState } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import type { IconName } from '../components/Icon/icons';
import { IconButton } from '../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../components/Menu/Menu';
import { PopoverSurface } from '../components/Popover/Popover.specimen';
import { RowItem, RowList } from '../components/Row/Row';
import { SegmentedControl } from '../components/SegmentedControl/SegmentedControl';
import { Separator } from '../components/Separator/Separator';
import { Status, type StatusKey } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { AmbientSelect, type Ambient } from './ColorAmbiente';
import { Section, TablaTokens, Uso } from './ColorKit';
import { DiffLines, Prompt, ansi } from './ColorTerminal';
import './specimen.css';
import './color-extra.specimen.css';

type Theme = 'dark' | 'light';
type Glass = 'on' | 'off';

const THEME_OPTIONS = [
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
] as const;

const GLASS_OPTIONS = [
  { id: 'on', label: 'Vidrio' },
  { id: 'off', label: 'Opaco' },
] as const;

/* «Navegador» usa `external`: el registro no tiene un icono de navegador. */
const DOCK: [string, IconName][] = [
  ['Terminal', 'terminal'],
  ['Navegador', 'external'],
  ['Nota', 'file'],
  ['Agente', 'bot'],
  ['Más', 'plus'],
];

const SESSIONS: { id: string; name: string; status: StatusKey; time: string }[] = [
  { id: 'color', name: 'Rediseño del color', status: 'working', time: '00:12:40' },
  { id: 'radar', name: 'Radar Git', status: 'attention', time: '00:03:05' },
  { id: 'docker', name: 'Servicios Docker', status: 'error', time: '01:15:59' },
  { id: 'voz', name: 'Dictado por voz', status: 'done', time: '00:00:48' },
];

const CONTEXT: MenuEntry[] = [
  { id: 'copy', label: 'Copiar', icon: 'copy', shortcut: 'Ctrl ⇧ C' },
  { id: 'paste', label: 'Pegar', icon: 'file', shortcut: 'Ctrl ⇧ V' },
  { id: 'sep', separator: true },
  { id: 'split', label: 'Dividir panel', icon: 'sidebar' },
  { id: 'agent', label: 'Enviar al agente', icon: 'bot' },
];

function Terminal() {
  return (
    <Surface radius="group" inset="group">
      <Surface.Header title="Terminal" meta="zsh · 120×32" />
      <Surface className="cx-fill" plane="well" radius="control" inset="group">
        <pre className="cx-term" tabIndex={0} role="region" aria-label="Salida de terminal">
          <Prompt cmd="git status" />
          <span className="cx-line">En la rama feature/vidrio</span>
          <span className="cx-line" style={ansi('green')}>{'  modificado:   src/foundations/tokens.css'}</span>
          <span className="cx-line" style={ansi('red')}>{'  modificado:   src/foundations/specimen.css'}</span>
          <Prompt cmd="npm test" />
          <span className="cx-line"><span style={ansi('green')}>ok  </span> tokens › contraste texto   9 ms</span>
          <span className="cx-line"><span style={ansi('red')}>FAIL</span> vidrio › respaldo opaco  31 ms</span>
          <span className="cx-line" style={ansi('yellow')}>aviso: 2 archivos sin formatear</span>
          <span className="cx-line" style={ansi('cyan')}>listo en 1,84 s</span>
          <Prompt cursor />
        </pre>
      </Surface>
    </Surface>
  );
}

function Sessions() {
  return (
    <Surface radius="group" inset="group">
      <Surface.Header title="Sesiones" meta="4 abiertas" />
      <RowList aria-label="Sesiones" defaultSelectedKeys={['color']}>
        {SESSIONS.map((x) => (
          <RowItem key={x.id} id={x.id} status={x.status} meta={x.time} textValue={x.name}>{x.name}</RowItem>
        ))}
      </RowList>
    </Surface>
  );
}

function Diff() {
  return (
    <Surface radius="group" inset="group">
      <Surface.Header title="Diff" meta="tokens.css +2 −2" />
      <Surface plane="well" radius="control" inset="group">
        <DiffLines />
      </Surface>
    </Surface>
  );
}

function DepthScene() {
  const [zoom, setZoom] = useState(100);
  return (
    <div className="cx-depth">
      <div className="cx-depth-bar">
        <Surface as="header" plane="float" radius="group" inset="group">
          <div className="cx-bar">
            <span className="cx-project">
              <span className="cx-ambient-dot" aria-hidden="true" />
              phantom-workspace
            </span>
            <Chip variant="outline" icon="branch">feature/vidrio</Chip>
            <Status status="working" live role="status">Trabajando · 3 sesiones</Status>
            <div className="cx-bar-end" role="group" aria-label="Zoom del lienzo">
              <IconButton size="sm" icon="minus" aria-label="Alejar" onPress={() => setZoom((z) => Math.max(50, z - 10))} />
              <output className="cx-zoom-value" aria-live="polite">{zoom}%</output>
              <IconButton size="sm" icon="plus" aria-label="Acercar" onPress={() => setZoom((z) => Math.min(200, z + 10))} />
            </div>
          </div>
        </Surface>
      </div>

      <div className="cx-depth-term"><Terminal /></div>
      <div className="cx-depth-sess"><Sessions /></div>
      <div className="cx-depth-diff"><Diff /></div>

      <div className="cx-depth-menu">
        <PopoverSurface>
          <Menu aria-label="Menú contextual de la terminal" items={CONTEXT} />
        </PopoverSurface>
      </div>

      <div className="cx-depth-dock">
        <Surface as="nav" aria-label="Dock" plane="float" radius="group" inset="none">
          <div className="cx-dock">
            {DOCK.map(([label, icon]) => (
              <IconButton key={label} icon={icon} aria-label={label} />
            ))}
            <span className="cx-dock-sep"><Separator orientation="vertical" /></span>
            <Button variant="primary" shape="pill">Nueva sesión</Button>
          </div>
        </Surface>
      </div>
    </div>
  );
}

const PARTS: [string, string, string][] = [
  ['Relleno translúcido', 'glass-bg · glass-tinted-bg', 'Neutro con alfa .34 en oscuro y .46 en claro; teñido, mezcla el ambiente al 15%.'],
  ['Desenfoque + saturación', 'glass-blur · glass-saturate', '32 px y 1,7: el color de debajo se recoge sin leerse.'],
  ['Borde de luz', 'glass-edge · glass-highlight', 'Degradado vertical de 1 px y una línea interior arriba.'],
  ['Sombra', 'glass-shadow', 'Separa la pieza del lienzo; más densa en oscuro.'],
];

const STAGE: [string, string][] = [
  ['bright-green', 'ok   tokens › sys definidos'],
  ['bright-red', 'FAIL vidrio › respaldo opaco'],
  ['bright-blue', 'info 3 sesiones abiertas'],
  ['bright-yellow', 'aviso: 2 archivos sin formatear'],
  ['bright-magenta', '(feature/vidrio)'],
  ['bright-cyan', '~/proyectos/phantom-workspace'],
  ['bright-green', 'ok   tokens › contraste texto'],
  ['bright-red', 'FAIL especimen › 360 px'],
  ['bright-blue', 'info rama al día con origin'],
  ['bright-yellow', 'aviso: rama con 2 commits'],
];

function Anatomy() {
  return (
    <div className="cx-stack cx-stack-group">
      <div className="cx-anatomy-stage">
        <Surface plane="well" radius="group" inset="group" aria-hidden="true">
          <div>
            {STAGE.map(([c, text], i) => (
              <span key={i} className="cx-anatomy-line" style={ansi(c)}>
                <span className="cx-anatomy-text">{text}</span>
                <span className="cx-anatomy-band" style={{ background: `var(--ph-ansi-${c})` }} />
              </span>
            ))}
          </div>
        </Surface>
        <div className="cx-anatomy-pieces">
          <Surface plane="float" radius="group" inset="group">
            <Status status="working">Vidrio</Status>
          </Surface>
          <div className="cx-opaque">
            <Surface plane="float" radius="group" inset="group">
              <Status status="working">Respaldo opaco</Status>
            </Surface>
          </div>
        </div>
      </div>
      <ol className="cx-anatomy-parts" aria-label="Partes del vidrio">
        {PARTS.map(([name, tokens, text], i) => (
          <li key={name}>
            <span className="cx-anatomy-num" aria-hidden="true">{i + 1}</span>
            <strong className="cx-anatomy-name">{name}</strong>
            <span className="cx-note"><code className="spec-token">{tokens}</code> — {text}</span>
          </li>
        ))}
      </ol>
      <p className="spec-lede">
        Sin backdrop-filter, con transparencia reducida o con el vidrio apagado: relleno bg-elevated y borde neutro. Misma forma, mismo radio.
      </p>
    </div>
  );
}

export function ColorProfundidad() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [ambient, setAmbient] = useState<Ambient>('blue');
  const [glass, setGlass] = useState<Glass>('on');

  return (
    <div className={glass === 'off' ? 'spec spec-root cx-opaque' : 'spec spec-root'} data-theme={theme} data-ambient={ambient}>
      <div className="cx-controls">
        <div className="cx-control">
          <span className="cx-control-label" id="spec-p-tema">Tema</span>
          <SegmentedControl size="sm" aria-labelledby="spec-p-tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        </div>
        <AmbientSelect value={ambient} onChange={setAmbient} />
        <div className="cx-control">
          <span className="cx-control-label" id="spec-p-vidrio">Vidrio</span>
          <SegmentedControl size="sm" aria-labelledby="spec-p-vidrio" options={GLASS_OPTIONS} value={glass} onChange={setGlass} />
        </div>
      </div>

      <Section id="spec-p-escena" title="Lienzo con profundidad" lede="Contenido opaco sobre el lienzo; barra, dock y menú flotan en vidrio. Datos sintéticos.">
          <DepthScene />
        </Section>

      <Section id="spec-p-anatomia" title="Anatomía del vidrio" lede="Vidrio y respaldo opaco sobre la misma salida de terminal, el peor caso para el desenfoque.">
          <Anatomy />
        </Section>
    </div>
  );
}

export function ProfundidadUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <Surface as="nav" aria-label="Dock de ejemplo" plane="float" radius="group" inset="none">
              <div className="cx-dock">
                <IconButton icon="terminal" aria-label="Terminal" />
                <IconButton icon="file" aria-label="Nota" />
              </div>
            </Surface>
          ),
          texto: 'Dock, barra superior, menús y popovers: lo que flota sobre el lienzo va en vidrio.',
        },
        {
          ejemplo: (
            <Surface className="cx-fill" radius="group" inset="group">
              <Surface.Header title="Terminal" meta="zsh" />
              <Surface plane="well" radius="control" inset="group">
                <pre className="cx-term"><span className="cx-line">$ npm test</span></pre>
              </Surface>
            </Surface>
          ),
          texto: 'La terminal es contenido: panel opaco con terminal-bg.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <Surface className="cx-fill" plane="float" radius="group" inset="group">
              <Surface.Header title="Diff" meta="+2 −2" />
              <pre className="cx-term"><span style={{ color: 'var(--ph-diff-add)' }}>+ --ph-focus: var(--ph-tint);</span></pre>
            </Surface>
          ),
          texto: 'Diff, código o listas en vidrio: el contenido compite con lo que hay detrás.',
        },
        {
          ejemplo: (
            <Surface as="header" plane="float" radius="group" inset="group">
              <Chip variant="glass" status="working">Trabajando</Chip>
            </Surface>
          ),
          texto: 'Vidrio dentro de vidrio: el desenfoque anidado no se ve. Dentro de una barra, relleno simple.',
        },
      ]}
    />
  );
}

export function ProfundidadTokens() {
  return (
    <TablaTokens
      label="Tokens de vidrio"
      filas={[
        ['glass-bg', 'blanco / .46', '.24 .006 265 / .34', 'Relleno del vidrio neutro.'],
        ['glass-tinted-bg', 'ambient 15% + glass-bg', 'ambient 15% + glass-bg', 'Vidrio que recoge el color del proyecto.'],
        ['glass-blur', '32px', '32px', 'Desenfoque de lo que queda detrás.'],
        ['glass-saturate', '1,7', '1,7', 'Aviva el color recogido.'],
        ['glass-edge', 'blanco .9 → negro .08', 'blanco .24 → .06', 'Borde de luz de 1 px.'],
        ['glass-highlight', 'blanco / .7 interior', 'blanco / .14 interior', 'Línea de luz superior.'],
        ['glass-shadow', 'negro / .14 · 36 px', 'negro / .38 · 36 px', 'Separa la pieza del lienzo.'],
      ]}
    />
  );
}

import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Section, TablaTokens, TokenName, Uso } from './ColorKit';
import { Segmented, THEME_OPTIONS } from './ColorSpecimen';
import type { Theme } from './ColorSpecimen';
import { DemoButton, DemoChip, DemoField, DemoMenu, DemoPanel, DemoRow, DemoSelect, DemoStatus, Icon } from './FoundationKit';
import './specimen.css';
import './forma.specimen.css';

/** Radio de ventana en px: debe coincidir con --ph-radius-window (1.375rem). */
const OUTER = 22;

const padStyle = (px: number) => ({ '--forma-pad': `${px}px` }) as CSSProperties;

function Meta({ token, px, use }: { token: string; px: string; use: string }) {
  return (
    <div className="forma-meta">
      <TokenName name={token} />
      <span>{px} · {use}</span>
    </div>
  );
}

function Level({ children, token, px, use }: { children: ReactNode; token: string; px: string; use: string }) {
  return (
    <li>
      <div className="forma-piece">{children}</div>
      <Meta token={token} px={px} use={use} />
    </li>
  );
}

function Scale() {
  return (
    <ul className="forma-scale" aria-label="Escala de radios">
      <Level token="radius-mark" px="6 px" use="marcas: filas de barra lateral, iconos">
        <div className="forma-narrow">
          <DemoRow className="forma-mark-row" icon="branch" meta="main">feature/vidrio</DemoRow>
        </div>
      </Level>
      <Level token="radius-control" px="10 px" use="botones, campos y selectores">
        <DemoButton variant="primary" icon="play">Retomar</DemoButton>
        <DemoButton>Pausar</DemoButton>
      </Level>
      <Level token="radius-group" px="14 px" use="grupos: menús, avisos, listas">
        <div className="forma-menu">
          <DemoMenu
            aria-label="Menú de ejemplo"
            items={[
              { id: 'ren', label: 'Renombrar', icon: 'file' },
              { id: 'dup', label: 'Duplicar', icon: 'plus', selected: true },
            ]}
          />
        </div>
      </Level>
      <Level token="radius-panel" px="18 px" use="paneles de contenido">
        <DemoPanel title="Sesiones" style={{ width: '100%', maxWidth: '16rem' }}>
          <DemoStatus status="working" />
        </DemoPanel>
      </Level>
      <Level token="radius-window" px="22 px" use="la ventana y sus diálogos">
        <div className="forma-window" role="group" aria-label="Ventana de ejemplo">
          <div className="forma-window-bar">
            <span className="forma-window-dot" aria-hidden="true" />
            <span className="forma-window-dot" aria-hidden="true" />
            <span className="forma-window-dot" aria-hidden="true" />
            <span className="forma-window-title">phantom-workspace</span>
          </div>
          <DemoStatus status="done" />
        </div>
      </Level>
      <Level token="radius-pill" px="9999 px" use="chips y etiquetas: extremos totalmente redondos">
        <DemoChip dot="working">Trabajando</DemoChip>
        <DemoChip>main</DemoChip>
      </Level>
    </ul>
  );
}

function Concentric() {
  const [pad, setPad] = useState(8);
  const inner = Math.max(0, OUTER - pad);
  return (
    <div>
      <div className="forma-slider">
        <div className="forma-slider-head">
          <label htmlFor="forma-pad">Relleno entre el borde y la pieza interior</label>
          <output htmlFor="forma-pad" className="spec-mono">{pad} px</output>
        </div>
        <input
          id="forma-pad"
          type="range"
          min={0}
          max={20}
          step={2}
          value={pad}
          onChange={(e) => setPad(Number(e.currentTarget.value))}
          aria-valuetext={`${pad} píxeles`}
        />
      </div>
      <div className="forma-cases">
        <div className="forma-case" style={padStyle(pad)}>
          <h3 className="forma-case-title">Concéntrico</h3>
          <div className="forma-outer">
            <div className="forma-inner">interior = {OUTER} − {pad} = {inner} px</div>
          </div>
          <p className="forma-case-note">Las esquinas son paralelas: el espacio entre curvas es constante.</p>
        </div>
        <div className="forma-case" data-bad="" style={padStyle(pad)}>
          <h3 className="forma-case-title">Mismo radio dentro y fuera</h3>
          <div className="forma-outer">
            <div className="forma-inner">interior = {OUTER} px</div>
          </div>
          <p className="forma-case-note">Las esquinas se separan: el espacio se abulta donde las curvas se alejan.</p>
        </div>
      </div>
    </div>
  );
}

function Nesting() {
  return (
    <>
      <div className="forma-nest" role="group" aria-label="Ventana">
        <span className="forma-tag">Ventana · 22</span>
        <div className="forma-nest-panel" role="group" aria-label="Panel">
          <span className="forma-tag">Panel · 18</span>
          <div className="forma-nest-group" role="group" aria-label="Grupo">
            <span className="forma-tag">Grupo · 14</span>
            <DemoButton size="lg">
              <span className="forma-tile" aria-hidden="true"><Icon name="sparkles" size="sm" /></span>
              Control · 10 con marca · 6
            </DemoButton>
          </div>
        </div>
      </div>
      <ul className="forma-math" aria-label="Aritmética de la anidación">
        <li>22 − 4 = 18</li>
        <li>18 − 4 = 14</li>
        <li>14 − 4 = 10</li>
        <li>10 − 4 = 6</li>
      </ul>
    </>
  );
}

function Borders() {
  return (
    <div className="forma-borders">
      <div className="forma-border-col">
        <TokenName name="border" />
        <ul className="forma-list" aria-label="Filas separadas por border">
          <li><Icon name="folder" /><span className="demo-text">Rediseño del color</span></li>
          <li><Icon name="folder" /><span className="demo-text">Radar Git</span></li>
          <li><Icon name="folder" /><span className="demo-text">Dictado por voz</span></li>
        </ul>
        <DemoField label="Campo en reposo" placeholder="Nombre de la sesión" />
        <p className="forma-border-note">Hairline: el contorno de lo que está en reposo y la línea entre filas del mismo grupo.</p>
      </div>
      <div className="forma-border-col">
        <TokenName name="border-strong" />
        <ul className="forma-list" aria-label="Grupos separados por border-strong">
          <li><Icon name="folder" /><span className="demo-text">Proyectos</span></li>
          <li><Icon name="folder" /><span className="demo-text">phantom-workspace</span></li>
          <li data-strong=""><Icon name="bot" /><span className="demo-text">Sesiones</span></li>
          <li><Icon name="bot" /><span className="demo-text">Radar Git</span></li>
        </ul>
        <DemoSelect
          label="Selector abierto o con el cursor encima"
          options={[
            { id: 'main', label: 'main', icon: 'branch' },
            { id: 'vidrio', label: 'feature/vidrio', icon: 'branch' },
          ]}
          defaultSelectedKey="main"
        />
        <p className="forma-border-note">Más marcado: separa un grupo de otro y señala hover y selector abierto. Pasa el cursor o pulsa el selector.</p>
      </div>
    </div>
  );
}

export function FormaSpecimen() {
  const [theme, setTheme] = useState<Theme>('dark');
  return (
    <div className="spec spec-root" data-theme={theme}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <Section id="spec-forma-escala" title="Escala de radios" lede="Seis niveles, una pieza real en cada uno. Cuanto más grande el contenedor, mayor el radio.">
        <Scale />
      </Section>

      <Section id="spec-forma-concentrico" title="Radio concéntrico" lede="Mueve el relleno: el radio interior es el exterior menos el relleno.">
        <Concentric />
      </Section>

      <Section id="spec-forma-anidacion" title="Anidación completa" lede="Ventana, panel, grupo, control y marca con un relleno de 4 px: cada nivel cae justo en el siguiente token.">
        <Nesting />
      </Section>

      <Section id="spec-forma-bordes" title="Bordes" lede="Dos grosores de línea fina; la profundidad la dan el tono y la sombra, no el grosor.">
        <Borders />
      </Section>
    </div>
  );
}

export function FormaUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: (
            <div className="forma-ex">
              <DemoButton variant="primary">Retomar</DemoButton>
              <DemoChip dot="working">Trabajando</DemoChip>
            </div>
          ),
          texto: 'Cada pieza con el radio de su nivel: botón en control, etiqueta en píldora.',
        },
        {
          ejemplo: (
            <div className="forma-ex-group">
              <div className="forma-ex-ctl">Renombrar sesión</div>
            </div>
          ),
          texto: 'Concéntrico: grupo de 14, relleno de 4 y control de 10.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="forma-ex" style={{ borderRadius: 15 }}>
              <DemoButton variant="primary" style={{ borderRadius: 9 }}>Retomar</DemoButton>
              <DemoButton style={{ borderRadius: 15 }}>Pausar</DemoButton>
            </div>
          ),
          texto: 'Radios inventados (9 y 15 px): si no está en la escala, no existe.',
        },
        {
          ejemplo: (
            <div className="forma-ex-mix">
              <div>Renombrar sesión</div>
            </div>
          ),
          texto: 'Mezclar niveles: un interior con radio de panel dentro de un control se abulta en las esquinas.',
        },
      ]}
    />
  );
}

export function FormaTokens() {
  return (
    <TablaTokens
      label="Tokens de forma"
      filas={[
        ['radius-mark', '6 px', '6 px', 'Marcas e indicadores pequeños.'],
        ['radius-control', '10 px', '10 px', 'Botones, campos y selectores.'],
        ['radius-group', '14 px', '14 px', 'Grupos, menús y avisos.'],
        ['radius-panel', '18 px', '18 px', 'Paneles de contenido.'],
        ['radius-window', '22 px', '22 px', 'La ventana y los diálogos.'],
        ['radius-pill', '9999 px', '9999 px', 'Chips y etiquetas.'],
        ['border', 'negro / .10', 'blanco / .10', 'Contorno en reposo y línea entre filas.'],
        ['border-strong', 'negro / .20', 'blanco / .18', 'Separa grupos; hover y selector abierto.'],
      ]}
    />
  );
}

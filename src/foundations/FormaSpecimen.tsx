import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { DemoButton, DemoChip, DemoField, DemoMenu, DemoPanel, DemoSelect, Icon } from './FoundationKit';
import './specimen.css';
import './forma.specimen.css';

/** Radio de ventana en px: debe coincidir con --ph-radius-window (1.375rem). */
const OUTER = 22;

const padStyle = (px: number) => ({ '--forma-pad': `${px}px` }) as CSSProperties;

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
        <span className="forma-tile" aria-hidden="true"><Icon name="sparkles" size="sm" /></span>
      </Level>
      <Level name="Control" px="10 px">
        <DemoButton variant="primary" icon="play">Retomar</DemoButton>
      </Level>
      <Level name="Grupo" px="14 px">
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
      <Level name="Panel" px="18 px">
        <DemoPanel title="Sesiones" className="forma-panel">
          <DemoChip dot="working">Trabajando</DemoChip>
        </DemoPanel>
      </Level>
      <Level name="Ventana" px="22 px">
        <div className="forma-window" role="group" aria-label="Ventana de ejemplo">
          <div className="forma-window-bar">
            <span className="forma-window-dots" aria-hidden="true">
              <span className="forma-window-dot" />
              <span className="forma-window-dot" />
              <span className="forma-window-dot" />
            </span>
            <span className="forma-window-title">Phantom</span>
          </div>
          <div className="forma-window-body">
            <div className="forma-window-row">
              <Icon name="folder" />
              <span className="demo-text">Rediseño del color</span>
            </div>
          </div>
        </div>
      </Level>
      <Level name="Píldora" px="Totalmente redonda">
        <DemoChip dot="working">Trabajando</DemoChip>
      </Level>
    </ul>
  );
}

export function FormaRadios() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-radios-niveles" title="Los seis niveles" lede="Cuanto más grande el contenedor, mayor el radio.">
        <ThemePair>
          <Scale />
        </ThemePair>
      </Section>
    </div>
  );
}

export function RadiosUso() {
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
          texto: 'Un control dentro de un grupo usa el radio del control, no el del grupo.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="forma-ex">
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
        <strong>Concéntrico</strong>
        <div className="forma-outer">
          <div className="forma-inner">{inner} px</div>
        </div>
      </div>
      <div className="forma-case" data-bad="">
        <strong>Mismo radio</strong>
        <div className="forma-outer">
          <div className="forma-inner">{OUTER} px</div>
        </div>
      </div>
    </div>
  );
}

function Nesting() {
  return (
    <div className="forma-nest" role="group" aria-label="Ventana">
      <span className="forma-tag">Ventana · 22 px</span>
      <div className="forma-nest-panel" role="group" aria-label="Panel">
        <span className="forma-tag">Panel · 18 px</span>
        <div className="forma-nest-group" role="group" aria-label="Grupo">
          <span className="forma-tag">Grupo · 14 px</span>
          <div className="forma-nest-control">
            <span className="forma-tile" aria-hidden="true"><Icon name="sparkles" size="sm" /></span>
            Control · 10 px
          </div>
          <span className="forma-tag">Marca · 6 px</span>
        </div>
      </div>
    </div>
  );
}

export function FormaConcentrico() {
  const [pad, setPad] = useState(8);
  return (
    <div className="spec spec-root" data-theme="dark">
      <Section id="spec-conc-relleno" title="Concéntrico frente a mismo radio" lede="Mueve el relleno: con el radio concéntrico las esquinas siguen paralelas.">
        <div className="forma-slider">
          <div className="forma-slider-head">
            <label htmlFor="forma-pad">Relleno</label>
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
        <ThemePair>
          <Cases pad={pad} />
        </ThemePair>
      </Section>

      <Section id="spec-conc-anidacion" title="Anidación" lede="Ventana, panel, grupo, control y marca: cada nivel cae en el siguiente.">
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
          ejemplo: (
            <div className="forma-ex-group">
              <div className="forma-ex-ctl">Renombrar sesión</div>
            </div>
          ),
          texto: 'Grupo de 14, relleno de 4 y control de 10: las esquinas quedan paralelas.',
        },
        {
          ejemplo: (
            <div className="forma-ex">
              <span className="forma-tile" aria-hidden="true"><Icon name="sparkles" size="sm" /></span>
              <DemoChip>Marca dentro del control</DemoChip>
            </div>
          ),
          texto: 'Cada nivel baja un escalón de la escala al anidarse.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="forma-ex-mix">
              <div>Renombrar sesión</div>
            </div>
          ),
          texto: 'Mismo radio o mayor dentro: la esquina se abulta donde las curvas se alejan.',
        },
        {
          ejemplo: (
            <div className="forma-ex-group">
              <div className="forma-ex-ctl" style={{ borderRadius: 0 }}>Renombrar sesión</div>
            </div>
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
        <strong>Borde fino</strong>
        <ul className="forma-list" aria-label="Lista con borde fino">
          <li><Icon name="folder" /><span className="demo-text">Rediseño del color</span></li>
          <li><Icon name="folder" /><span className="demo-text">Radar Git</span></li>
        </ul>
        <DemoField label="Campo" placeholder="Nombre de la sesión" />
      </div>
      <div className="forma-border-col" data-strong="">
        <strong>Borde fuerte</strong>
        <ul className="forma-list" aria-label="Lista con borde fuerte">
          <li><Icon name="folder" /><span className="demo-text">Rediseño del color</span></li>
          <li><Icon name="folder" /><span className="demo-text">Radar Git</span></li>
        </ul>
        <DemoField label="Campo" placeholder="Nombre de la sesión" />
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
          ejemplo: <div className="forma-border-col"><DemoField label="Campo" placeholder="Nombre de la sesión" /></div>,
          texto: 'Campo en reposo con borde fino: contorna sin pesar.',
        },
        {
          ejemplo: (
            <div className="forma-border-col" data-strong="">
              <DemoSelect
                aria-label="Rama"
                options={[{ id: 'main', label: 'main', icon: 'branch' }]}
                defaultSelectedKey="main"
              />
            </div>
          ),
          texto: 'El borde fuerte aparece con el cursor encima o con el selector abierto.',
        },
      ]}
      no={[
        {
          ejemplo: (
            <div className="forma-border-col" data-strong="">
              <ul className="forma-list" aria-label="Lista con borde fuerte en todas las filas">
                <li><Icon name="folder" /><span className="demo-text">Radar Git</span></li>
                <li><Icon name="folder" /><span className="demo-text">Dictado por voz</span></li>
              </ul>
            </div>
          ),
          texto: 'Borde fuerte entre todas las filas: la lista pesa y se pierde la jerarquía.',
        },
        {
          ejemplo: <div className="forma-ex-mix" style={{ borderWidth: 3, borderStyle: 'solid' }}><div>Renombrar sesión</div></div>,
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

import { useState, type CSSProperties, type ReactNode } from 'react';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { TintBlock } from './ColorSistema';
import { AMBIENT_OPTIONS, HUES, Segmented, type Ambient } from './ColorSpecimen';
import './specimen.css';

const PILLS: { hue: string; name: string; time: string }[] = [
  { hue: 'blue', name: 'Rediseño del color', time: '00:12:40' },
  { hue: 'purple', name: 'Radar Git', time: '00:03:05' },
  { hue: 'pink', name: 'Dictado por voz', time: '00:00:48' },
  { hue: 'red', name: 'Servicios Docker', time: '01:15:59' },
  { hue: 'orange', name: 'Migración de cards', time: '00:27:12' },
  { hue: 'yellow', name: 'Revisión de skills', time: '00:08:33' },
  { hue: 'green', name: 'Tests de tokens', time: '00:41:07' },
  { hue: 'cyan', name: 'Navegador interno', time: '02:03:19' },
];

function Activity() {
  return (
    <span className="spec-activity">
      <span className="spec-dot" aria-hidden="true" />
      Trabajando · 3 sesiones
    </span>
  );
}

function ProjectDot() {
  return (
    <span className="spec-topbar-project">
      <span className="spec-dot" aria-hidden="true" />
      phantom-workspace
    </span>
  );
}

const FOLLOWS: [string, ReactNode][] = [
  ['Foco', <button key="f" type="button" className="spec-btn spec-btn-secondary is-focus">Retomar</button>],
  ['Selección', <span key="s" className="spec-list-row" aria-current="true">Rediseño del color</span>],
  ['Enlace', <a key="l" href="#spec-am-sigue" className="spec-link">Abrir rama main</a>],
  ['Píldora de actividad', <Activity key="a" />],
  ['Punto del proyecto', <ProjectDot key="p" />],
];

const STAYS: [string, ReactNode][] = [
  ['Botón primario, en tinta', <button key="b" type="button" className="spec-btn spec-btn-primary">Nueva sesión</button>],
  ['Estados de proceso', <span key="e" className="spec-state"><span className="spec-dot" style={{ background: 'var(--ph-attention)' }} aria-hidden="true" />Necesita atención</span>],
  ['Texto', <span key="t" style={{ color: 'var(--ph-ink-2)' }}>Metadatos en ink-2</span>],
];

function FollowList({ title, id, items }: { title: string; id: string; items: [string, ReactNode][] }) {
  return (
    <div>
      <h3 id={id}>{title}</h3>
      <ul className="spec-follow-list" aria-labelledby={id}>
        {items.map(([name, node]) => (
          <li key={name}>
            <span className="spec-follow-name">{name}</span>
            {node}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ColorAmbiente() {
  const [ambient, setAmbient] = useState<Ambient>('blue');

  return (
    <div className="spec spec-root" data-theme="dark" data-ambient={ambient}>
      <div className="spec-controls">
        <Segmented label="Ambiente" options={AMBIENT_OPTIONS} value={ambient} onChange={setAmbient} />
      </div>

      <Section id="spec-am-lienzo" title="El lienzo" lede="canvas-ambient: dos degradados del color del proyecto sobre canvas, más presentes en oscuro. «Ninguno» deja el lienzo neutro.">
        <ThemePair>
          <div className="spec-ambient-canvas">
            <ProjectDot />
            <Activity />
            <div className="spec-panel" style={{ padding: 12 }}>Panel opaco: el contenido no se tiñe.</div>
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-am-sigue" title="Qué lo sigue y qué no" lede="El ambiente da el tinte a las señales de interacción y de proyecto; la acción, los estados y el texto no cambian.">
        <ThemePair>
          <div className="spec-follow">
            <FollowList title="Lo sigue" id="spec-am-si" items={FOLLOWS} />
            <FollowList title="No lo sigue" id="spec-am-no" items={STAYS} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-am-tonos" title="Los ocho tonos" lede="Enlace, fila seleccionada, interruptor encendido y aro de foco en cada ambiente.">
        <ThemePair>
          <TintBlock />
        </ThemePair>
      </Section>

      <Section id="spec-am-pildoras" title="Píldoras de sesión" lede="Un negro, o un blanco, con el tono de la sesión. El texto siempre en tinta.">
        <ThemePair>
          <ul className="spec-pills" aria-label="Píldoras de sesión">
            {PILLS.map((p) => (
              <li key={p.hue} className="ph-pill-tinted" style={{ '--c': `var(--ph-sys-${p.hue})` } as CSSProperties}>
                <span className="spec-dot" aria-hidden="true" />
                <span className="spec-pill-name">{p.name}</span>
                <span className="spec-pill-time">{p.time}</span>
                <span className="spec-visually-hidden">, {HUES.find(([h]) => h === p.hue)?.[1]}</span>
              </li>
            ))}
          </ul>
        </ThemePair>
      </Section>
    </div>
  );
}

export function AmbienteUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <span className="spec-list-row" aria-current="true">Rediseño del color</span>,
          texto: 'La fila seleccionada toma tint-soft del proyecto: sabes dónde estás.',
        },
        {
          ejemplo: <ProjectDot />,
          texto: 'El punto del proyecto en la barra repite el ambiente en pequeño.',
        },
      ]}
      no={[
        {
          ejemplo: <button type="button" className="spec-btn" style={{ background: 'var(--ph-ambient)', color: 'var(--ph-on-sys)' }}>Nueva sesión</button>,
          texto: 'Botón primario en el color del proyecto: la acción va siempre en tinta.',
        },
        {
          ejemplo: (
            <span className="spec-state">
              <span className="spec-dot" style={{ background: 'var(--ph-ambient)' }} aria-hidden="true" />
              Trabajando
            </span>
          ),
          texto: 'Estado en el color del proyecto: con ambiente rojo parecería un error.',
        },
      ]}
    />
  );
}

export function AmbienteTokens() {
  return (
    <TablaTokens
      label="Tokens de ambiente"
      filas={[
        ['ambient', '= sys-<tono>', '= sys-<tono>', 'Color vivo del proyecto (data-ambient). Por defecto blue.'],
        ['tint', '= sys-<tono>-text', '= sys-<tono>-text', 'Versión texto del ambiente.'],
        ['tint-soft', '= sys-<tono>-soft', '= sys-<tono>-soft', 'Relleno de selección.'],
        ['focus · link', '= tint', '= tint', 'Aro de foco y enlaces.'],
        ['selection', '= tint-soft', '= tint-soft', 'Fila o texto seleccionado.'],
        ['canvas-ambient', 'near 9% · far 5%', 'near 20% · far 11%', 'Degradados del lienzo.'],
        ['glass-tinted-bg', 'ambient 15% + glass-bg', 'ambient 15% + glass-bg', 'Vidrio que recoge el ambiente.'],
      ]}
    />
  );
}

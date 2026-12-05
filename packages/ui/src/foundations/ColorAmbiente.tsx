import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Row } from '../components/Row/Row';
import { Select, type SelectOption } from '../components/Select/Select';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';
import './color-extra.specimen.css';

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

const AMBIENT_OPTIONS: SelectOption[] = [
  ...HUES.map(([id, label]) => ({ id, label })),
  { id: 'none', label: 'Ninguno' },
];

/** Selector de ambiente de la página: los ocho tonos y «Ninguno». */
export function AmbientSelect({ value, onChange }: { value: Ambient; onChange: (value: Ambient) => void }) {
  return (
    <Select
      className="cx-select"
      label="Ambiente"
      size="sm"
      options={AMBIENT_OPTIONS}
      selectedKey={value}
      onSelectionChange={(key) => { if (key != null) onChange(String(key) as Ambient); }}
    />
  );
}

const PILLS: { hue: Hue; name: string; time: string }[] = [
  { hue: 'blue', name: 'Rediseño del color', time: '00:12:40' },
  { hue: 'purple', name: 'Radar Git', time: '00:03:05' },
  { hue: 'pink', name: 'Dictado por voz', time: '00:00:48' },
  { hue: 'red', name: 'Servicios Docker', time: '01:15:59' },
  { hue: 'orange', name: 'Migración de cards', time: '00:27:12' },
  { hue: 'yellow', name: 'Revisión de skills', time: '00:08:33' },
  { hue: 'green', name: 'Tests de tokens', time: '00:41:07' },
  { hue: 'cyan', name: 'Navegador interno', time: '02:03:19' },
];

/** Píldora de actividad: chip teñido, sigue al ambiente. */
function Activity() {
  return <Chip variant="tinted" status="working">Trabajando · 3 sesiones</Chip>;
}

/** Punto del proyecto: el color de ambiente en pequeño, junto al nombre. */
function ProjectDot() {
  return (
    <Chip variant="outline">
      <span className="cx-project">
        <span className="cx-ambient-dot" aria-hidden="true" />
        phantom-workspace
      </span>
    </Chip>
  );
}

const FOLLOWS: [string, ReactNode][] = [
  ['Foco · recorre con Tab para ver el aro', <Button key="f">Retomar</Button>],
  ['Selección', <Row key="s" defaultSelected>Rediseño del color</Row>],
  ['Interruptor encendido', <Switch key="i" defaultSelected aria-label="Seguir la salida" />],
  ['Enlace', <a key="l" href="#spec-am-sigue" className="cx-link">Abrir rama main</a>],
  ['Píldora de actividad', <Activity key="a" />],
  ['Punto del proyecto', <ProjectDot key="p" />],
];

const STAYS: [string, ReactNode][] = [
  ['Botón primario, en tinta', <Button key="b" variant="primary">Nueva sesión</Button>],
  ['Estados de proceso', <Status key="e" status="attention" />],
  ['Texto', <span key="t" className="cx-muted">Metadatos en ink-2</span>],
];

function FollowList({ title, id, items }: { title: string; id: string; items: [string, ReactNode][] }) {
  return (
    <div>
      <h3 id={id} className="cx-follow-title">{title}</h3>
      <ul className="cx-follow-list" aria-labelledby={id}>
        {items.map(([name, node]) => (
          <li key={name}>
            <span className="cx-follow-name">{name}</span>
            {node}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Los ocho ambientes, cada uno con lo que lo sigue: enlace, fila seleccionada, interruptor y foco. */
function TintBlock() {
  return (
    <div className="cx-tints">
      {HUES.map(([hue, label]) => (
        <Surface key={hue} radius="group" inset="group" data-ambient={hue}>
          <span className="cx-tint-label">{label}</span>
          <a href="#spec-am-tonos" className="cx-link">Abrir rama main</a>
          <div className="cx-stack">
            <Row defaultSelected>Rediseño del color</Row>
            <Row>Radar Git</Row>
          </div>
          <div className="cx-row">
            <Switch defaultSelected aria-label={`Interruptor encendido, ambiente ${label}`} />
            <Button size="sm">Foco</Button>
          </div>
        </Surface>
      ))}
    </div>
  );
}

export function ColorAmbiente() {
  const [ambient, setAmbient] = useState<Ambient>('blue');

  return (
    <div className="spec spec-root" data-theme="dark" data-ambient={ambient}>
      <div className="cx-controls">
        <AmbientSelect value={ambient} onChange={setAmbient} />
      </div>

      <Section id="spec-am-lienzo" title="El lienzo" lede="canvas-ambient: dos degradados del color del proyecto sobre canvas, más presentes en oscuro. «Ninguno» deja el lienzo neutro.">
        <ThemePair>
          <div className="cx-ambient-canvas">
            <ProjectDot />
            <Activity />
            <Surface radius="group" inset="group">Panel opaco: el contenido no se tiñe.</Surface>
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-am-sigue" title="Qué lo sigue y qué no" lede="El ambiente da el tinte a las señales de interacción y de proyecto; la acción, los estados y el texto no cambian.">
        <ThemePair>
          <div className="cx-follow">
            <FollowList title="Lo sigue" id="spec-am-si" items={FOLLOWS} />
            <FollowList title="No lo sigue" id="spec-am-no" items={STAYS} />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-am-tonos" title="Los ocho tonos" lede="Enlace, fila seleccionada, interruptor encendido y aro de foco en cada ambiente. El aro aparece al llegar al botón con Tab.">
        <ThemePair>
          <TintBlock />
        </ThemePair>
      </Section>

      <Section id="spec-am-pildoras" title="Píldoras de sesión" lede="Cada sesión lleva su tono: chip teñido con el relleno suave y el texto en la versión texto de ese tono.">
        <ThemePair>
          <ul className="cx-pills" aria-label="Píldoras de sesión">
            {PILLS.map((p) => (
              <li key={p.hue} data-ambient={p.hue}>
                <Chip variant="tinted">
                  {p.name}
                  <span className="cx-pill-time">{p.time}</span>
                  <span className="spec-visually-hidden">, {HUES.find(([h]) => h === p.hue)?.[1]}</span>
                </Chip>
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
          ejemplo: <Row defaultSelected>Rediseño del color</Row>,
          texto: 'La fila seleccionada toma tint-soft del proyecto: sabes dónde estás.',
        },
        {
          ejemplo: <ProjectDot />,
          texto: 'El punto del proyecto en la barra repite el ambiente en pequeño.',
        },
      ]}
      no={[
        {
          ejemplo: <Button variant="primary" className="cx-wrong-action">Nueva sesión</Button>,
          texto: 'Botón primario en el color del proyecto: la acción va siempre en tinta.',
        },
        {
          ejemplo: (
            <Chip variant="outline">
              <span className="cx-project">
                <span className="cx-ambient-dot" aria-hidden="true" />
                Trabajando
              </span>
            </Chip>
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

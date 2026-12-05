import type { ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Row } from '../components/Row/Row';
import { Status, STATUS_LABEL, type StatusKey } from '../components/Status/Status';
import { Switch } from '../components/Switch/Switch';
import { TextField } from '../components/TextField/TextField';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import './specimen.css';
import './color-extra.specimen.css';

/* Estados que el componente real enseña fijo, con su prop. Hover, pulsado y foco solo existen al interactuar. */
type Fijo = 'reposo' | 'seleccionado' | 'deshabilitado';
const COLS: [Fijo, string][] = [
  ['reposo', 'Reposo'],
  ['seleccionado', 'Seleccionado'],
  ['deshabilitado', 'Deshabilitado'],
];

const none = <span className="cx-none" aria-label="No aplica">—</span>;

const ROWS: [string, (estado: Fijo) => ReactNode][] = [
  ['Botón primario', (e) => (e === 'seleccionado' ? none : (
    <Button size="sm" variant="primary" isDisabled={e === 'deshabilitado'}>Nueva sesión</Button>
  ))],
  ['Botón secundario', (e) => (e === 'seleccionado' ? none : (
    <Button size="sm" isDisabled={e === 'deshabilitado'}>Retomar</Button>
  ))],
  ['Fila de lista', (e) => (
    <div className="cx-matrix-row">
      <Row defaultSelected={e === 'seleccionado'} isDisabled={e === 'deshabilitado'}>Radar</Row>
    </div>
  )],
  ['Campo de texto', (e) => (e === 'seleccionado' ? none : (
    <TextField className="cx-matrix-field" aria-label="Rama" size="sm" defaultValue="main" mono isDisabled={e === 'deshabilitado'} />
  ))],
  ['Interruptor', (e) => (
    <Switch aria-label="Interruptor" defaultSelected={e === 'seleccionado'} isDisabled={e === 'deshabilitado'} />
  )],
];

/* [estado, cómo provocarlo, qué cambia] */
const VIVOS: [string, string, string][] = [
  ['Hover', 'Pasa el cursor por encima.', 'El relleno sube a fill-hover; el botón primario pasa a action-hover.'],
  ['Pulsado', 'Mantén el clic o la barra espaciadora.', 'El relleno baja a fill-press mientras dura la pulsación.'],
  ['Foco', 'Recorre los controles con Tab.', 'Aro de 2 px en focus, el tinte del proyecto, con separación. El campo lo marca en el borde.'],
];

const PROCESS: StatusKey[] = ['working', 'attention', 'error', 'done', 'paused'];

function Matrix() {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Matriz de estados de control">
      <table className="cx-matrix">
        <thead>
          <tr>
            <th scope="col"><span className="spec-visually-hidden">Control</span></th>
            {COLS.map(([key, label]) => <th key={key} scope="col">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([name, render]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {COLS.map(([key]) => <td key={key}>{render(key)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Vivos() {
  return (
    <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Estados que se ven al interactuar">
      <table className="cx-map">
        <thead>
          <tr>
            <th scope="col">Estado</th>
            <th scope="col">Cómo verlo</th>
            <th scope="col">Qué cambia</th>
          </tr>
        </thead>
        <tbody>
          {VIVOS.map(([estado, como, cambia]) => (
            <tr key={estado}>
              <td className="cx-map-text">{estado}</td>
              <td className="cx-map-text">{como}</td>
              <td className="cx-map-text">{cambia}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Process() {
  return (
    <div className="cx-stack cx-stack-group">
      <ul className="cx-row" aria-label="Estados como punto y palabra">
        {PROCESS.map((status) => (
          <li key={status}><Status status={status} /></li>
        ))}
      </ul>
      <ul className="cx-row" aria-label="Estados como insignia">
        {PROCESS.map((status) => (
          <li key={status}><Chip status={status}>{STATUS_LABEL[status]}</Chip></li>
        ))}
      </ul>
    </div>
  );
}

export function ColorEstados() {
  return (
    <div className="spec spec-root">
      <Section id="spec-e-control" title="Estados de control" lede="Reposo, seleccionado y deshabilitado, fijos en los controles reales. Un guion indica que el estado no tiene sentido en ese control. Hover, pulsado y foco solo existen al interactuar: pruébalos sobre la propia matriz.">
        <ThemePair>
          <div className="cx-stack cx-stack-group">
            <Matrix />
            <Vivos />
          </div>
        </ThemePair>
      </Section>

      <Section id="spec-e-proceso" title="Estados de proceso" lede="Punto y palabra en listas; insignia compacta donde falta sitio. La palabra siempre acompaña al color.">
        <ThemePair>
          <Process />
        </ThemePair>
      </Section>
    </div>
  );
}

export function EstadosUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Status status="attention" />,
          texto: 'Sesión que espera respuesta: punto vivo y la palabra, sobre el fondo de la fila.',
        },
        {
          ejemplo: <Button>Retomar</Button>,
          texto: 'Foco de teclado: aro de 2 px en el tinte del proyecto, con separación. Llega al botón con Tab para verlo.',
        },
      ]}
      no={[
        {
          ejemplo: <Row style={{ background: 'var(--ph-sys-red-soft)' }}>Servicios Docker</Row>,
          texto: 'Fila con fondo rojo lavado para marcar error: sin palabra no se sabe qué pasa.',
        },
        {
          ejemplo: <span className="cx-wrong-dim"><Button variant="primary">Nueva sesión</Button></span>,
          texto: 'Opacidad propia para deshabilitar: usa disabled-opacity, igual en todo.',
        },
      ]}
    />
  );
}

export function EstadosTokens() {
  return (
    <TablaTokens
      label="Tokens de estados"
      filas={[
        ['action · action-hover', '= ink · ink-2', '= ink · ink-2', 'Botón primario en reposo y hover.'],
        ['fill-hover · fill-press', '.90 · .875', '.30 · .235', 'Hover y pulsado de controles secundarios.'],
        ['focus', '= tint', '= tint', 'Aro de foco.'],
        ['selection', '= tint-soft', '= tint-soft', 'Fila seleccionada.'],
        ['disabled-opacity', '.45', '.45', 'Opacidad común de lo deshabilitado.'],
        ['working · attention', '= sys-green · sys-yellow', 'igual', 'Punto de sesión trabajando o en espera.'],
        ['danger · success', '= sys-red-text · sys-green-text', 'igual', 'Error como texto; success, solo en alertas de éxito y diff añadido. «Listo» es neutro.'],
      ]}
    />
  );
}

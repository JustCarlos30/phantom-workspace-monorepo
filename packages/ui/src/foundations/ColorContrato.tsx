import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Backdrop } from '../components/docs/Specimen';
import { Notice } from '../components/Notice/Notice';
import { Row } from '../components/Row/Row';
import { Status, StatusDot } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Toast } from '../components/Toast/Toast';
import { CasoUso, Section, TablaTokens, Uso } from './ColorKit';
import { Segmented, THEME_OPTIONS, type Theme } from './ColorSpecimen';
import './specimen.css';

const ansi = (n: string) => ({ color: `var(--ph-ansi-${n})` });

type Fila = [string, string, string, string, ReactNode];

const FILAS: Fila[] = [
  ['Reposo', 'Lienzo con ambiente y paneles opacos', 'Ninguno', 'Texto en tinta',
    <span key="m" className="spec-ink-sample">Rediseño del color</span>],
  ['Acción principal', 'Cualquiera', 'Tinta (--ph-action)', 'Botón lleno',
    <Button key="m" variant="primary" icon="plus">Nueva sesión</Button>],
  ['Foco, selección, enlace', 'Cualquiera', 'Color del proyecto (--ph-tint)', 'Aro, fila, texto',
    <span key="m" className="spec-row">
      <Button>Retomar</Button>
      <Row icon="branch" defaultSelected className="spec-fit">Radar Git</Row>
      <a href="#spec-contrato" className="spec-link">Abrir rama main</a>
    </span>],
  ['Trabajando', 'Panel o vidrio', 'Verde vivo', 'Punto + palabra',
    <Status key="m" status="working" live />],
  ['Necesita atención', 'Panel o vidrio', 'Amarillo vivo', 'Punto o icono + palabra',
    <Status key="m" status="attention" />],
  ['Error', 'Panel o vidrio', 'Rojo', 'Icono + palabra',
    <Status key="m" status="error" />],
  ['Listo', 'Panel o vidrio', 'Ninguno (neutro)', 'Check en ink-2 + palabra',
    <Status key="m" status="done" />],
  ['En pausa', 'Panel o vidrio', 'Ninguno (neutro)', 'Punto en ink-3 + palabra',
    <Status key="m" status="paused" />],
  ['Aviso flotante', 'Vidrio', 'Solo el icono', 'Toast',
    <Toast key="m" tone="info" title="Sesión guardada" />],
  ['Aviso en línea', 'Opaco neutro (bg-elevated)', 'Solo el icono', 'Icono + título',
    <Notice key="m" tone="warning" title="Rama sin subir" className="spec-grow" />],
  ['Acción destructiva', 'Diálogo', 'Rojo solo en el botón', 'Botón',
    <Button key="m" variant="danger" icon="trash">Eliminar sesión</Button>],
  ['Salida de terminal, sintaxis y diff', 'Hundido opaco (well)', 'Versión texto de cada tono', 'Texto',
    <Surface key="m" plane="well" radius="control" inset="group" className="spec-grow">
      <span className="spec-mono-lines">
        <span className="spec-line"><span style={ansi('green')}>ok  </span> tokens</span>
        <span className="spec-line"><span style={ansi('red')}>FAIL</span> especimen</span>
      </span>
    </Surface>],
];

const NUNCA: [ReactNode, string][] = [
  [
    <Surface key="a" radius="group" inset="group" className="spec-grow" style={{ background: 'var(--ph-sys-red-soft)' }}>
      Servicios Docker
    </Surface>,
    'Un color de estado como fondo de panel.',
  ],
  [
    <Backdrop key="b">
      <span className="spec-overlap">
        <Chip variant="glass" status="working">Trabajando</Chip>
        <Chip variant="glass" icon="play">Retomar</Chip>
      </span>
    </Backdrop>,
    'Dos vidrios teñidos a la vez.',
  ],
  [
    <StatusDot key="c" status="error" />,
    'Un estado comunicado solo con color, sin palabra ni icono.',
  ],
];

export function ColorContrato() {
  const [theme, setTheme] = useState<Theme>('dark');
  return (
    <div className="spec spec-root" data-theme={theme} id="spec-contrato">
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>

      <Section id="spec-ct-tabla" title="Qué color, cuándo y sobre qué" lede="Cada situación con su muestra real en el tema activo. El aro de foco aparece al llegar al botón con Tab.">
        <Surface inset="none" className="spec-ct" role="table" aria-label="Contrato de uso del color">
          <div className="spec-ct-row spec-ct-head" role="row">
            {['Situación', 'Superficie', 'Color', 'Forma', 'Muestra'].map((h) => (
              <span key={h} role="columnheader">{h}</span>
            ))}
          </div>
          {FILAS.map(([sit, sup, col, forma, muestra]) => (
            <div key={sit} className="spec-ct-row" role="row">
              <span className="spec-ct-sit" role="rowheader">{sit}</span>
              <span className="spec-ct-cell" role="cell">{sup}</span>
              <span className="spec-ct-cell" role="cell">{col}</span>
              <span className="spec-ct-cell" role="cell">{forma}</span>
              <div className="spec-ct-sample" role="cell">{muestra}</div>
            </div>
          ))}
        </Surface>
      </Section>

      <Section id="spec-ct-nunca" title="Nunca" lede="Tres casos que rompen el contrato.">
        <ul className="spec-uso-row" aria-label="Nunca">
          {NUNCA.map(([ejemplo, texto]) => <CasoUso key={texto} ok={false} caso={{ ejemplo, texto }} />)}
        </ul>
      </Section>
    </div>
  );
}

export function ContratoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Status status="done" />,
          texto: 'Listo es neutro: check en ink-2 y la palabra en tinta.',
        },
        {
          ejemplo: <Status status="working" live />,
          texto: 'El verde vivo es solo de «Trabajando».',
        },
      ]}
      no={[
        {
          ejemplo: <Status status="working">Listo</Status>,
          texto: 'Listo en verde: se confunde con «Trabajando».',
        },
        {
          ejemplo: <Button variant="danger">Cerrar</Button>,
          texto: 'Rojo fuera del botón de un diálogo destructivo.',
        },
      ]}
    />
  );
}

export function ContratoTokens() {
  return (
    <TablaTokens
      label="Tokens del contrato"
      filas={[
        ['action', '= ink', '= ink', 'Acción principal.'],
        ['tint', '= sys-<tono>-text', '= sys-<tono>-text', 'Foco, selección y enlace.'],
        ['working · attention · danger', '= sys-green · sys-yellow · sys-red-text', 'igual', 'Estados vivos.'],
        ['ink-2 · ink-3', 'neutros', 'neutros', 'Check de «Listo» y punto de «En pausa».'],
        ['success', '= sys-green-text', 'igual', 'Solo alertas de éxito y diff añadido.'],
      ]}
    />
  );
}

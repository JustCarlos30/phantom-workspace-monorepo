import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { UNSAFE_PortalProvider } from 'react-aria';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { ConfirmDialog } from '../components/Dialog/Dialog';
import { IconButton } from '../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../components/Menu/Menu';
import { Popover } from '../components/Popover/Popover';
import { ProgressBar } from '../components/ProgressBar/ProgressBar';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { SegmentedControl, type SegmentedOption } from '../components/SegmentedControl/SegmentedControl';
import { Select, type SelectOption } from '../components/Select/Select';
import { Skeleton } from '../components/Skeleton/Skeleton';
import { Spinner } from '../components/Spinner/Spinner';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Switch } from '../components/Switch/Switch';
import { createToastQueue, Toast, type ToastOptions, ToastRegion } from '../components/Toast/Toast';
import { Tooltip } from '../components/Tooltip/Tooltip';
import type { IconName } from '../components/Icon/icons';
import { Section, TablaTokens, ThemePair, Uso, type PairTheme } from './ColorKit';
import './movimiento.specimen.css';

type Dur = 'press' | 'control' | 'float' | 'exit';
type Ease = 'ease-out' | 'ease-in-out' | 'spring';

function Stage({ reduced, children }: { reduced?: boolean; children: ReactNode }) {
  return (
    <div className="spec spec-root mov-root" data-theme="dark" data-reduced={reduced ? '' : undefined}>
      {children}
    </div>
  );
}

/**
 * Lo que flota se pinta fuera de la página, en el body. Este contenedor le da el tema de la columna
 * que lo abre, para que menús, popovers, etiquetas y diálogos salgan en claro u oscuro según su origen.
 */
function TemaFlotante({ theme, children }: { theme: PairTheme; children: ReactNode }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <UNSAFE_PortalProvider getContainer={() => node}>{children}</UNSAFE_PortalProvider>
      {typeof document !== 'undefined' && createPortal(<div ref={setNode} data-theme={theme} />, document.body)}
    </>
  );
}

/** Los indicadores reales de trabajo en curso. `quiet` anula las duraciones, como el movimiento reducido. */
function Working({ quiet = false }: { quiet?: boolean }) {
  return (
    <span className="mov-work" data-quiet={quiet ? '' : undefined}>
      <Spinner size="lg" className="mov-tinted" />
      <Status status="working" live />
    </span>
  );
}

/* ---------- Duraciones y curvas ---------- */

const DURATIONS: [Dur, string][] = [
  ['press', 'Pulsar · 100 ms'],
  ['control', 'Control · 180 ms'],
  ['float', 'Flotante · 280 ms'],
  ['exit', 'Salida · 140 ms'],
];

const CURVES: [Ease, string][] = [
  ['ease-out', 'Suave'],
  ['ease-in-out', 'Entrada-salida'],
  ['spring', 'Resorte'],
];

function Track({ run, dur, ease, label }: { run: number; dur: Dur; ease: Ease; label: string }) {
  return (
    <li className="mov-track">
      <span className="mov-track-name">{label}</span>
      <div className="mov-lane" aria-hidden="true">
        <div key={run} className="mov-runner" data-dur={dur} data-ease={ease}>
          <span className="mov-dot" />
        </div>
      </div>
    </li>
  );
}

export function DuracionesSpecimen() {
  const [durRun, setDurRun] = useState(0);
  const [curveRun, setCurveRun] = useState(0);
  return (
    <Stage>
      <Section id="mov-du-duraciones" title="Cuatro duraciones" lede="Misma curva, distinto tiempo. Salir es más rápido que entrar.">
        <div className="mov-bar">
          <Button icon="play" onPress={() => setDurRun((n) => n + 1)}>Repetir duraciones</Button>
        </div>
        <ThemePair>
          <Surface plane="flat" radius="group" inset="group">
            <ul className="mov-tracks" aria-label="Duraciones">
              {DURATIONS.map(([dur, label]) => (
                <Track key={dur} run={durRun} dur={dur} ease="ease-out" label={label} />
              ))}
            </ul>
          </Surface>
        </ThemePair>
      </Section>

      <Section id="mov-du-curvas" title="Tres curvas" lede="Mismo tiempo, distinto carácter: la última rebasa un poco y asienta.">
        <div className="mov-bar">
          <Button icon="play" onPress={() => setCurveRun((n) => n + 1)}>Repetir curvas</Button>
        </div>
        <ThemePair>
          <Surface plane="flat" radius="group" inset="group">
            <ul className="mov-tracks" aria-label="Curvas">
              {CURVES.map(([ease, label]) => (
                <Track key={ease} run={curveRun} dur="float" ease={ease} label={`${label} · 280 ms`} />
              ))}
            </ul>
          </Surface>
        </ThemePair>
      </Section>
    </Stage>
  );
}

const TABLA: [string, string, string, string][] = [
  ['Pulsar botón o fila', 'Relleno', 'Instantáneo; al soltar, control', 'Suave'],
  ['Hover y selección', 'Relleno', 'Control', 'Suave'],
  ['Menú entra', 'Escala y opacidad', 'Flotante', 'Resorte'],
  ['Menú sale', 'Escala y opacidad', 'Salida', 'Entrada-salida'],
  ['Aviso entra', 'Desplazamiento desde la derecha y opacidad', 'Flotante', 'Resorte'],
  ['Aviso sale', 'Desplazamiento a la derecha y opacidad', 'Salida', 'Entrada-salida'],
  ['Avisos se recolocan', 'Altura', 'Control', 'Suave'],
  ['Trabajando (giro)', 'Rotación', 'Continuo, lento', 'Lineal'],
  ['Trabajando (pulso)', 'Opacidad', 'Continuo, lento', 'Entrada-salida'],
];

export function DuracionesTabla() {
  return (
    <div className="spec spec-root" data-theme="dark">
      <div className="spec-roles-scroll" tabIndex={0} role="region" aria-label="Qué se anima con qué">
        <table className="spec-tokens-table">
          <thead>
            <tr>
              <th scope="col">Evento</th>
              <th scope="col">Propiedad</th>
              <th scope="col">Duración</th>
              <th scope="col">Curva</th>
            </tr>
          </thead>
          <tbody>
            {TABLA.map(([evento, prop, dur, curva]) => (
              <tr key={evento}>
                <th scope="row">{evento}</th>
                <td>{prop}</td>
                <td>{dur}</td>
                <td>{curva}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DuracionesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Button variant="primary">Pulsa y mantén</Button>,
          texto: 'Animar solo relleno, opacidad y un desplazamiento corto: el control responde y nada se deforma.',
        },
        {
          ejemplo: <Button>Descartar</Button>,
          texto: 'Salir más rápido que entrar: lo que se va no debe hacer esperar.',
        },
      ]}
      no={[
        {
          ejemplo: <Button className="mov-bad-width">Pasa el ratón</Button>,
          texto: 'Animar ancho o alto en una interacción frecuente: el contenido se recoloca en cada hover.',
        },
        {
          ejemplo: <Status status="done" className="mov-bad-bounce" />,
          texto: 'Decorar: un rebote infinito sin estado que comunicar solo distrae.',
        },
      ]}
    />
  );
}

export function DuracionesTokens() {
  return (
    <TablaTokens
      label="Tokens de duración y curva"
      filas={[
        ['duration-press', '100ms', '100ms', 'Pulsar en el candidato «Escala»; «Relleno» es instantáneo.'],
        ['duration-control', '180ms', '180ms', 'Hover, selección y retorno del pulsado.'],
        ['duration-float', '280ms', '280ms', 'Entrada de menús, popovers y avisos.'],
        ['duration-exit', '140ms', '140ms', 'Salida de flotantes: más rápida que la entrada.'],
        ['ease-out', 'cubic-bezier(.22, 1, .36, 1)', 'cubic-bezier(.22, 1, .36, 1)', 'Controles: arranque vivo, final suave.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Salidas y pulso lento.'],
        ['ease-spring', 'linear(0 … 1.05 … 1)', 'linear(0 … 1.05 … 1)', 'Entrada de flotantes, con un leve rebasado.'],
      ]}
    />
  );
}

/* ---------- Presión ---------- */

type Press = 'fill' | 'dim' | 'scale';

const SESSIONS: { id: string; label: string; icon: IconName; meta: string }[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder', meta: '3 archivos' },
  { id: 'git', label: 'Radar Git', icon: 'branch', meta: '1 rama' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal', meta: '4 activos' },
];

const PRESS_OPTIONS: SegmentedOption<Press>[] = [
  { id: 'fill', label: 'Relleno' },
  { id: 'dim', label: 'Atenuar' },
  { id: 'scale', label: 'Escala' },
];

const CANDIDATES: Record<Press, { note: string; attr: string; recommended?: boolean }> = {
  fill: {
    note: 'Como en macOS: el control se oscurece al instante y nada se mueve. Conviene a una interfaz densa de escritorio.',
    attr: 'Sin atributo: es lo que hacen los componentes por defecto.',
    recommended: true,
  },
  dim: {
    note: 'Como los botones clásicos de iOS: el control baja su opacidad mientras lo pulsas. Conviene a botones sueltos sobre fondos lisos.',
    attr: 'data-press="dim" en un ancestro.',
  },
  scale: {
    note: 'Lo que había, propio de superficies táctiles grandes: el control se encoge un poco. En una lista densa deforma lo que rodea.',
    attr: 'data-press="scale" en un ancestro.',
  },
};

function SessionList({ label }: { label: string }) {
  return (
    <Surface plane="raised" radius="group" inset="none">
      <RowList aria-label={label} inset="menu" defaultSelectedKeys={['color']} disallowEmptySelection>
        {SESSIONS.map((s) => (
          <RowItem key={s.id} id={s.id} icon={s.icon} meta={s.meta}>{s.label}</RowItem>
        ))}
      </RowList>
    </Surface>
  );
}

export function PresionSpecimen() {
  const [press, setPress] = useState<Press>('fill');
  const candidate = CANDIDATES[press];
  return (
    <Stage>
      <Section id="mov-pr-pulsar" title="Tres candidatos" lede="Elige uno y mantén pulsado para comparar: las mismas piezas, tres respuestas.">
        <div className="mov-bar">
          <SegmentedControl aria-label="Respuesta al pulsar" options={PRESS_OPTIONS} value={press} onChange={setPress} />
          {candidate.recommended && <Chip variant="tinted" icon="check">Recomendado</Chip>}
        </div>
        <p className="mov-note">{candidate.note}</p>
        <p className="mov-note mov-note-code">{candidate.attr}</p>
        <ThemePair>
          <div className="mov-pieces" data-press={press === 'fill' ? undefined : press}>
            <div className="mov-pieces-row">
              <Button variant="primary">Retomar sesión</Button>
              <Button>Detener</Button>
              <IconButton icon="bell" variant="secondary" aria-label="Avisos" />
            </div>
            <Surface plane="raised" radius="group" inset="none" className="mov-rows">
              <Row icon="folder" meta="3 archivos">Rediseño del color</Row>
              <Row icon="branch" meta="1 rama">Radar Git</Row>
            </Surface>
          </div>
        </ThemePair>
      </Section>

      <Section id="mov-pr-lista" title="Hover y selección" lede="Solo cambia el relleno; nada se mueve.">
        <ThemePair>
          <div className="mov-narrow">
            <SessionList label="Sesiones" />
          </div>
        </ThemePair>
      </Section>
    </Stage>
  );
}

export function PresionUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Button variant="primary">Retomar sesión</Button>,
          texto: 'Oscurecer el relleno al instante: confirma la pulsación sin deformar nada.',
        },
        {
          ejemplo: <Row icon="branch" meta="1 rama" defaultSelected>Radar Git</Row>,
          texto: 'Hover y selección con relleno: la fila no se desplaza.',
        },
      ]}
      no={[
        {
          ejemplo: <Button className="mov-bad-press">Retomar sesión</Button>,
          texto: 'Encoger de más: el botón parece hundirse y distrae.',
        },
        {
          ejemplo: <Row icon="terminal" meta="4 activos" className="mov-bad-lift">Servicios Docker</Row>,
          texto: 'Levantar la fila al pasar el ratón: la lista tiembla al recorrerla.',
        },
      ]}
    />
  );
}

export function PresionTokens() {
  return (
    <TablaTokens
      label="Tokens de presión"
      filas={[
        ['fill-press', 'oklch(0.875 0.004 265)', 'oklch(0.235 0.006 265)', 'Relleno al pulsar (recomendado): instantáneo.'],
        ['press-dim', '0.6', '0.6', 'Opacidad al pulsar en «Atenuar».'],
        ['press-scale', '0.97', '0.97', 'Escala al pulsar en «Escala»; 1 con movimiento reducido.'],
        ['scale-grab', '1.15', '1.15', 'Lo que crece un pulgar mientras se arrastra; 1 con movimiento reducido.'],
        ['duration-press', '100ms', '100ms', 'Encoger al pulsar en «Escala».'],
        ['duration-control', '180ms', '180ms', 'Volver al soltar y cambiar de relleno.'],
        ['ease-out', 'cubic-bezier(.22, 1, .36, 1)', 'cubic-bezier(.22, 1, .36, 1)', 'Arranque vivo, final suave.'],
        ['tint-soft', '= sys-<tono>-soft', '= sys-<tono>-soft', 'Relleno de la fila seleccionada.'],
      ]}
    />
  );
}

/* ---------- Flotantes ---------- */

const SESSION_OPTIONS: SelectOption[] = SESSIONS.map(({ id, label, icon }) => ({ id, label, icon }));

const SESSION_ACTIONS: MenuEntry[] = [
  { id: 'resume', label: 'Retomar', icon: 'play', shortcut: '⌘↵' },
  { id: 'terminal', label: 'Abrir terminal', icon: 'terminal', shortcut: '⌘T' },
  { id: 'copy', label: 'Copiar ruta', icon: 'copy', shortcut: '⇧⌘C' },
  { id: 'sep', separator: true },
  { id: 'delete', label: 'Eliminar sesión', icon: 'trash', tone: 'danger' },
];

const AVISOS: ToastOptions[] = [
  { tone: 'success', title: 'Sesión guardada', description: 'Rediseño del color · 3 archivos' },
  { tone: 'info', title: 'Rama actualizada', description: 'Radar Git · 1 rama' },
  { tone: 'warning', title: 'Servicio detenido', description: 'Servicios Docker · 4 activos' },
];

const MAX_TOASTS = 3;
const TOAST_LIFETIME = 4000;

export function FlotantesSpecimen() {
  const [queue] = useState(() => createToastQueue({ max: MAX_TOASTS }));
  const [count, setCount] = useState(0);
  const [toastTheme, setToastTheme] = useState<PairTheme>('dark');

  const show = (theme: PairTheme) => {
    const aviso = AVISOS[count % AVISOS.length] ?? AVISOS[0]!;
    setToastTheme(theme);
    setCount((n) => n + 1);
    queue.add({ ...aviso, duration: TOAST_LIFETIME });
  };

  return (
    <Stage>
      <Section id="mov-fl-menu" title="Menú" lede="Crece desde su control, porque es ahí donde lo pediste, y se cierra más rápido de lo que se abrió. Lo mismo hacen la lista del selector, el popover y la etiqueta: ábrelos y ciérralos.">
        <ThemePair>
          {(theme) => (
            <TemaFlotante theme={theme}>
              <div className="mov-floats">
                <Menu
                  aria-label="Acciones de la sesión"
                  items={SESSION_ACTIONS}
                  trigger={<Button iconEnd="chevron-down">Acciones</Button>}
                />
                <Select aria-label="Sesión" options={SESSION_OPTIONS} defaultSelectedKey="color" className="mov-select" />
                <Popover trigger={<Button icon="info">Detalle</Button>} aria-label="Detalle de la sesión">
                  <Status status="working" live />
                  <span>Rediseño del color lleva 12 min en marcha, con 3 archivos cambiados.</span>
                </Popover>
                <Tooltip content="Avisos" shortcut="⌘B">
                  <IconButton icon="bell" variant="secondary" aria-label="Avisos" />
                </Tooltip>
              </div>
            </TemaFlotante>
          )}
        </ThemePair>
      </Section>

      <Section id="mov-fl-dialogo" title="Diálogo" lede="No tiene control del que nacer: crece desde el centro de la ventana sobre un velo que aparece con él, y los dos se retiran más rápido de lo que llegaron.">
        <ThemePair>
          {(theme) => (
            <TemaFlotante theme={theme}>
              <div className="mov-floats">
                <ConfirmDialog
                  trigger={<Button icon="trash">Eliminar sesión</Button>}
                  tone="danger"
                  title="¿Eliminar la sesión «Radar Git»?"
                  description="Se cierra su terminal y se pierde el historial. La rama no se toca."
                  confirmLabel="Eliminar sesión"
                />
              </div>
            </TemaFlotante>
          )}
        </ThemePair>
      </Section>

      <Section id="mov-fl-aviso" title="Aviso" lede="Nace desde el borde derecho, como las notificaciones del sistema, porque llega de fuera de lo que estás haciendo. Aparece abajo a la derecha de la ventana; se apilan hasta tres y se retiran a los 4 s.">
        <ThemePair>
          {(theme) => (
            <div className="mov-floats">
              <Button icon="bell" onPress={() => show(theme)}>Mostrar aviso</Button>
              <Button variant="ghost" onPress={() => queue.clear()}>Cerrar todos</Button>
            </div>
          )}
        </ThemePair>
        <ToastRegion queue={queue} data-theme={toastTheme} />
      </Section>
    </Stage>
  );
}

export function FlotantesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Toast tone="success" title="Sesión guardada">Rediseño del color</Toast>,
          texto: 'Entrar desde el borde derecho: el aviso llega de fuera y se entiende de dónde viene.',
        },
        {
          ejemplo: (
            <TemaFlotante theme="dark">
              <Select aria-label="Sesión" options={SESSION_OPTIONS} defaultSelectedKey="git" className="mov-select" />
            </TemaFlotante>
          ),
          texto: 'Crecer desde el control y salir más rápido que entrar: el menú se va en cuanto eliges.',
        },
      ]}
      no={[
        {
          ejemplo: <Toast tone="info" title="Sesión guardada" className="mov-bad-center">Rediseño del color</Toast>,
          texto: 'Brotar desde el centro con un salto grande: no hay origen que seguir.',
        },
        {
          ejemplo: <Toast tone="warning" title="Cambios sin guardar" className="mov-bad-slow">Radar Git</Toast>,
          texto: 'Retirarse despacio: el aviso estorba más tiempo del necesario.',
        },
      ]}
    />
  );
}

export function FlotantesTokens() {
  return (
    <TablaTokens
      label="Tokens de flotantes"
      filas={[
        ['duration-float', '280ms', '280ms', 'Entrada de menús, popovers y avisos.'],
        ['duration-exit', '140ms', '140ms', 'Salida: la mitad que la entrada.'],
        ['duration-control', '180ms', '180ms', 'Los avisos de abajo se recolocan.'],
        ['toast-shift', '1.5rem', '1.5rem', 'Desplazamiento del aviso desde el borde derecho.'],
        ['scale-in', '0.92', '0.92', 'Escala desde la que entra lo que flota; 1 con movimiento reducido.'],
        ['scale-out', '0.96', '0.96', 'Escala hasta la que sale: menos recorrido que al entrar; 1 con movimiento reducido.'],
        ['ease-spring', 'linear(0 … 1.05 … 1)', 'linear(0 … 1.05 … 1)', 'Entrada, con un leve rebasado.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Salida.'],
      ]}
    />
  );
}

/* ---------- Actividad ---------- */

function Indicators({ title, quiet = false }: { title: string; quiet?: boolean }) {
  return (
    <Surface plane="flat" radius="group" inset="group" className="mov-indicator" data-quiet={quiet ? '' : undefined} aria-busy="true">
      <span className="mov-indicator-title">{title}</span>
      <Working />
      <ProgressBar label="Indexando el repositorio" isIndeterminate />
      <Skeleton lines={2} />
    </Surface>
  );
}

export function ActividadSpecimen() {
  const [reduced, setReduced] = useState(false);

  return (
    <Stage reduced={reduced}>
      <div className="mov-bar">
        <Switch isSelected={reduced} onChange={setReduced}>Movimiento reducido</Switch>
      </div>

      <Section id="mov-ac-trabajando" title="Trabajando" lede="Giro y pulso lentos mientras hay actividad; la barra sin valor barre despacio y el hueso de carga respira. Reducido, quedan quietos y la palabra dice el estado.">
        <ThemePair>
          <div className="mov-indicators">
            <Indicators title="Con movimiento" />
            <Indicators title="Estático" quiet />
          </div>
        </ThemePair>
      </Section>
    </Stage>
  );
}

export function ActividadUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Working />,
          texto: 'Un giro y un pulso lentos indican actividad en curso.',
        },
        {
          ejemplo: <Working quiet />,
          texto: 'Con movimiento reducido todo queda quieto; la palabra sigue diciendo el estado.',
        },
      ]}
      no={[
        {
          ejemplo: <Status status="working" className="mov-bad-bounce" />,
          texto: 'Rebotar: no comunica progreso, solo distrae.',
        },
        {
          ejemplo: <Spinner size="lg" className="mov-tinted mov-bad-spin" />,
          texto: 'Girar a toda prisa: un giro frenético transmite urgencia y cansa.',
        },
      ]}
    />
  );
}

export function ActividadTokens() {
  return (
    <TablaTokens
      label="Tokens de actividad"
      filas={[
        ['duration-spin', '840ms', '840ms', 'Una vuelta del giro: lenta y lineal.'],
        ['duration-pulse', '2240ms', '2240ms', 'Un ciclo del pulso del punto de estado.'],
        ['duration-sweep', '1960ms', '1960ms', 'Un barrido de la barra sin valor y del hueso de carga.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Curva del pulso; el giro es lineal.'],
        ['tint', '= sys-<tono>-text', '= sys-<tono>-text', 'Color del giro.'],
      ]}
    />
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { DemoButton, DemoRow, DemoSelect, DemoStatus, DemoToast } from './FoundationKit';
import type { DemoOption, IconName } from './FoundationKit';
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

function Spinner({ live }: { live: boolean }) {
  return (
    <svg
      className={live ? 'mov-spinner mov-live' : 'mov-spinner'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" strokeDasharray="34 17" />
    </svg>
  );
}

function Working({ live }: { live: boolean }) {
  return (
    <span className="mov-indicator-row">
      <Spinner live={live} />
      <span className={live ? 'mov-pulse mov-live' : 'mov-pulse'}><DemoStatus status="working" /></span>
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
  const [run, setRun] = useState(0);
  return (
    <Stage>
      <div className="spec-controls">
        <DemoButton icon="play" onPress={() => setRun((n) => n + 1)}>Repetir</DemoButton>
      </div>

      <Section id="mov-du-duraciones" title="Cuatro duraciones" lede="Misma curva, distinto tiempo. Salir es más rápido que entrar.">
        <ul className="mov-tracks" aria-label="Duraciones">
          {DURATIONS.map(([dur, label]) => (
            <Track key={dur} run={run} dur={dur} ease="ease-out" label={label} />
          ))}
        </ul>
      </Section>

      <Section id="mov-du-curvas" title="Tres curvas" lede="Mismo tiempo, distinto carácter: la última rebasa un poco y asienta.">
        <ul className="mov-tracks" aria-label="Curvas">
          {CURVES.map(([ease, label]) => (
            <Track key={ease} run={run} dur="float" ease={ease} label={`${label} · 280 ms`} />
          ))}
        </ul>
      </Section>
    </Stage>
  );
}

const TABLA: [string, string, string, string][] = [
  ['Pulsar botón o fila', 'Escala', 'Pulsar, luego control', 'Suave'],
  ['Hover y selección', 'Relleno', 'Control', 'Suave'],
  ['Menú o aviso entra', 'Escala y opacidad', 'Flotante', 'Resorte'],
  ['Menú o aviso sale', 'Escala y opacidad', 'Salida', 'Entrada-salida'],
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
          ejemplo: <DemoButton variant="primary">Pulsa y mantén</DemoButton>,
          texto: 'Animar solo escala y opacidad: el control responde y nada se recoloca.',
        },
        {
          ejemplo: <DemoButton>Descartar</DemoButton>,
          texto: 'Salir más rápido que entrar: lo que se va no debe hacer esperar.',
        },
      ]}
      no={[
        {
          ejemplo: <DemoButton className="mov-bad-width">Pasa el ratón</DemoButton>,
          texto: 'Animar ancho o alto en una interacción frecuente: el contenido se recoloca en cada hover.',
        },
        {
          ejemplo: <span className="mov-bad-bounce"><DemoStatus status="done" /></span>,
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
        ['duration-press', '100ms', '100ms', 'Pulsar un control: encoge.'],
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

const SESSIONS: { id: string; label: string; icon: IconName; meta: string }[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder', meta: '3 archivos' },
  { id: 'git', label: 'Radar Git', icon: 'branch', meta: '1 rama' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal', meta: '4 activos' },
];

function PressDemo() {
  return (
    <div className="mov-press">
      <DemoButton variant="primary">Retomar sesión</DemoButton>
      <DemoButton>Detener</DemoButton>
      <DemoRow icon="folder" meta="3 archivos">Rediseño del color</DemoRow>
    </div>
  );
}

function ListDemo() {
  const [sel, setSel] = useState('color');
  return (
    <div className="mov-list" role="group" aria-label="Sesiones">
      {SESSIONS.map((s) => (
        <DemoRow key={s.id} icon={s.icon} meta={s.meta} isSelected={sel === s.id} onChange={() => setSel(s.id)}>
          {s.label}
        </DemoRow>
      ))}
    </div>
  );
}

export function PresionSpecimen() {
  return (
    <Stage>
      <Section id="mov-pr-pulsar" title="Pulsar" lede="Mantén pulsado: el control se encoge un poco y vuelve al soltar.">
        <ThemePair>
          <PressDemo />
        </ThemePair>
      </Section>

      <Section id="mov-pr-lista" title="Hover y selección" lede="Solo cambia el relleno; nada se mueve.">
        <ThemePair>
          <ListDemo />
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
          ejemplo: <DemoButton variant="primary">Retomar sesión</DemoButton>,
          texto: 'Encoger apenas, un 3 %: se nota al pulsar y no recoloca nada.',
        },
        {
          ejemplo: <DemoRow icon="branch" meta="1 rama" isSelected>Radar Git</DemoRow>,
          texto: 'Hover y selección con relleno: la fila no se desplaza.',
        },
      ]}
      no={[
        {
          ejemplo: <DemoButton className="mov-bad-press">Retomar sesión</DemoButton>,
          texto: 'Encoger de más: el botón parece hundirse y distrae.',
        },
        {
          ejemplo: <DemoRow icon="terminal" meta="4 activos" className="mov-bad-lift">Servicios Docker</DemoRow>,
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
        ['press-scale', '0.97', '0.97', 'Escala al pulsar; 1 con movimiento reducido.'],
        ['duration-press', '100ms', '100ms', 'Encoger al pulsar.'],
        ['duration-control', '180ms', '180ms', 'Volver al soltar y cambiar de relleno.'],
        ['ease-out', 'cubic-bezier(.22, 1, .36, 1)', 'cubic-bezier(.22, 1, .36, 1)', 'Arranque vivo, final suave.'],
        ['tint-soft', '= sys-<tono>-soft', '= sys-<tono>-soft', 'Relleno de la fila seleccionada.'],
      ]}
    />
  );
}

/* ---------- Flotantes ---------- */

const MENU_OPTIONS: DemoOption[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder' },
  { id: 'git', label: 'Radar Git', icon: 'branch' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal' },
];

type ToastState = 'hidden' | 'in' | 'out';

function ToastDemo() {
  const [state, setState] = useState<ToastState>('hidden');

  useEffect(() => {
    if (state !== 'out') return undefined;
    const id = window.setTimeout(() => setState('hidden'), 600);
    return () => window.clearTimeout(id);
  }, [state]);

  return (
    <div className="mov-stage">
      <DemoButton icon="bell" onPress={() => setState((s) => (s === 'in' ? 'out' : 'in'))}>
        {state === 'in' ? 'Descartar aviso' : 'Mostrar aviso'}
      </DemoButton>
      {state !== 'hidden' && (
        <DemoToast
          tone="success"
          title="Sesión guardada"
          className="mov-toast"
          data-state={state}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && state === 'out') setState('hidden');
          }}
        >
          Rediseño del color · 3 archivos
        </DemoToast>
      )}
    </div>
  );
}

export function FlotantesSpecimen() {
  return (
    <Stage>
      <Section id="mov-fl-menu" title="Menú" lede="Se abre creciendo desde su botón y se cierra más rápido.">
        <DemoSelect aria-label="Sesión" options={MENU_OPTIONS} defaultSelectedKey="color" className="mov-select" />
      </Section>

      <Section id="mov-fl-aviso" title="Aviso" lede="Nace en su esquina y se retira en un instante.">
        <ToastDemo />
      </Section>
    </Stage>
  );
}

export function FlotantesUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <DemoToast tone="success" title="Sesión guardada">Rediseño del color</DemoToast>,
          texto: 'Entrar creciendo desde el origen: se entiende de dónde viene el aviso.',
        },
        {
          ejemplo: <DemoSelect aria-label="Sesión" options={MENU_OPTIONS} defaultSelectedKey="git" className="mov-select" />,
          texto: 'Salir más rápido que entrar: el menú se va en cuanto eliges.',
        },
      ]}
      no={[
        {
          ejemplo: <DemoToast tone="info" title="Sesión guardada" className="mov-bad-center">Rediseño del color</DemoToast>,
          texto: 'Brotar desde el centro con un salto grande: no hay origen que seguir.',
        },
        {
          ejemplo: <DemoToast tone="warning" title="Cambios sin guardar" className="mov-bad-slow">Radar Git</DemoToast>,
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
        ['ease-spring', 'linear(0 … 1.05 … 1)', 'linear(0 … 1.05 … 1)', 'Entrada, con un leve rebasado.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Salida.'],
      ]}
    />
  );
}

/* ---------- Actividad ---------- */

export function ActividadSpecimen() {
  const [reduced, setReduced] = useState(false);

  return (
    <Stage reduced={reduced}>
      <div className="spec-controls">
        <div className="spec-control">
          <span className="spec-control-label">Movimiento reducido</span>
          <label className="mov-switch">
            <input
              type="checkbox"
              role="switch"
              checked={reduced}
              onChange={(e) => setReduced(e.target.checked)}
            />
            <span className="mov-switch-track" aria-hidden="true" />
            {reduced ? 'Activado' : 'Desactivado'}
          </label>
        </div>
      </div>

      <Section id="mov-ac-trabajando" title="Trabajando" lede="Giro y pulso lentos mientras hay actividad. Reducido, quedan quietos y la palabra dice el estado.">
        <div className="mov-indicators">
          <div className="mov-indicator">
            <span className="mov-indicator-title">Con movimiento</span>
            <Working live />
          </div>
          <div className="mov-indicator">
            <span className="mov-indicator-title">Estático</span>
            <Working live={false} />
          </div>
        </div>
      </Section>
    </Stage>
  );
}

export function ActividadUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <Working live />,
          texto: 'Un giro y un pulso lentos indican actividad en curso.',
        },
        {
          ejemplo: <Working live={false} />,
          texto: 'Con movimiento reducido todo queda quieto; la palabra sigue diciendo el estado.',
        },
      ]}
      no={[
        {
          ejemplo: <span className="mov-bad-bounce"><DemoStatus status="working" /></span>,
          texto: 'Rebotar: no comunica progreso, solo distrae.',
        },
        {
          ejemplo: (
            <svg className="mov-spinner mov-bad-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8" strokeDasharray="34 17" />
            </svg>
          ),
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
        ['duration-float', '280ms', '280ms', 'Base del giro (×3) y del pulso (×8): lentos.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Curva del pulso; el giro es lineal.'],
        ['tint', '= sys-<tono>-text', '= sys-<tono>-text', 'Color del giro.'],
      ]}
    />
  );
}

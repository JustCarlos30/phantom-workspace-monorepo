import { useEffect, useState } from 'react';
import { Section, TablaTokens, Uso } from './ColorKit';
import { THEME_OPTIONS, Segmented } from './ColorSpecimen';
import type { Theme } from './ColorSpecimen';
import { DemoButton, DemoRow, DemoSelect, DemoStatus, DemoToast } from './FoundationKit';
import type { DemoOption, IconName } from './FoundationKit';
import './movimiento.specimen.css';

type Dur = 'press' | 'control' | 'float' | 'exit';
type Ease = 'ease-out' | 'ease-in-out' | 'spring';

const DURATIONS: [Dur, string, string][] = [
  ['press', '100 ms', 'Pulsar'],
  ['control', '180 ms', 'Control'],
  ['float', '280 ms', 'Flotante'],
  ['exit', '140 ms', 'Salida'],
];

const EASES: Ease[] = ['ease-out', 'ease-in-out', 'spring'];

const MENU_OPTIONS: DemoOption[] = [
  { id: 'press', label: 'Pulsar · 100 ms', icon: 'play' },
  { id: 'control', label: 'Control · 180 ms', icon: 'settings' },
  { id: 'float', label: 'Flotante · 280 ms', icon: 'sparkles' },
  { id: 'exit', label: 'Salida · 140 ms', icon: 'x' },
];

const SESSIONS: { id: string; label: string; icon: IconName; meta: string }[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder', meta: '3 archivos' },
  { id: 'git', label: 'Radar Git', icon: 'branch', meta: '1 rama' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal', meta: '4 activos' },
  { id: 'voz', label: 'Dictado por voz', icon: 'bot', meta: 'En pausa' },
];

type ToastState = 'hidden' | 'in' | 'out';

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

function Bank() {
  const [run, setRun] = useState(0);
  return (
    <div className="mov-bank">
      <div className="mov-bank-head">
        <DemoButton icon="play" onPress={() => setRun((n) => n + 1)}>Repetir</DemoButton>
        <span className="mov-note">Cada pista recorre el mismo trayecto con una combinación de duración y curva.</span>
      </div>
      <ul className="mov-tracks" aria-label="Banco de duraciones y curvas">
        {DURATIONS.flatMap(([dur, ms, name]) =>
          EASES.map((ease) => (
            <li key={`${dur}-${ease}`} className="mov-track">
              <div className="mov-track-label">
                <span className="mov-track-name">{name} · {ms}</span>
                <code className="spec-token">--ph-duration-{dur}</code>
                <code className="spec-token">--ph-{ease}</code>
              </div>
              <div className="mov-lane" aria-hidden="true">
                <div key={run} className="mov-runner" data-dur={dur} data-ease={ease}>
                  <span className="mov-dot" />
                </div>
              </div>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

function Floating() {
  const [state, setState] = useState<ToastState>('hidden');

  useEffect(() => {
    if (state !== 'out') return undefined;
    const id = window.setTimeout(() => setState('hidden'), 600);
    return () => window.clearTimeout(id);
  }, [state]);

  return (
    <div className="mov-floating">
      <div className="mov-float-col">
        <span className="mov-note">Menú: entra creciendo desde su control, sale más rápido.</span>
        <DemoSelect aria-label="Duración" options={MENU_OPTIONS} defaultSelectedKey="control" className="mov-select" />
      </div>
      <div className="mov-float-col">
        <span className="mov-note">Aviso: nace en su origen y se retira en 140 ms.</span>
        <div className="mov-stage">
          <DemoButton
            icon="bell"
            onPress={() => setState((s) => (s === 'in' ? 'out' : 'in'))}
          >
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
      </div>
    </div>
  );
}

export function MovimientoSpecimen() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [reduced, setReduced] = useState(false);
  const [sel, setSel] = useState('color');

  return (
    <div className="spec spec-root mov-root" data-theme={theme} data-reduced={reduced ? '' : undefined}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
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
            Simular movimiento reducido
          </label>
        </div>
      </div>

      <Section
        id="mov-banco"
        title="Duraciones y curvas"
        lede="Doce pistas: cuatro duraciones por tres curvas. Salir siempre es más rápido que entrar."
      >
        <Bank />
      </Section>

      <Section
        id="mov-presionar"
        title="Presionar"
        lede="Pulsar encoge el control a --ph-press-scale en --ph-duration-press y vuelve con --ph-duration-control."
      >
        <div className="mov-press">
          <DemoButton variant="primary">Retomar sesión</DemoButton>
          <DemoButton>Detener</DemoButton>
          <span className="mov-note">Mantén pulsado: escala 0,97.</span>
        </div>
      </Section>

      <Section
        id="mov-flotantes"
        title="Flotantes"
        lede="Menús y avisos entran creciendo desde su origen con curva de resorte y salen con ease-in-out."
      >
        <Floating />
      </Section>

      <Section
        id="mov-seleccion"
        title="Selección y hover"
        lede="El relleno cambia en --ph-duration-control; no se mueve nada más."
      >
        <div className="mov-list" role="group" aria-label="Sesiones">
          {SESSIONS.map((s) => (
            <DemoRow key={s.id} icon={s.icon} meta={s.meta} isSelected={sel === s.id} onChange={() => setSel(s.id)}>
              {s.label}
            </DemoRow>
          ))}
        </div>
      </Section>

      <Section
        id="mov-continuos"
        title="Indicadores de «Trabajando»"
        lede="Giro y pulso lento mientras hay actividad. Con movimiento reducido se quedan quietos y la palabra sigue diciendo el estado."
      >
        <div className="mov-indicators">
          <div className="mov-indicator">
            <span className="mov-indicator-title">Con movimiento</span>
            <div className="mov-indicator-row">
              <Spinner live />
              <span className="mov-pulse mov-live"><DemoStatus status="working" /></span>
            </div>
          </div>
          <div className="mov-indicator">
            <span className="mov-indicator-title">Estático</span>
            <div className="mov-indicator-row">
              <Spinner live={false} />
              <span className="mov-pulse"><DemoStatus status="working" /></span>
            </div>
          </div>
        </div>
      </Section>
    </div>
  );
}

const TABLA: [string, string, string, string][] = [
  ['Pulsar botón o fila', 'transform (escala)', 'press · luego control', 'ease-out'],
  ['Hover y selección', 'relleno (sin movimiento)', 'control', 'ease-out'],
  ['Menú o aviso entra', 'transform + opacity', 'float', 'spring'],
  ['Menú o aviso sale', 'transform + opacity', 'exit', 'ease-in-out'],
  ['Trabajando (giro)', 'transform (rotación)', 'continuo, lento', 'lineal'],
  ['Trabajando (pulso)', 'opacity', 'continuo, lento', 'ease-in-out'],
];

export function MovimientoTabla() {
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

export function MovimientoUso() {
  return (
    <Uso
      si={[
        {
          ejemplo: <DemoButton variant="primary">Pulsa y mantén</DemoButton>,
          texto: 'Animar solo transform y opacity: el botón se encoge con la escala y no recoloca nada.',
        },
        {
          ejemplo: <span className="mov-pulse mov-live"><DemoStatus status="working" /></span>,
          texto: 'Un pulso lento de opacity indica actividad; con movimiento reducido queda quieto.',
        },
      ]}
      no={[
        {
          ejemplo: <DemoButton className="mov-bad-width">Pasa el ratón</DemoButton>,
          texto: 'Animar ancho o alto en una interacción frecuente: reflujo del contenido en cada hover.',
        },
        {
          ejemplo: <span className="mov-bad-bounce"><DemoStatus status="done" /></span>,
          texto: 'Decorar: un rebote infinito sin estado que comunicar solo distrae.',
        },
      ]}
    />
  );
}

export function MovimientoTokens() {
  return (
    <TablaTokens
      label="Tokens de movimiento"
      filas={[
        ['duration-press', '100ms', '100ms', 'Pulsar un control: encoge.'],
        ['duration-control', '180ms', '180ms', 'Hover, selección y retorno del pulsado.'],
        ['duration-float', '280ms', '280ms', 'Entrada de menús, popovers y avisos.'],
        ['duration-exit', '140ms', '140ms', 'Salida de flotantes: más rápida que la entrada.'],
        ['ease-out', 'cubic-bezier(.22, 1, .36, 1)', 'cubic-bezier(.22, 1, .36, 1)', 'Controles: arranque vivo, final suave.'],
        ['ease-in-out', 'cubic-bezier(.65, 0, .35, 1)', 'cubic-bezier(.65, 0, .35, 1)', 'Salidas y pulso lento.'],
        ['ease-spring', 'linear(0 … 1.05 … 1)', 'linear(0 … 1.05 … 1)', 'Entrada de flotantes, con un leve rebasado.'],
        ['press-scale', '0.97', '0.97', 'Escala al pulsar; 1 con movimiento reducido.'],
      ]}
    />
  );
}

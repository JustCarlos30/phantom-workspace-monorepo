import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Section, TablaTokens, ThemePair, Uso } from './ColorKit';
import { DemoButton, DemoIconButton, DemoRow, DemoSelect, DemoStatus, DemoToast } from './FoundationKit';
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
          ejemplo: <DemoButton variant="primary">Pulsa y mantén</DemoButton>,
          texto: 'Animar solo relleno, opacidad y un desplazamiento corto: el control responde y nada se deforma.',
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

const SESSIONS: { id: string; label: string; icon: IconName; meta: string }[] = [
  { id: 'color', label: 'Rediseño del color', icon: 'folder', meta: '3 archivos' },
  { id: 'git', label: 'Radar Git', icon: 'branch', meta: '1 rama' },
  { id: 'docker', label: 'Servicios Docker', icon: 'terminal', meta: '4 activos' },
];

const CANDIDATES: { press: 'fill' | 'dim' | 'scale'; title: string; note: string; recommended?: boolean }[] = [
  {
    press: 'fill',
    title: 'Relleno',
    note: 'Como en macOS: el control se oscurece al instante y nada se mueve. Conviene a una interfaz densa de escritorio.',
    recommended: true,
  },
  {
    press: 'dim',
    title: 'Atenuar',
    note: 'Como los botones clásicos de iOS: el control baja su opacidad mientras lo pulsas. Conviene a botones sueltos sobre fondos lisos.',
  },
  {
    press: 'scale',
    title: 'Escala',
    note: 'Lo que había, propio de superficies táctiles grandes: el control se encoge un poco. En una lista densa deforma lo que rodea.',
  },
];

function Candidate({ press, title, note, recommended }: (typeof CANDIDATES)[number]) {
  return (
    <div className="mov-cand" data-press={press}>
      <div className="mov-cand-head">
        <h3 className="mov-cand-title">{title}</h3>
        {recommended && <span className="mov-cand-tag">Recomendado</span>}
      </div>
      <p className="mov-cand-note">{note}</p>
      <div className="mov-cand-pieces">
        <DemoButton variant="primary">Retomar sesión</DemoButton>
        <DemoButton>Detener</DemoButton>
        <DemoIconButton icon="bell" aria-label="Avisos" />
      </div>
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
      <Section id="mov-pr-pulsar" title="Tres candidatos" lede="Mantén pulsado para comparar: las mismas piezas, tres respuestas.">
        <div className="mov-cands">
          {CANDIDATES.map((c) => (
            <Candidate key={c.press} {...c} />
          ))}
        </div>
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
          texto: 'Oscurecer el relleno al instante: confirma la pulsación sin deformar nada.',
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
        ['fill-press', 'oklch(0.875 0.004 265)', 'oklch(0.235 0.006 265)', 'Relleno al pulsar (recomendado): instantáneo.'],
        ['press-dim', '0.6', '0.6', 'Opacidad al pulsar en «Atenuar».'],
        ['press-scale', '0.97', '0.97', 'Escala al pulsar en «Escala»; 1 con movimiento reducido.'],
        ['duration-press', '100ms', '100ms', 'Encoger al pulsar en «Escala».'],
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

type ToastPhase = 'entering' | 'visible' | 'exiting';
type ToastTone = 'success' | 'info' | 'warning';

interface ToastItem {
  id: number;
  phase: ToastPhase;
  tone: ToastTone;
  title: string;
  text: string;
}

const AVISOS: Pick<ToastItem, 'tone' | 'title' | 'text'>[] = [
  { tone: 'success', title: 'Sesión guardada', text: 'Rediseño del color · 3 archivos' },
  { tone: 'info', title: 'Rama actualizada', text: 'Radar Git · 1 rama' },
  { tone: 'warning', title: 'Servicio detenido', text: 'Servicios Docker · 4 activos' },
];

const MAX_TOASTS = 3;
const TOAST_LIFETIME = 4000;
/* Salida (140 ms) + recolocación (180 ms) con margen. */
const TOAST_REMOVE_AFTER = 500;

interface ToastActions {
  onClose: (id: number) => void;
  onRemove: (id: number) => void;
  onShown: (id: number) => void;
}

function ToastSlot({ toast, onClose, onRemove, onShown }: { toast: ToastItem } & ToastActions) {
  const closing = toast.phase === 'exiting';

  useEffect(() => {
    if (closing) return undefined;
    const id = window.setTimeout(() => onClose(toast.id), TOAST_LIFETIME);
    return () => window.clearTimeout(id);
  }, [closing, toast.id, onClose]);

  useEffect(() => {
    if (!closing) return undefined;
    const id = window.setTimeout(() => onRemove(toast.id), TOAST_REMOVE_AFTER);
    return () => window.clearTimeout(id);
  }, [closing, toast.id, onRemove]);

  return (
    <li className="mov-slot" data-state={toast.phase}>
      <div className="mov-slot-inner">
        <DemoToast
          tone={toast.tone}
          title={toast.title}
          state={toast.phase}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && toast.phase === 'entering') onShown(toast.id);
          }}
        >
          <span className="mov-toast-line">
            {toast.text}
            <DemoIconButton icon="x" size="sm" aria-label="Cerrar aviso" onPress={() => onClose(toast.id)} />
          </span>
        </DemoToast>
      </div>
    </li>
  );
}

function ToastCanvas({ toasts, onShow, ...actions }: { toasts: ToastItem[]; onShow: () => void } & ToastActions) {
  return (
    <div className="mov-canvas">
      <div className="mov-canvas-content">
        <DemoButton icon="bell" onPress={onShow}>Mostrar aviso</DemoButton>
        <div className="mov-canvas-list">
          {SESSIONS.map((s) => (
            <DemoRow key={s.id} icon={s.icon} meta={s.meta}>{s.label}</DemoRow>
          ))}
        </div>
      </div>
      <ul className="mov-toasts" aria-label="Avisos">
        {toasts.map((t) => (
          <ToastSlot key={t.id} toast={t} {...actions} />
        ))}
      </ul>
    </div>
  );
}

export function FlotantesSpecimen() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const show = useCallback(() => {
    counter.current += 1;
    const id = counter.current;
    const aviso = AVISOS[(id - 1) % AVISOS.length] ?? AVISOS[0]!;
    setToasts((list) => {
      const live = list.filter((t) => t.phase !== 'exiting');
      const overflow = live.length >= MAX_TOASTS ? (live[0]?.id ?? -1) : -1;
      return [
        ...list.map((t) => (t.id === overflow ? { ...t, phase: 'exiting' as const } : t)),
        { id, phase: 'entering' as const, ...aviso },
      ];
    });
  }, []);

  const close = useCallback((id: number) => {
    setToasts((list) => list.map((t) => (t.id === id && t.phase !== 'exiting' ? { ...t, phase: 'exiting' as const } : t)));
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const shown = useCallback((id: number) => {
    setToasts((list) => list.map((t) => (t.id === id && t.phase === 'entering' ? { ...t, phase: 'visible' as const } : t)));
  }, []);

  return (
    <Stage>
      <Section id="mov-fl-menu" title="Menú" lede="Crece desde su control, porque es ahí donde lo pediste, y se cierra más rápido de lo que se abrió.">
        <ThemePair>
          <DemoSelect aria-label="Sesión" options={MENU_OPTIONS} defaultSelectedKey="color" className="mov-select" />
        </ThemePair>
      </Section>

      <Section id="mov-fl-aviso" title="Aviso" lede="Nace desde el borde derecho, como las notificaciones del sistema, porque llega de fuera de lo que estás haciendo. Se apilan hasta tres y se retiran a los 4 s.">
        <ThemePair>
          <ToastCanvas toasts={toasts} onShow={show} onClose={close} onRemove={remove} onShown={shown} />
        </ThemePair>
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
          texto: 'Entrar desde el borde derecho: el aviso llega de fuera y se entiende de dónde viene.',
        },
        {
          ejemplo: <DemoSelect aria-label="Sesión" options={MENU_OPTIONS} defaultSelectedKey="git" className="mov-select" />,
          texto: 'Crecer desde el control y salir más rápido que entrar: el menú se va en cuanto eliges.',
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
        ['duration-control', '180ms', '180ms', 'Los avisos de abajo se recolocan.'],
        ['toast-shift', '1.5rem', '1.5rem', 'Desplazamiento del aviso desde el borde derecho.'],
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

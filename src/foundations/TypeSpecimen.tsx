import { useState } from 'react';
import { Segmented, THEME_OPTIONS, type Theme } from './ColorSpecimen';
import './specimen.css';

type Sans = 'onest' | 'figtree' | 'madefor';
type Mono = 'commit' | 'maple' | 'jetbrains';

const SANS: { value: Sans; label: string }[] = [
  { value: 'onest', label: 'Onest' },
  { value: 'figtree', label: 'Figtree' },
  { value: 'madefor', label: 'Wix Madefor' },
];

const MONO: { value: Mono; label: string }[] = [
  { value: 'commit', label: 'Commit Mono' },
  { value: 'maple', label: 'Maple Mono' },
  { value: 'jetbrains', label: 'JetBrains Mono' },
];

const ROLES = [
  { role: 'display', spec: '600 · 28/34 · −0,02em', text: 'Phantom Workspace: 3 misiones abiertas' },
  { role: 'title', spec: '600 · 20/26 · −0,015em', text: '¿Retomamos la sesión de diseño?' },
  { role: 'headline', spec: '600 · 16/22 · −0,01em', text: 'Año 2026 · Contexto del proyecto' },
  { role: 'body', spec: '400 · 14/20', text: 'Titi guardó 12 pendientes y la conversación de ayer; nada se perdió al cerrar.' },
  { role: 'control', spec: '500 · 14/20', text: 'Añadir terminal' },
  { role: 'support', spec: '400 · 13/18', text: 'Última actualización hace 7 min · rama main' },
  { role: 'micro', spec: '500 · 12/16 · 0,01em', text: 'PEQUEÑO · 48 KB · 0,5 s' },
  { role: 'code', spec: '400 · 13/20 · mono', text: 'git diff --stat src/foundations/' },
];

const CODE = `$ ls ~/proyectos/phantom-workspace/src
0O 1lI | => !== <= >=
const listo = estado !== 'error' && tokens >= 1024;
- --ph-ink: #000000;
+ --ph-ink: oklch(0.22 0.02 275);`;

const TIMES = [
  ['Rediseño del lienzo', '00:42:17', '128.430'],
  ['Radar Git', '00:07:05', '9.812'],
  ['Servicios Docker', '01:15:59', '41.006'],
  ['Dictado por voz', '00:00:48', '1.117'],
];

function InterfaceBlock() {
  return (
    <div>
      <h3 className="spec-panel-title">Sesiones recientes</h3>
      <ul className="spec-list" style={{ marginTop: 0 }}>
        <li>
          <span style={{ font: 'var(--ph-type-control)' }}>Ajustar tokens de color</span>
          <span className="spec-meta">hace 3 min</span>
        </li>
      </ul>
      <div className="spec-row" style={{ marginTop: 12 }}>
        <button type="button" className="spec-btn spec-btn-secondary">Retomar sesión</button>
      </div>
      <p className="spec-meta" style={{ margin: '8px 0 0' }}>Se reabren la terminal y el navegador.</p>
      <p className="spec-para">
        Phantom reúne terminales reales, el navegador interno y las sesiones de agentes sobre un lienzo
        por carpeta. Cuando vuelves a un proyecto, ¿qué necesitas primero? El contexto, los pendientes y
        las herramientas exactamente donde los dejaste, sin reconstruir nada a mano.
      </p>
    </div>
  );
}

export function TypeSpecimen() {
  const [theme, setTheme] = useState<Theme>('light');
  const [sans, setSans] = useState<Sans>('onest');
  const [mono, setMono] = useState<Mono>('commit');

  return (
    <div className="spec spec-root" data-theme={theme} data-sans={sans} data-mono={mono}>
      <div className="spec-controls">
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
        <Segmented label="Sans" options={SANS} value={sans} onChange={setSans} />
        <Segmented label="Mono" options={MONO} value={mono} onChange={setMono} />
      </div>

      <section className="spec-section" aria-labelledby="spec-t-roles">
        <h2 className="spec-h" id="spec-t-roles">Escala de roles</h2>
        <p className="spec-lede">Tamaños fijos en rem; la jerarquía sale del tamaño y el peso.</p>
        <div className="spec-roles">
          {ROLES.map((r) => (
            <div key={r.role} className="spec-role">
              <div>
                <div style={{ font: 'var(--ph-type-control)' }}>{r.role}</div>
                <div className="spec-meta">{r.spec}</div>
              </div>
              <div
                style={{ font: `var(--ph-type-${r.role})`, letterSpacing: `var(--ph-tracking-${r.role})` }}
              >
                {r.text}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-t-sans">
        <h2 className="spec-h" id="spec-t-sans">Las tres sans</h2>
        <p className="spec-lede">Mismo bloque de interfaz con cada familia.</p>
        <div className="spec-compare">
          {SANS.map((s) => (
            <div key={s.value} data-sans={s.value}>
              <p className="spec-meta" style={{ margin: '0 0 8px' }}>{s.label}</p>
              <InterfaceBlock />
            </div>
          ))}
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-t-mono">
        <h2 className="spec-h" id="spec-t-mono">Las tres mono</h2>
        <p className="spec-lede">Terminal y código: ambigüedades, ligaduras, rutas y diff.</p>
        <div className="spec-compare">
          {MONO.map((m) => (
            <div key={m.value} data-mono={m.value}>
              <p className="spec-meta" style={{ margin: '0 0 8px' }}>{m.label}</p>
              <pre className="spec-term" tabIndex={0} aria-label={`Ejemplo en ${m.label}`}>{CODE}</pre>
            </div>
          ))}
        </div>
      </section>

      <section className="spec-section" aria-labelledby="spec-t-num">
        <h2 className="spec-h" id="spec-t-num">Cifras tabulares</h2>
        <p className="spec-lede">Ejemplo con datos sintéticos.</p>
        <div style={{ overflowX: 'auto' }}>
          <table className="spec-num">
            <thead>
              <tr>
                <th scope="col">Sesión</th>
                <th scope="col" className="spec-r">Tiempo</th>
                <th scope="col" className="spec-r">Tokens</th>
              </tr>
            </thead>
            <tbody>
              {TIMES.map(([name, time, tokens]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="spec-r">{time}</td>
                  <td className="spec-r">{tokens}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

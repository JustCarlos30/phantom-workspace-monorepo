import { useState } from 'react';
import { Button } from '../components/Button/Button';
import { Chip } from '../components/Chip/Chip';
import { Kbd } from '../components/Kbd/Kbd';
import { Row, RowItem, RowList } from '../components/Row/Row';
import { SegmentedControl, type SegmentedOption } from '../components/SegmentedControl/SegmentedControl';
import { Status } from '../components/Status/Status';
import { Surface } from '../components/Surface/Surface';
import { Tab, TabList, TabPanel, Tabs } from '../components/Tabs/Tabs';
import { TextField } from '../components/TextField/TextField';
import { Section, type PairTheme } from './ColorKit';
import './tipografia.specimen.css';

type Sans = 'onest' | 'figtree' | 'madefor';
type Mono = 'commit' | 'maple' | 'jetbrains';

const THEMES: SegmentedOption<PairTheme>[] = [
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
];

const SANS: SegmentedOption<Sans>[] = [
  { id: 'onest', label: 'Onest' },
  { id: 'figtree', label: 'Figtree' },
  { id: 'madefor', label: 'Wix Madefor' },
];

const MONO: SegmentedOption<Mono>[] = [
  { id: 'commit', label: 'Commit Mono' },
  { id: 'maple', label: 'Maple Mono' },
  { id: 'jetbrains', label: 'JetBrains Mono' },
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
- --ph-ink: oklch(0 0 0);
+ --ph-ink: oklch(0.22 0.02 275);`;

const TIMES = [
  ['Rediseño del lienzo', '00:42:17', '128.430'],
  ['Radar Git', '00:07:05', '9.812'],
  ['Servicios Docker', '01:15:59', '41.006'],
  ['Dictado por voz', '00:00:48', '1.117'],
];

function Control<T extends string>({ id, label, options, value, onChange }: {
  id: string;
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="tipo-control">
      <span className="tipo-control-label" id={id}>{label}</span>
      <SegmentedControl aria-labelledby={id} options={options} value={value} onChange={onChange} />
    </div>
  );
}

/** Escena corta con componentes reales: toman la familia de los tokens, así que cambian con los conmutadores. */
function Escena() {
  return (
    <div className="tipo-scene">
      <Surface plane="flat" radius="panel" inset="panel">
        <Surface.Header
          headingLevel={4}
          title="Sesiones recientes"
          meta="3 abiertas"
          actions={<Button size="sm" icon="plus">Añadir terminal</Button>}
        />
        <RowList aria-label="Sesiones recientes" defaultSelectedKeys={['tokens']} disallowEmptySelection>
          <RowItem id="tokens" status="working" live meta="hace 3 min">Ajustar tokens de color</RowItem>
          <RowItem id="git" status="attention" meta="hace 12 min">Radar Git: 2 ramas sin subir</RowItem>
          <RowItem id="docker" status="done" meta="ayer">Servicios Docker</RowItem>
        </RowList>
        <div className="tipo-line">
          <Chip icon="branch">feature/vidrio</Chip>
          <Chip variant="outline">Fable 5.2</Chip>
          <Status status="working" live />
          <Kbd keys={['⌘', 'K']} label="Comando K" />
        </div>
      </Surface>

      <Surface plane="flat" radius="panel" inset="panel">
        <Tabs defaultSelectedKey="terminal">
          <TabList aria-label="Vistas de la sesión">
            <Tab id="terminal" icon="terminal">Terminal</Tab>
            <Tab id="cambios" count={14}>Cambios</Tab>
          </TabList>
          <TabPanel id="terminal">
            <Surface plane="well" radius="group" inset="group">
              <pre className="tipo-code" tabIndex={0} aria-label="Terminal de ejemplo">{'$ git status --short\n M src/foundations/tokens.css\n?? src/foundations/tipografia.specimen.css'}</pre>
            </Surface>
          </TabPanel>
          <TabPanel id="cambios">
            <p className="tipo-support">14 archivos cambiados en feature/vidrio respecto a main.</p>
          </TabPanel>
        </Tabs>
        <TextField label="Carpeta del proyecto" description="Ruta absoluta en esta máquina." icon="folder" mono defaultValue="~/proyectos/phantom-workspace" />
      </Surface>
    </div>
  );
}

function InterfaceBlock() {
  return (
    <Surface plane="flat" radius="group" inset="group">
      <p className="tipo-block-title">Sesiones recientes</p>
      <Row meta="hace 3 min">Ajustar tokens de color</Row>
      <div className="tipo-line">
        <Button>Retomar sesión</Button>
      </div>
      <p className="tipo-support">Se reabren la terminal y el navegador.</p>
      <p className="tipo-para">
        Phantom reúne terminales reales, el navegador interno y las sesiones de agentes sobre un lienzo
        por carpeta. Cuando vuelves a un proyecto, ¿qué necesitas primero? El contexto, los pendientes y
        las herramientas exactamente donde los dejaste, sin reconstruir nada a mano.
      </p>
    </Surface>
  );
}

export function TypeSpecimen() {
  const [theme, setTheme] = useState<PairTheme>('dark');
  const [sans, setSans] = useState<Sans>('onest');
  const [mono, setMono] = useState<Mono>('commit');

  return (
    <div className="spec spec-root" data-theme={theme} data-sans={sans} data-mono={mono}>
      <div className="tipo-controls">
        <Control id="tipo-c-tema" label="Tema" options={THEMES} value={theme} onChange={setTheme} />
        <Control id="tipo-c-sans" label="Sans" options={SANS} value={sans} onChange={setSans} />
        <Control id="tipo-c-mono" label="Mono" options={MONO} value={mono} onChange={setMono} />
      </div>

      <Section id="spec-t-roles" title="Escala de roles" lede="Tamaños fijos en rem; la jerarquía sale del tamaño y el peso.">
        <div className="tipo-roles">
          {ROLES.map((r) => (
            <div key={r.role} className="tipo-role">
              <div>
                <div className="tipo-role-name">{r.role}</div>
                <div className="tipo-meta">{r.spec}</div>
              </div>
              <div className="tipo-sample" data-role={r.role}>{r.text}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="spec-t-uso" title="En uso" lede="Componentes reales con la sans y la mono elegidas arriba: cabecera, filas, chips, pestañas, terminal y campo.">
        <Escena />
      </Section>

      <Section id="spec-t-sans" title="Las tres sans" lede="Mismo bloque de interfaz con cada familia.">
        <div className="tipo-compare">
          {SANS.map((s) => (
            <div key={s.id} className="tipo-candidate" data-sans={s.id}>
              <p className="tipo-meta">{s.label}</p>
              <InterfaceBlock />
            </div>
          ))}
        </div>
      </Section>

      <Section id="spec-t-mono" title="Las tres mono" lede="Terminal y código: ambigüedades, ligaduras, rutas y diff.">
        <div className="tipo-compare">
          {MONO.map((m) => (
            <div key={m.id} className="tipo-candidate" data-mono={m.id}>
              <p className="tipo-meta">{m.label}</p>
              <Surface plane="well" radius="group" inset="group">
                <pre className="tipo-code" tabIndex={0} aria-label={`Ejemplo en ${m.label}`}>{CODE}</pre>
              </Surface>
            </div>
          ))}
        </div>
      </Section>

      <Section id="spec-t-num" title="Cifras tabulares" lede="Ejemplo con datos sintéticos.">
        <div className="tipo-scroll">
          <table className="tipo-num">
            <thead>
              <tr>
                <th scope="col">Sesión</th>
                <th scope="col" data-align="end">Tiempo</th>
                <th scope="col" data-align="end">Tokens</th>
              </tr>
            </thead>
            <tbody>
              {TIMES.map(([name, time, tokens]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td data-align="end">{time}</td>
                  <td data-align="end">{tokens}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

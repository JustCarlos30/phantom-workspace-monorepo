/**
 * Objetos del lienzo con datos de este repositorio: las fotos son capturas del Storybook levantado con
 * `env up vista` (2026-12-04), las sesiones son las de `session/fixtures` y las URLs siguen §4 de
 * `docs/INVENTARIO.md` (`<sesión>.<proyecto>.localhost`, 6006 para «En vivo»).
 */
import * as sessions from '../../session/__stories__/fixtures';
import mesa from './assets/mesa.webp';
import sessionDefault from './assets/session-default.webp';
import sessionPermission from './assets/session-permission.webp';
import sessionReview from './assets/session-review.webp';
import sessionVerifying from './assets/session-verifying.webp';
import sessionDocs from './assets/sessionnode-docs.webp';
import topbar from './assets/topbar.webp';
import { ownerOf, type BrowserObject, type CommentThread, type ImageObject, type NoteObject } from '../objects';

const PROJECT = 'phantom-workspace-refactor';
const NOW = Date.parse('2026-12-04T15:00:00Z');
const minutesAgo = (minutes: number) => NOW - minutes * 60_000;

export const owners = {
  working: ownerOf(sessions.working),
  review: ownerOf(sessions.review),
  permission: ownerOf(sessions.permission),
  verifying: ownerOf(sessions.verifying),
  pendingClose: ownerOf(sessions.pendingClose),
};

const shot = (src: string, age: string) => ({ src, width: 1280, height: 800, age });
const sessionUrl = (slug: string, story: string) => `http://${slug}.${PROJECT}.localhost/?path=/story/${story}`;

/* ---------- Hilos ---------- */

export const liveThreads: CommentThread[] = [
  {
    id: 't1',
    at: { x: 0.27, y: 0.165 },
    author: 'Carlos',
    text: 'En la banda media el motivo se corta a media palabra: «Bash · npm install react-markdown».',
    age: '25 min',
    replies: 1,
    assignee: { kind: 'session', title: sessions.working.title },
    outcome: { tone: 'working', word: 'Trabajando' },
  },
  {
    id: 't2',
    at: { x: 0.45, y: 0.9 },
    author: 'Carlos',
    text: 'La línea de Phantom tapa la última fila de nodos al ajustar.',
    age: '12 min',
  },
  {
    id: 't3',
    at: { x: 0.82, y: 0.16 },
    author: 'Carlos',
    text: 'Verificando se lee igual que Trabajando desde lejos.',
    age: '1 h',
    assignee: { kind: 'titi', title: 'Titi' },
    outcome: { tone: 'attention', word: 'Para revisar' },
  },
  {
    id: 't4',
    author: 'Carlos',
    text: 'Los nodos amarillos no decían por qué estaban amarillos.',
    age: 'ayer',
    assignee: { kind: 'session', title: 'Nodo de sesión con tres bandas' },
    resolved: true,
  },
];

/* ---------- Navegadores ---------- */

export const live: BrowserObject = {
  id: 'browser-live',
  kind: 'browser',
  title: 'Examples / Mesa',
  url: 'http://127.0.0.1:6006/?path=/story/examples-mesa--default',
  source: 'live',
  snapshot: shot(mesa, '2 min'),
  canBack: true,
  seenAt: minutesAgo(2),
  threads: liveThreads,
};

/** La vista de la sesión que hace el nodo, levantada con `env up vista`. */
export const sessionView: BrowserObject = {
  id: 'browser-working',
  kind: 'browser',
  title: 'SessionNode · Default',
  url: sessionUrl('nodo-de-sesion', 'patterns-session-sessionnode--default'),
  source: 'session',
  owner: owners.working,
  viewKey: 'vista',
  preview: { state: 'ready', service: 'vista', detail: 'puerto 32774' },
  snapshot: shot(sessionDefault, '1 min'),
  canBack: true,
  seenAt: minutesAgo(1),
  threads: [
    {
      id: 'w1',
      at: { x: 0.52, y: 0.55 },
      author: 'Carlos',
      text: 'Este bloque de pasos ocupa media tarjeta; pliégalo tras tres.',
      age: '4 min',
    },
  ],
};

export const reviewView: BrowserObject = {
  id: 'browser-review',
  kind: 'browser',
  title: 'SessionNode · Review',
  url: sessionUrl('tipografia-onest', 'patterns-session-sessionnode--review'),
  source: 'session',
  owner: owners.review,
  viewKey: 'vista',
  preview: { state: 'ready', service: 'vista', detail: 'puerto 32781' },
  snapshot: shot(sessionReview, '6 min'),
  seenAt: minutesAgo(6),
  threads: [],
};

export const permissionView: BrowserObject = {
  id: 'browser-permission',
  kind: 'browser',
  title: 'SessionNode · Permission',
  url: sessionUrl('migrar-tokens-v3', 'patterns-session-sessionnode--permission'),
  source: 'session',
  owner: owners.permission,
  viewKey: 'vista',
  preview: { state: 'ready', service: 'vista', detail: 'puerto 32779' },
  snapshot: shot(sessionPermission, '9 min'),
  seenAt: minutesAgo(9),
  threads: [],
};

/** La más vieja: al abrir la quinta vista se durmió. */
export const asleepView: BrowserObject = {
  id: 'browser-verifying',
  kind: 'browser',
  title: 'SessionNode · Verifying',
  url: sessionUrl('pty-resize-wayland', 'patterns-session-sessionnode--verifying'),
  source: 'session',
  owner: owners.verifying,
  viewKey: 'vista',
  preview: { state: 'asleep', service: 'vista', detail: 'Se durmió hace 18 min: había 4 vistas vivas' },
  snapshot: shot(sessionVerifying, '18 min'),
  seenAt: minutesAgo(40),
  threads: [],
};

export const startingView: BrowserObject = {
  id: 'browser-starting',
  kind: 'browser',
  title: 'Storybook de la sesión',
  url: sessionUrl('storybook-por-sesion', ''),
  source: 'session',
  owner: owners.pendingClose,
  viewKey: 'vista',
  preview: { state: 'starting', service: 'vista', detail: 'Instalando dependencias · imagen por lockfile 3f9c2a1' },
  seenAt: minutesAgo(0),
  threads: [],
};

export const failedView: BrowserObject = {
  ...startingView,
  id: 'browser-failed',
  preview: { state: 'failed', service: 'vista', detail: 'Bind for 127.0.0.1:6006 failed: port is already allocated' },
};

export const loadingPage: BrowserObject = {
  id: 'browser-docs',
  kind: 'browser',
  title: 'SessionNode · Docs',
  url: 'http://127.0.0.1:6006/?path=/docs/patterns-session-sessionnode--docs',
  source: 'web',
  loading: true,
  snapshot: shot(sessionDocs, 'ahora'),
  canBack: true,
  canForward: true,
  seenAt: minutesAgo(0),
  threads: [],
};

/* ---------- Notas ---------- */

export const attachedNote: NoteObject = {
  id: 'note-vista',
  kind: 'note',
  owner: owners.working,
  updated: '8 min',
  markdown: `# Antes de integrar la vista por sesión

- [x] \`env up vista\` responde en un puerto libre
- [x] La app detecta la URL y abre el panel
- [ ] Nombre estable: \`<sesión>.<proyecto>.localhost\`
- [ ] Dormir la más vieja al pasar de **4**

> El 6006 sigue siendo de \`storybook\`: no lo toques.

Ver §4 del [inventario](docs/INVENTARIO.md).`,
  threads: [
    {
      id: 'n1',
      author: 'Carlos',
      text: '¿El tope de 4 cuenta «En vivo»?',
      age: '5 min',
      replies: 2,
      resolved: true,
      assignee: { kind: 'titi', title: 'Titi' },
    },
  ],
};

export const looseNote: NoteObject = {
  id: 'note-titi',
  kind: 'note',
  updated: 'ayer',
  markdown: `# Para Titi

Agrupar por **misión**, no por tipo: \`arrange --by\` aún no lo admite.

1. Cerrar lo que sobra pide mi sí
2. Los restos de corridas no son ramas
3. Avisar de un estado, nunca de un evento`,
  threads: [],
};

/* ---------- Imágenes ---------- */

export const pastedImage: ImageObject = {
  id: 'image-topbar',
  kind: 'image',
  src: topbar,
  alt: 'Barra superior: carpeta phantom_workspace_refactor, rama sidebar con su flecha y zoom al 100 %',
  width: 560,
  height: 100,
  origin: 'pasted',
  source: 'Captura de pantalla 2026-12-04 08-50.png',
  why: 'La rama se apaga demasiado junto al proyecto',
  age: '3 min',
  threads: [
    {
      id: 'i1',
      at: { x: 0.53, y: 0.5 },
      author: 'Carlos',
      text: '¿Rama en tinta 2 y el chevron solo al pasar?',
      age: '3 min',
    },
  ],
};

export const sessionImage: ImageObject = {
  id: 'image-permission',
  kind: 'image',
  src: sessionPermission,
  alt: 'Nodo «Migrar tokens de V3» pidiendo permiso para rm -rf tokens/ style-dictionary.config.mjs',
  width: 1280,
  height: 800,
  origin: 'pasted',
  source: 'Captura de pantalla 2026-12-04 08-50-2.png',
  why: 'Así se ve un permiso que puede romper algo',
  owner: owners.permission,
  age: '10 min',
  threads: [],
};

export const linkedImage: ImageObject = {
  id: 'image-link',
  kind: 'image',
  src: sessionDocs,
  alt: 'Página de documentación de SessionNode con el índice de estados a la derecha',
  width: 1280,
  height: 800,
  origin: 'link',
  source: 'http://127.0.0.1:6006/?path=/docs/patterns-session-sessionnode--docs',
  age: 'ayer',
  threads: [],
};

/* ---------- Preguntar ---------- */

/** Respondida: la pregunta sobre la captura de la barra, con lo que se ve en ella. */
export const askAnswered: NoteObject = {
  id: 'ask-topbar',
  kind: 'note',
  updated: '1 min',
  ask: {
    question: '¿Por qué la rama se lee menos que el proyecto?',
    state: 'answered',
    about: { id: pastedImage.id, kind: 'image', title: pastedImage.source ?? 'Captura' },
    by: 'Claude · haiku',
  },
  markdown: `La rama **sidebar** va en tinta 3 y a tamaño de apoyo, y el proyecto en tinta 1 y negrita: la diferencia es de dos pasos a la vez.

- Subirla a tinta 2 basta para que se lea sin competir.
- El chevron pesa lo mismo que el texto; si solo aparece al pasar, la rama gana aire.`,
  threads: [],
};

/** Preguntando: el turno sobre la vista de la sesión sigue en marcha. */
export const askAsking: NoteObject = {
  id: 'ask-view',
  kind: 'note',
  updated: 'ahora',
  ask: { question: '¿Qué estado enseña esta vista y por qué?', state: 'asking', about: { id: sessionView.id, kind: 'browser', title: sessionView.title } },
  markdown: '',
  threads: [],
};

/** Falló: el error del turno, tal cual. */
export const askFailed: NoteObject = {
  id: 'ask-group',
  kind: 'note',
  updated: '3 min',
  ask: {
    question: '¿Qué le falta a esta misión para integrarse?',
    state: 'failed',
    about: { id: 'g-lienzo', kind: 'group', title: 'Sesiones en el lienzo' },
    reason: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
  },
  markdown: '',
  threads: [],
};

/** Una respuesta ya colgada de una sesión: entra en su contexto como cualquier nota. */
export const askAttached: NoteObject = { ...askAnswered, id: 'ask-topbar-attached', owner: owners.working };

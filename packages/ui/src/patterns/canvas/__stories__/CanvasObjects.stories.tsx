import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { SESSION_NODE_SIZE, SessionNode } from '../../session/SessionNode';
import * as sessions from '../../session/__stories__/fixtures';
import { BrowserNode, PreviewRow } from '../BrowserNode';
import { CompareNode } from '../CompareNode';
import { GroupNode } from '../GroupNode';
import { ImageNode, imageNodeSize } from '../ImageNode';
import { NoteNode } from '../NoteNode';
import * as fx from './objectFixtures';
import { askNote, OBJECT_NODE_SIZE, placeBeside, settleAsk, type BrowserObject, type Box, type CommentThread, type NoteObject } from '../objects';
import { OwnerLine } from '../OwnerLine';
import type { CanvasDetail } from '../types';

/** Zoom con el que se enseña cada banda: lejos < 60 % ≤ media < 120 % ≤ cerca. */
const ZOOM: Record<CanvasDetail, number> = { far: 0.4, mid: 0.8, near: 1 };
const DETAILS: CanvasDetail[] = ['far', 'mid', 'near'];

/** El objeto en su caja del plano, a la escala del lienzo. */
function Plane({ size, zoom, children }: { size: { width: number; height: number }; zoom: number; children: ReactNode }) {
  const box: CSSProperties = { width: size.width * zoom, height: size.height * zoom, flex: 'none' };
  const plane: CSSProperties = { ...size, transform: `scale(${zoom})`, transformOrigin: '0 0' };
  return (
    <div style={box}>
      <div style={plane}>{children}</div>
    </div>
  );
}

const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 32, padding: 32 };

/* Los hilos responden como lo haría el host: encargar pasa a la sesión dueña; resolver lo cierra. */
function useThreads(initial: CommentThread[], owner?: string) {
  const [threads, setThreads] = useState(initial);
  return {
    threads,
    handlers: {
      onAssign: (id: string) =>
        setThreads((list) => list.map((t) => (t.id === id ? { ...t, assignee: { kind: owner ? 'session' : 'titi', title: owner ?? 'Titi' }, outcome: { tone: 'working', word: 'Trabajando' } } : t))),
      onResolve: (id: string) => setThreads((list) => list.map((t) => (t.id === id ? { ...t, resolved: true } : t))),
    } as const,
  };
}

function LiveBrowser({ browser, detail, threadsOpen = false }: { browser: BrowserObject; detail: CanvasDetail; threadsOpen?: boolean }) {
  const { threads, handlers } = useThreads(browser.threads, browser.owner?.title);
  const [active, setActive] = useState<string>();
  const [open, setOpen] = useState(threadsOpen);
  const [current, setCurrent] = useState(browser);
  return (
    <Plane size={OBJECT_NODE_SIZE.browser} zoom={ZOOM[detail]}>
      <BrowserNode
        browser={{ ...current, threads }}
        detail={detail}
        threadsOpen={open}
        onThreadsOpenChange={setOpen}
        activeThread={active}
        onPinPick={(id) => {
          setActive(id);
          setOpen(true);
        }}
        threadHandlers={handlers}
        onNavigate={(url) => setCurrent((b) => ({ ...b, url, loading: true }))}
        onReload={() => setCurrent((b) => ({ ...b, loading: !b.loading }))}
        onAction={(action) => {
          if (action === 'wake') setCurrent((b) => ({ ...b, preview: b.preview && { ...b.preview, state: 'ready', detail: undefined } }));
          if (action === 'sleep') setCurrent((b) => ({ ...b, preview: b.preview && { ...b.preview, state: 'asleep' } }));
        }}
      />
    </Plane>
  );
}

const BROWSERS = {
  live: fx.live,
  sessionView: fx.sessionView,
  starting: fx.startingView,
  asleep: fx.asleepView,
  failed: fx.failedView,
  loading: fx.loadingPage,
} satisfies Record<string, BrowserObject>;

interface FrameProps {
  browser: keyof typeof BROWSERS;
  detail: CanvasDetail;
  threadsOpen?: boolean;
}

/** El nodo de navegador, vivo. Las demás piezas tienen su propia story. */
function Frame({ browser, detail, threadsOpen }: FrameProps) {
  return <LiveBrowser key={`${browser}-${detail}`} browser={BROWSERS[browser]} detail={detail} threadsOpen={threadsOpen} />;
}

const meta = {
  title: 'Patterns/Canvas Objects',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: { browser: 'live', detail: 'near', threadsOpen: false },
  argTypes: {
    browser: { control: 'select', options: Object.keys(BROWSERS) },
    detail: { control: 'inline-radio', options: DETAILS },
    threadsOpen: { control: 'boolean' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** «En vivo»: el servicio del proyecto en la rama base, con sus comentarios clavados. */
export const Default: Story = {};
export const Playground: Story = {};
/** Los hilos abiertos: qué se pidió, a quién se encargó y cómo acabó; los resueltos se pliegan. */
export const Comments: Story = { args: { threadsOpen: true } };
/** Vista de una sesión: chip «de <sesión>» con el punto de su estado y el host por sesión. */
export const SessionView: Story = { args: { browser: 'sessionView' } };
/** Levantando: el servicio arranca; no hay foto que enseñar todavía. */
export const Starting: Story = { args: { browser: 'starting' } };
/** Dormida: había 4 vistas vivas y era la más vieja. La foto se apaga y queda «Despertar». */
export const Asleep: Story = { args: { browser: 'asleep' } };
/** El servicio no arrancó: el motivo literal de Docker, Reintentar y el registro. */
export const Failed: Story = { args: { browser: 'failed' } };
/** Una página cualquiera, cargando. */
export const Loading: Story = { args: { browser: 'loading' } };

/** Las tres bandas de cada objeto, una caja: al cruzar un umbral cambia lo que cuenta, no dónde está. */
export const Bands: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={row}>
        {DETAILS.map((detail) => (
          <LiveBrowser key={detail} browser={fx.sessionView} detail={detail} />
        ))}
      </div>
      <div style={row}>
        {DETAILS.map((detail) => (
          <Plane key={detail} size={OBJECT_NODE_SIZE.note} zoom={ZOOM[detail]}>
            <NoteNode note={fx.attachedNote} detail={detail} />
          </Plane>
        ))}
        {DETAILS.map((detail) => (
          <Plane key={detail} size={imageNodeSize(fx.sessionImage)} zoom={ZOOM[detail]}>
            <ImageNode image={fx.sessionImage} detail={detail} />
          </Plane>
        ))}
      </div>
    </div>
  ),
};

/** Lejos se reconoce cada objeto por su foto o su título, con el chip de su sesión y los comentarios abiertos. */
export const Far: Story = {
  render: () => (
    <div style={row}>
      {[fx.live, fx.sessionView, fx.asleepView, fx.startingView].map((browser) => (
        <LiveBrowser key={browser.id} browser={browser} detail="far" />
      ))}
    </div>
  ),
};

/** Nota colgada de una sesión: entra en su contexto. Markdown con tareas, cita, código y enlace. */
export const NoteAttached: Story = {
  render: () => (
    <Plane size={OBJECT_NODE_SIZE.note} zoom={1}>
      <NoteNode note={fx.attachedNote} threadsOpen />
    </Plane>
  ),
};

/** Nota suelta: la lee Titi. */
export const NoteLoose: Story = {
  render: () => (
    <Plane size={OBJECT_NODE_SIZE.note} zoom={1}>
      <NoteNode note={fx.looseNote} />
    </Plane>
  ),
};

/** Recién creada con N: empieza editando. ⌘↵ o Esc la deja. */
export const NoteEditing: Story = {
  render: function Render() {
    const [note, setNote] = useState(fx.looseNote);
    return (
      <Plane size={OBJECT_NODE_SIZE.note} zoom={1}>
        <NoteNode note={note} defaultEditing onChange={(markdown) => setNote((current) => ({ ...current, markdown }))} />
      </Plane>
    );
  },
};

/** Imagen pegada en el lienzo, con su «por qué» y un comentario clavado. */
export const ImagePasted: Story = {
  render: function Render() {
    const { threads, handlers } = useThreads(fx.pastedImage.threads);
    const [open, setOpen] = useState(false);
    return (
      <Plane size={imageNodeSize(fx.pastedImage)} zoom={1}>
        <ImageNode image={{ ...fx.pastedImage, threads }} threadHandlers={handlers} threadsOpen={open} onThreadsOpenChange={setOpen} onPinPick={() => setOpen(true)} />
      </Plane>
    );
  },
};

/** Imagen pegada sobre una sesión: lleva su chip y entra en su contexto. */
export const ImageOnSession: Story = {
  render: () => (
    <div style={row}>
      <Plane size={imageNodeSize(fx.sessionImage)} zoom={1}>
        <ImageNode image={fx.sessionImage} />
      </Plane>
      <Plane size={imageNodeSize(fx.linkedImage)} zoom={1}>
        <ImageNode image={fx.linkedImage} />
      </Plane>
    </div>
  ),
};

/** «Comparar»: En vivo y tres sesiones a la misma ruta. Una se durmió al pasar el tope de 4 vistas vivas. */
export const Compare: Story = {
  render: function Render() {
    const [views, setViews] = useState([fx.live, fx.sessionView, fx.reviewView, fx.asleepView]);
    const [synced, setSynced] = useState(true);
    return (
      <Plane size={OBJECT_NODE_SIZE.compare} zoom={0.9}>
        <CompareNode
          views={views}
          synced={synced}
          onSyncedChange={setSynced}
          onWake={(id) => setViews((list) => list.map((v) => (v.id === id ? { ...v, seenAt: Date.now(), preview: v.preview && { ...v.preview, state: 'ready' } } : v)))}
          onRemove={(id) => setViews((list) => list.filter((v) => v.id !== id))}
        />
      </Plane>
    );
  },
};

/** Comparar desde media distancia: solo las fotos y quién es cada una. */
export const CompareMid: Story = {
  render: () => (
    <Plane size={OBJECT_NODE_SIZE.compare} zoom={0.6}>
      <CompareNode views={[fx.live, fx.sessionView, fx.reviewView, fx.asleepView]} detail="mid" />
    </Plane>
  ),
};

/** La fila «Vista previa» que va en la sesión, en sus cuatro fases. Lleva al navegador. */
export const PreviewRows: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: 488, padding: 16 }}>
      <PreviewRow preview={{ state: 'starting', service: 'vista', detail: 'Instalando dependencias' }} />
      <PreviewRow preview={{ state: 'ready', service: 'vista' }} host="nodo-de-sesion.phantom-workspace-refactor.localhost" />
      <PreviewRow preview={{ state: 'asleep', service: 'vista', detail: 'hace 18 min' }} />
      <PreviewRow preview={{ state: 'failed', service: 'vista', detail: 'El puerto 6006 está ocupado' }} />
    </div>
  ),
};

/**
 * En el lienzo: la sesión y lo suyo. El navegador y la nota nacen a su derecha (`placeBeside`), nunca en
 * (0,0). Pasa el cursor por uno o pulsa para elegirlo: aparece la línea hasta su sesión.
 */
export const OnCanvas: Story = {
  parameters: { layout: 'fullscreen' },
  render: function Render() {
    const zoom = 0.5;
    const session: Box = { x: 40, y: 40, ...SESSION_NODE_SIZE };
    const browser = placeBeside(session, OBJECT_NODE_SIZE.browser);
    const note = placeBeside(session, OBJECT_NODE_SIZE.note, [browser]);
    const image = { x: note.x + note.width + 48, y: note.y, ...imageNodeSize(fx.pastedImage) };
    const [hover, setHover] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>('note');
    const lineFor = (id: string, box: Box) =>
      hover === id || selected === id ? <OwnerLine key={id} from={box} to={session} mode={selected === id ? 'selected' : 'hover'} /> : null;
    const at = (box: Box): CSSProperties => ({ position: 'absolute', left: box.x, top: box.y, width: box.width, height: box.height });
    return (
      <div style={{ width: '100%', height: '100vh', overflow: 'hidden', background: 'var(--ph-canvas)' }}>
        <div style={{ position: 'relative', width: 2000, height: 1400, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
          {lineFor('browser', browser)}
          {lineFor('note', note)}
          <div style={at(session)}>
            <SessionNode session={sessions.working} detail="far" />
          </div>
          <div style={at(browser)} onClick={() => setSelected('browser')}>
            <BrowserNode browser={fx.sessionView} detail="far" selected={selected === 'browser'} onLink={(on) => setHover(on ? 'browser' : null)} />
          </div>
          <div style={at(note)} onClick={() => setSelected('note')}>
            <NoteNode note={fx.attachedNote} detail="far" selected={selected === 'note'} onLink={(on) => setHover(on ? 'note' : null)} />
          </div>
          <div style={at(image)} onClick={() => setSelected(null)}>
            <ImageNode image={fx.pastedImage} detail="far" />
          </div>
        </div>
      </div>
    );
  },
};

/* ---------- Preguntar ---------- */

/**
 * Las tres fases de una respuesta: preguntando, respondida y falló. La respuesta se titula con su pregunta,
 * dice sobre qué objeto se hizo y es una nota más: la última ya cuelga de una sesión y entra en su contexto.
 */
export const AskStates: Story = {
  render: () => (
    <div style={row}>
      {[fx.askAsking, fx.askAnswered, fx.askFailed, fx.askAttached].map((note) => (
        <Plane key={note.id} size={OBJECT_NODE_SIZE.note} zoom={0.8}>
          <NoteNode note={note} />
        </Plane>
      ))}
    </div>
  ),
};

/** Desde lejos, una respuesta se reconoce por su pregunta y su fase. */
export const AskFar: Story = {
  render: () => (
    <div style={row}>
      {[fx.askAsking, fx.askAnswered, fx.askFailed].map((note) => (
        <Plane key={note.id} size={OBJECT_NODE_SIZE.note} zoom={ZOOM.far}>
          <NoteNode note={note} detail="far" />
        </Plane>
      ))}
    </div>
  ),
};

/** El campo abierto bajo la cabecera: «Preguntar…» del menú, o `?` con el objeto enfocado. */
export const AskField: Story = {
  render: () => (
    <Plane size={imageNodeSize(fx.pastedImage)} zoom={1}>
      <ImageNode image={fx.pastedImage} defaultAsking onAsk={() => undefined} />
    </Plane>
  ),
};

/**
 * Preguntar sobre una imagen, de punta a punta: «Preguntar…» en su menú, escribe y `Enter`. La nota nace a su
 * derecha en «Preguntando» con la línea hasta la imagen y, al llegar el turno, queda respondida. Una
 * pregunta que contenga «falla» enseña el fallo y «Volver a preguntar».
 */
export const AskFlow: Story = {
  parameters: { layout: 'fullscreen' },
  render: function Render() {
    const zoom = 0.8;
    const image: Box = { x: 32, y: 32, ...imageNodeSize(fx.pastedImage) };
    const [answers, setAnswers] = useState<NoteObject[]>([]);
    const about = { id: fx.pastedImage.id, kind: 'image' as const, title: fx.pastedImage.source ?? 'Captura' };
    const settle = (id: string, question: string) =>
      window.setTimeout(
        () =>
          setAnswers((list) =>
            list.map((note) =>
              note.id === id
                ? settleAsk(note, /falla/i.test(question) ? { error: fx.askFailed.ask?.reason ?? 'El turno falló' } : { answer: fx.askAnswered.markdown, by: 'Claude · haiku' })
                : note,
            ),
          ),
        1600,
      );
    const ask = (question: string) => {
      const id = `ask-${Date.now()}`;
      setAnswers((list) => [...list, askNote(id, question, about)]);
      settle(id, question);
    };
    const boxes: Box[] = [];
    for (const _ of answers) boxes.push(placeBeside(image, OBJECT_NODE_SIZE.note, boxes));
    const at = (box: Box): CSSProperties => ({ position: 'absolute', left: box.x, top: box.y, width: box.width, height: box.height });
    return (
      <div style={{ width: '100%', height: '100vh', overflow: 'auto', background: 'var(--ph-canvas)' }}>
        <div style={{ position: 'relative', width: 1800, height: 1600, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
          {boxes.map((box, index) => (
            <OwnerLine key={answers[index]?.id} from={box} to={image} mode="hover" />
          ))}
          <div style={at(image)}>
            <ImageNode image={fx.pastedImage} onAsk={ask} />
          </div>
          {answers.map((note, index) => {
            const box = boxes[index];
            return box ? (
              <div key={note.id} style={at(box)}>
                <NoteNode
                  note={note}
                  onAction={(action) => {
                    if (action === 'retry-ask' && note.ask) {
                      setAnswers((list) => list.map((n) => (n.id === note.id && n.ask ? { ...n, ask: { ...n.ask, state: 'asking', reason: undefined } } : n)));
                      settle(note.id, note.ask.question.replace(/falla/gi, ''));
                    }
                  }}
                />
              </div>
            ) : null;
          })}
        </div>
      </div>
    );
  },
};

/** También sobre un grupo: «Preguntar…» en el menú de la misión y el campo bajo su cabecera. */
export const AskGroup: Story = {
  render: function Render() {
    const [asked, setAsked] = useState<string>();
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 32 }}>
        <div style={{ position: 'relative', width: 720, height: 220 }}>
          <GroupNode
            style={{ position: 'absolute', inset: 0 }}
            group={{
              id: 'g-lienzo',
              title: 'Sesiones en el lienzo',
              tone: 'blue',
              x: 0,
              y: 0,
              width: 720,
              height: 220,
              members: [sessions.working, sessions.coordinating, sessions.failed].map((session) => ({ id: session.id, kind: 'session' as const, title: session.title })),
              next: 'Integrar con el sí de Carlos',
            }}
            onAsk={setAsked}
          />
        </div>
        {asked ? <p style={{ margin: 0, color: 'var(--ph-ink-2)', font: 'var(--ph-type-support)' }}>Preguntado: «{asked}». La respuesta nace como nota junto al grupo.</p> : null}
      </div>
    );
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import * as sessions from '../../session/__stories__/fixtures';
import { sessionState, type Session } from '../../session/model';
import { SESSION_NODE_SIZE, SessionNode } from '../../session/SessionNode';
import { Canvas, type CanvasFreeNode } from '../Canvas';
import { emptyWorkspace } from './fixtures';
import { contains, GROUP_CHIP_SIZE, GROUP_HEAD_HEIGHT, GROUP_TONES, groupSummary, type CanvasGroup, type GroupMember, type GroupTone } from '../group';
import { GroupNode } from '../GroupNode';
import type { CanvasDetail } from '../types';

/* ---------- Datos: misiones de este repo (docs/INVENTARIO.md §3, §7 y §14) con sesiones de fixtures reales ---------- */

const member = (session: Session): GroupMember => {
  const state = sessionState(session);
  return { id: session.id, kind: 'session', title: session.title, tone: state.tone, needsYou: state.needsYou };
};

/** Margen del marco alrededor de sus objetos y separación entre ellos, en el plano. */
const PAD = 48;
const W = SESSION_NODE_SIZE.width;
const H = SESSION_NODE_SIZE.height;
const frameFor = (count: number) => ({ width: PAD * 2 + count * W + (count - 1) * PAD, height: GROUP_HEAD_HEIGHT + H + PAD });

const LIENZO = [sessions.working, sessions.coordinating, sessions.failed];
const AVISOS = [sessions.blocked, sessions.conflict];

const GROUPS: CanvasGroup[] = [
  {
    id: 'g-lienzo',
    title: 'Sesiones en el lienzo',
    tone: 'blue',
    x: 0,
    y: 0,
    ...frameFor(LIENZO.length),
    members: LIENZO.map(member),
    next: 'Integrar con el sí de Carlos',
  },
  {
    id: 'g-avisos',
    title: 'Avisos sin spam',
    tone: 'purple',
    x: 0,
    y: frameFor(3).height + 96,
    ...frameFor(AVISOS.length),
    collapsed: true,
    members: [...AVISOS.map(member), { id: 'n-avisos', kind: 'note', title: 'Solo interrumpe lo que bloquea' }, { id: 'b-avisos', kind: 'browser', title: 'Preview de la app' }],
    next: 'Volver a medir cuando entren la cadena de avisos y la retención',
  },
  {
    id: 'g-ajustes',
    title: 'Ajustes',
    tone: 'green',
    x: frameFor(3).width + 96,
    y: 0,
    width: 1100,
    height: 640,
    members: [],
    next: 'La ventana entera, con una sola entrada',
  },
];

/** Dónde va cada sesión: en fila dentro de su grupo, bajo la cabecera. */
const SLOTS = new Map<string, { x: number; y: number }>();
for (const [group, list] of [
  [GROUPS[0]!, LIENZO],
  [GROUPS[1]!, AVISOS],
] as const) {
  list.forEach((session, index) => SLOTS.set(session.id, { x: group.x + PAD + index * (W + PAD), y: group.y + GROUP_HEAD_HEIGHT }));
}
const ALL_SESSIONS = [...LIENZO, ...AVISOS];
const SESSIONS_BY_ID = new Map(ALL_SESSIONS.map((session) => [session.id, session]));

/* ---------- La mesa con grupos ---------- */

/** El lienzo con tres misiones: una desplegada y trabajando, una plegada que esconde dos bloqueos, una vacía. */
function Mesa({ initial = GROUPS }: { initial?: CanvasGroup[] }) {
  const [groups, setGroups] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const patch = (id: string, change: Partial<CanvasGroup>) => setGroups((list) => list.map((group) => (group.id === id ? { ...group, ...change } : group)));

  const nodes = useMemo<CanvasFreeNode[]>(() => {
    /* Los marcos van primero: quedan debajo de lo que encierran. */
    const frames: CanvasFreeNode[] = groups.map((group) => {
      const summary = groupSummary(group.members);
      const box = group.collapsed ? GROUP_CHIP_SIZE : group;
      return {
        id: group.id,
        x: group.x,
        y: group.y,
        width: box.width,
        height: box.height,
        attention: group.collapsed ? summary.attention : undefined,
      };
    });
    /* Pertenecer es estar dentro: una sesión se esconde si el grupo que la contiene está plegado. */
    const hidden = (box: { x: number; y: number; width: number; height: number }) => groups.some((group) => group.collapsed && contains(group, box));
    const items: CanvasFreeNode[] = ALL_SESSIONS.flatMap((session) => {
      const slot = SLOTS.get(session.id);
      if (!slot) return [];
      const box = { ...slot, ...SESSION_NODE_SIZE };
      if (hidden(box)) return [];
      return [{ id: session.id, ...box }];
    });
    return [...frames, ...items];
  }, [groups]);

  /* Nodos como datos y un solo `renderNode` estable mientras no cambie el estado: el lienzo no repinta los huecos. */
  const renderNode = useCallback(
    (id: string, detail: CanvasDetail, onscreen: boolean) => {
      const group = groups.find((item) => item.id === id);
      if (group) {
        return (
          <GroupNode
            group={group}
            detail={detail}
            selected={selected === group.id}
            onClick={() => setSelected(group.id)}
            onToggle={(collapsed) => patch(group.id, { collapsed })}
            onRename={(title) => patch(group.id, { title })}
            onTone={(tone) => patch(group.id, { tone })}
            onUngroup={() => setGroups((list) => list.filter((item) => item.id !== group.id))}
          />
        );
      }
      const session = SESSIONS_BY_ID.get(id);
      return session ? <SessionNode session={session} detail={detail} onscreen={onscreen} /> : null;
    },
    [groups, selected],
  );

  return <Canvas workspace={{ ...emptyWorkspace, name: 'phantom_workspace_refactor' }} nodes={nodes} renderNode={renderNode} defaultZoom={0.35} background="dots" />;
}

/* ---------- El nodo suelto, a la escala de su banda ---------- */

const ZOOM: Record<CanvasDetail, number> = { far: 0.3, mid: 0.7, near: 1 };

interface FrameProps {
  tone: GroupTone;
  detail: CanvasDetail;
  collapsed: boolean;
  selected: boolean;
  /** Qué hay dentro. */
  contents: 'trabajando' | 'te-necesita' | 'vacio';
  zoom?: number;
  width?: number;
  height?: number;
}

const CONTENTS: Record<FrameProps['contents'], GroupMember[]> = {
  trabajando: LIENZO.slice(0, 2).map(member),
  'te-necesita': [...AVISOS.map(member), { id: 'n', kind: 'note', title: 'Notas de la misión' }],
  vacio: [],
};

/** Un grupo fuera del lienzo, en su caja del plano y a la escala de la banda. Vivo: se pliega, se renombra y cambia de tono. */
function Frame({ tone, detail, collapsed, selected, contents, zoom = ZOOM[detail], width = 1100, height = 520 }: FrameProps) {
  const [group, setGroup] = useState<CanvasGroup>({ id: `f-${tone}-${detail}`, title: 'Sesiones en el lienzo', tone, x: 0, y: 0, width, height, members: CONTENTS[contents], next: 'Integrar con el sí de Carlos', collapsed });
  useEffect(() => setGroup((g) => ({ ...g, collapsed })), [collapsed]);
  useEffect(() => setGroup((g) => ({ ...g, tone })), [tone]);
  const current = group;
  const size = current.collapsed ? GROUP_CHIP_SIZE : { width, height };
  const box: CSSProperties = { width: size.width * zoom, height: size.height * zoom, flex: 'none' };
  const plane: CSSProperties = { ...size, transform: `scale(${zoom})`, transformOrigin: '0 0' };
  return (
    <div style={box}>
      <div style={plane}>
        <GroupNode
          group={current}
          detail={detail}
          selected={selected}
          onToggle={(value) => setGroup((g) => ({ ...g, collapsed: value }))}
          onRename={(title) => setGroup((g) => ({ ...g, title }))}
          onTone={(value) => setGroup((g) => ({ ...g, tone: value }))}
        />
      </div>
    </div>
  );
}

const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 32, padding: 32 };

const meta = {
  title: 'Patterns/Canvas/GroupNode',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: { tone: 'blue', detail: 'near', collapsed: false, selected: false, contents: 'trabajando' },
  argTypes: {
    tone: { control: 'select', options: GROUP_TONES },
    detail: { control: 'inline-radio', options: ['far', 'mid', 'near'] },
    contents: { control: 'inline-radio', options: ['trabajando', 'te-necesita', 'vacio'] },
    collapsed: { control: 'boolean' },
    selected: { control: 'boolean' },
    zoom: { control: { type: 'range', min: 0.2, max: 1.6, step: 0.05 } },
    width: { table: { disable: true } },
    height: { table: { disable: true } },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Desplegado: la misión arriba a la izquierda, su estado y su próximo paso. Intro en la cabecera o la flecha lo pliegan. */
export const Default: Story = {};
export const Playground: Story = {};

/** Plegado a un chip: lo que esconde y te necesita sube al canto y a la palabra. */
export const Chip: Story = { args: { collapsed: true, contents: 'te-necesita', tone: 'purple' } };

/** Recién creado y sin nada dentro: dice qué hacer con él. */
export const Empty: Story = { args: { contents: 'vacio', tone: 'green' } };

/** Elegido como destino de Phantom: canto en el color del proyecto. */
export const Selected: Story = { args: { selected: true } };

/** Las tres bandas: lejos el título es el rótulo del mapa. */
export const Bands: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={{ ...row, alignItems: 'flex-end' }}>
      <Frame {...args} detail="far" zoom={0.3} />
      <Frame {...args} detail="mid" zoom={0.6} />
      <Frame {...args} detail="near" zoom={1} width={760} height={360} />
    </div>
  ),
};

/** Los ocho tonos del sistema, desplegados y plegados. Sustituyen a iris, mint, amber, rose y slate. */
export const Tones: Story = {
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: 32 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 24 }}>
        {GROUP_TONES.map((tone) => (
          <Frame key={tone} {...args} tone={tone} detail="near" width={380} height={220} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(480px, 1fr))', gap: 24 }}>
        {GROUP_TONES.map((tone) => (
          <Frame key={tone} {...args} tone={tone} detail="near" collapsed contents="te-necesita" />
        ))}
      </div>
    </div>
  ),
};

/** En la mesa: tres misiones con sesiones reales. Despliega «Avisos sin spam» para ver sus dos bloqueos. */
export const EnLaMesa: Story = {
  name: 'En la mesa',
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ height: '100vh' }}>
        <Story />
      </div>
    ),
  ],
  render: () => <Mesa />,
};

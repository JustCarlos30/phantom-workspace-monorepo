import type { Meta, StoryObj } from '@storybook/react-vite';
import type { CSSProperties } from 'react';
import { SESSION_NODE_SIZE, SessionNode } from '../SessionNode';
import { SetupBand } from '../SetupBand';
import * as fixtures from './fixtures';

/** El ancho del nodo cercano: la banda vive bajo su cabecera. */
const box: CSSProperties = {
  width: SESSION_NODE_SIZE.width,
  boxSizing: 'border-box',
  background: 'var(--ph-surface)',
  border: 'var(--ph-line) solid var(--ph-border)',
  borderRadius: 'var(--ph-radius-panel)',
  overflow: 'hidden',
};

const NPM = 'npm warn deprecated inflight@1.0.6\nadded 412 packages in 9s';
const LOCK = 'npm ci terminó con 1';

const meta = {
  title: 'Patterns/Session/SetupBand',
  component: SetupBand,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: { state: 'installing', stage: 'install', detail: NPM },
  argTypes: {
    state: { control: 'inline-radio', options: ['preparing', 'installing', 'failed'] },
    stage: { control: 'inline-radio', options: ['worktree', 'install'] },
  },
  decorators: [(Story) => <div style={box}><Story /></div>],
} satisfies Meta<typeof SetupBand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { onRetry: () => {} } };

/** El host aún reserva la carpeta y la rama. */
export const Preparing: Story = { args: { state: 'preparing', stage: 'worktree', detail: undefined } };

/** Clona `node_modules` o corre `npm ci`: se ve la última línea que imprime. */
export const Installing: Story = {};

/** La copia existe, pero quedó sin dependencias. */
export const InstallFailed: Story = { args: { state: 'failed', detail: LOCK, onRetry: () => {} } };

/** No hubo copia: la sesión trabaja en la carpeta del proyecto, sobre la rama base. */
export const WorktreeFailed: Story = { args: { state: 'failed', stage: 'worktree', detail: "fatal: 'phantom/terminal-7f3a' is already checked out", onRetry: () => {} } };

export const Retrying: Story = { args: { state: 'failed', detail: LOCK, onRetry: () => {}, retrying: true } };

/** En su sitio: bajo la cabecera del nodo de sesión. */
export const InNode: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ width: SESSION_NODE_SIZE.width, height: SESSION_NODE_SIZE.height }}>
      <SessionNode session={fixtures.idle} band={<SetupBand {...args} />} />
    </div>
  ),
};

export const Matrix: Story = {
  decorators: [],
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--ph-space-16)' }}>
      <div style={box}><SetupBand state="preparing" stage="worktree" /></div>
      <div style={box}><SetupBand state="installing" detail={NPM} /></div>
      <div style={box}><SetupBand state="failed" detail={LOCK} onRetry={() => {}} /></div>
      <div style={box}><SetupBand state="failed" stage="worktree" detail="Git no está instalado" onRetry={() => {}} /></div>
    </div>
  ),
};

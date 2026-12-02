import type { Meta, StoryObj } from '@storybook/react-vite';
import { Meter, ProgressBar } from './ProgressBar';

const meta = {
  title: 'Components/ProgressBar',
  component: ProgressBar,
  tags: ['!autodocs'],
  args: { label: 'Clonando phantom-workspace', value: 42, showValue: true, size: 'md', isIndeterminate: false },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    value: { control: { type: 'range', min: 0, max: 100 } },
  },
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { value: 68 } };
export const Indeterminate: Story = { args: { isIndeterminate: true, label: 'Preparando worktree' } };
export const WithoutLabel: Story = { args: { label: undefined, showValue: false, 'aria-label': 'Instalando dependencias' } };
export const Small: Story = { args: { size: 'sm' } };
export const Complete: Story = { args: { value: 100, label: 'Dependencias instaladas' } };

export const MeterUsage: Story = {
  render: () => <Meter label="Contexto del agente" value={48} />,
};

export const MeterAttention: Story = {
  render: () => <Meter label="Contexto del agente" value={82} />,
};

export const MeterDanger: Story = {
  render: () => <Meter label="Contexto del agente" value={96} />,
};

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <ProgressBar label="Clonando" value={12} showValue />
      <ProgressBar label="Instalando dependencias" value={64} showValue />
      <ProgressBar label="Preparando worktree" isIndeterminate />
      <ProgressBar aria-label="Sin etiqueta" value={40} size="sm" />
      <Meter label="Contexto" value={48} />
      <Meter label="Contexto" value={82} />
      <Meter label="Contexto" value={96} />
      <Meter label="Disco de worktrees" value={38.2} maxValue={50} formatOptions={{ style: 'unit', unit: 'gigabyte' }} />
    </div>
  ),
};

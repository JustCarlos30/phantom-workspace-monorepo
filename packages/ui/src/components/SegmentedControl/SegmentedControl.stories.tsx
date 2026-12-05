import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SegmentedControl, type SegmentedOption } from './SegmentedControl';

const VISTAS: SegmentedOption[] = [
  { id: 'sesiones', label: 'Sesiones', icon: 'bot' },
  { id: 'terminales', label: 'Terminales', icon: 'terminal' },
  { id: 'archivos', label: 'Archivos', icon: 'folder' },
];

const SIN_ICONO: SegmentedOption[] = VISTAS.map(({ id, label }) => ({ id, label }));

const meta = {
  title: 'Components/SegmentedControl',
  component: SegmentedControl,
  tags: ['!autodocs'],
  args: { options: SIN_ICONO, defaultValue: 'sesiones', size: 'md', iconOnly: false, isDisabled: false, 'aria-label': 'Vista del panel' },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md'] },
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { options: VISTAS, defaultValue: 'terminales' } };
export const Small: Story = { args: { size: 'sm' } };
export const WithIcons: Story = { args: { options: VISTAS } };
export const IconOnly: Story = { args: { options: VISTAS, iconOnly: true } };

export const Controlled: Story = {
  render: (args) => {
    const [vista, setVista] = useState('terminales');
    return <SegmentedControl {...args} defaultValue={undefined} value={vista} onChange={setVista} />;
  },
};

export const OptionDisabled: Story = {
  args: { options: [...SIN_ICONO.slice(0, 2), { id: 'archivos', label: 'Archivos', isDisabled: true }] },
};
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 24, alignItems: 'center' }}>
      <SegmentedControl {...args} size="sm" />
      <SegmentedControl {...args} size="md" />
      <SegmentedControl {...args} size="sm" options={VISTAS} defaultValue="terminales" />
      <SegmentedControl {...args} size="md" options={VISTAS} defaultValue="terminales" />
      <SegmentedControl {...args} size="sm" options={VISTAS} iconOnly defaultValue="archivos" />
      <SegmentedControl {...args} size="md" options={VISTAS} iconOnly defaultValue="archivos" />
      <SegmentedControl {...args} isDisabled />
      <SegmentedControl {...args} options={VISTAS} isDisabled />
    </div>
  ),
};

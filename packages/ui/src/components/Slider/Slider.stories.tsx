import type { Meta, StoryObj } from '@storybook/react-vite';
import { Slider } from './Slider';

const meta = {
  title: 'Components/Slider',
  component: Slider,
  tags: ['!autodocs'],
  args: { label: 'Tamaño de fuente de la terminal', showValue: true, minValue: 10, maxValue: 24, step: 1, defaultValue: 14, isDisabled: false },
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {
  args: { label: 'Opacidad del vidrio', minValue: 0, maxValue: 1, step: 0.05, defaultValue: 0.45, formatOptions: { style: 'percent' } },
};
export const WithoutValue: Story = { args: { showValue: false } };
export const WithoutLabel: Story = { args: { label: undefined, showValue: false, 'aria-label': 'Tamaño de fuente de la terminal' } };
export const Steps: Story = { args: { label: 'Agentes en paralelo', minValue: 1, maxValue: 8, step: 1, defaultValue: 3 } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 24 }}>
      <Slider label="Mínimo" defaultValue={0} />
      <Slider label="Medio" defaultValue={50} />
      <Slider label="Máximo" defaultValue={100} />
      <Slider aria-label="Sin etiqueta ni valor" showValue={false} defaultValue={30} />
      <Slider label="Deshabilitado" defaultValue={60} isDisabled />
    </div>
  ),
};

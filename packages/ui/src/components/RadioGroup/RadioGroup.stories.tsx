import type { Meta, StoryObj } from '@storybook/react-vite';
import { Radio, RadioGroup } from './RadioGroup';

const opciones = (
  <>
    <Radio value="worktree">Worktree nuevo</Radio>
    <Radio value="rama">Rama actual</Radio>
    <Radio value="contenedor">Contenedor aislado</Radio>
  </>
);

const meta = {
  title: 'Components/RadioGroup',
  component: RadioGroup,
  tags: ['!autodocs'],
  args: { label: 'Dónde trabaja la sesión', orientation: 'vertical', isDisabled: false, isInvalid: false, defaultValue: 'worktree', children: opciones },
  argTypes: {
    orientation: { control: 'inline-radio', options: ['vertical', 'horizontal'] },
    children: { control: false },
  },
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { description: 'Se puede cambiar después desde la sesión.' } };
export const Horizontal: Story = { args: { orientation: 'horizontal' } };

export const WithDescriptions: Story = {
  args: {
    children: (
      <>
        <Radio value="worktree" description="Copia aislada de la rama; no toca tu checkout.">Worktree nuevo</Radio>
        <Radio value="rama" description="Los cambios caen directamente en la rama abierta.">Rama actual</Radio>
        <Radio value="contenedor" description="Además aísla dependencias y puertos." isDisabled>Contenedor aislado</Radio>
      </>
    ),
  },
};

export const Invalid: Story = { args: { isInvalid: true, defaultValue: undefined, description: 'Elige dónde trabaja la sesión para continuar.' } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 32, alignItems: 'start' }}>
      <RadioGroup {...args} label="Vertical" />
      <RadioGroup {...args} label="Horizontal" orientation="horizontal" />
      <RadioGroup {...args} label="Inválido" isInvalid defaultValue={undefined} />
      <RadioGroup {...args} label="Deshabilitado" isDisabled />
    </div>
  ),
};

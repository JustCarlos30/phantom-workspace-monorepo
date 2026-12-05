import type { Meta, StoryObj } from '@storybook/react-vite';
import { Checkbox } from './Checkbox';

const meta = {
  title: 'Components/Checkbox',
  component: Checkbox,
  tags: ['!autodocs'],
  args: { children: 'Crear worktree para la sesión', isDisabled: false, isInvalid: false, isIndeterminate: false },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { defaultSelected: true, description: 'La sesión trabaja en una copia aislada de la rama.' } };
export const Selected: Story = { args: { defaultSelected: true } };
export const Indeterminate: Story = { args: { isIndeterminate: true, children: 'Todas las sesiones' } };
export const WithDescription: Story = { args: { description: 'La sesión trabaja en una copia aislada de la rama.' } };
export const Invalid: Story = { args: { isInvalid: true, children: 'Confirmo que se borra la rama remota' } };
export const Disabled: Story = { args: { isDisabled: true } };
export const DisabledSelected: Story = { args: { isDisabled: true, defaultSelected: true } };
export const WithoutLabel: Story = { args: { children: undefined, 'aria-label': 'Seleccionar sesión' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, max-content)', gap: '8px 32px' }}>
      <Checkbox>Sin marcar</Checkbox>
      <Checkbox defaultSelected>Marcada</Checkbox>
      <Checkbox isIndeterminate>Indeterminada</Checkbox>
      <Checkbox isInvalid>Inválida</Checkbox>
      <Checkbox isInvalid defaultSelected>Inválida, marcada</Checkbox>
      <Checkbox description="Con una línea de apoyo.">Con descripción</Checkbox>
      <Checkbox isDisabled>Deshabilitada</Checkbox>
      <Checkbox isDisabled defaultSelected>Deshabilitada, marcada</Checkbox>
      <Checkbox isDisabled isIndeterminate>Deshabilitada, indeterminada</Checkbox>
    </div>
  ),
};

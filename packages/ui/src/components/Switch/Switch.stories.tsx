import type { Meta, StoryObj } from '@storybook/react-vite';
import { Switch } from './Switch';

const meta = {
  title: 'Components/Switch',
  component: Switch,
  tags: ['!autodocs'],
  args: { children: 'Dictado por voz', isDisabled: false },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { defaultSelected: true } };
export const Selected: Story = { args: { defaultSelected: true } };
export const Disabled: Story = { args: { isDisabled: true } };
export const DisabledSelected: Story = { args: { isDisabled: true, defaultSelected: true } };
export const WithoutLabel: Story = { args: { children: undefined, 'aria-label': 'Dictado por voz' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: '8px 32px' }}>
      <Switch>Apagado</Switch>
      <Switch defaultSelected>Encendido</Switch>
      <Switch isDisabled>Apagado, deshabilitado</Switch>
      <Switch isDisabled defaultSelected>Encendido, deshabilitado</Switch>
    </div>
  ),
};

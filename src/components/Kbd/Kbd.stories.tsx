import type { Meta, StoryObj } from '@storybook/react-vite';
import { Kbd } from './Kbd';

const meta = {
  title: 'Components/Kbd',
  component: Kbd,
  tags: ['!autodocs'],
  args: { keys: ['⌘', 'K'], size: 'md', label: 'Comando K' },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    variant: { control: 'inline-radio', options: ['key', 'plain'] },
    keys: { control: 'object' },
  },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { keys: ['⌘', '⇧', 'P'], label: 'Comando Mayúsculas P' } };
export const SingleKey: Story = { args: { keys: undefined, children: 'Esc', label: undefined } };
export const Small: Story = { args: { size: 'sm' } };

/** Sin relieve: como va dentro de un menú, un tooltip o un campo de búsqueda. */
export const Plain: Story = { args: { variant: 'plain', keys: undefined, children: '⌘K' } };
export const Words: Story = { args: { keys: ['Ctrl', 'Alt', 'T'], label: 'Control Alt T' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, max-content)', gap: 16, alignItems: 'center' }}>
      {(['sm', 'md'] as const).flatMap((size) => [
        <Kbd key={`${size}-1`} size={size}>K</Kbd>,
        <Kbd key={`${size}-2`} size={size}>Esc</Kbd>,
        <Kbd key={`${size}-3`} size={size} keys={['⌘', 'K']} />,
        <Kbd key={`${size}-4`} size={size} keys={['Ctrl', '⇧', 'T']} />,
      ])}
    </div>
  ),
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { Key } from 'react-aria-components';
import { Select } from './Select';
import { BRANCHES, MODELS } from './Select.docs';

const meta = {
  title: 'Components/Select',
  component: Select,
  tags: ['!autodocs'],
  args: {
    label: 'Rama base',
    options: BRANCHES,
    placeholder: 'Elegir rama',
    size: 'md',
    isDisabled: false,
    isInvalid: false,
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    options: { control: false },
  },
  decorators: [(Story) => <div style={{ width: 'calc(var(--ph-space-48) * 6)' }}><Story /></div>],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { defaultSelectedKey: 'main', description: 'El worktree nuevo parte de esta rama.' } };
export const Selected: Story = { args: { defaultSelectedKey: 'colas' } };
export const Open: Story = { args: { defaultSelectedKey: 'colas', defaultOpen: true } };
export const Small: Story = { args: { size: 'sm', defaultSelectedKey: 'main' } };
export const WithDescription: Story = { args: { description: 'El worktree nuevo parte de esta rama.' } };
export const Invalid: Story = { args: { isInvalid: true, errorMessage: 'Elige una rama para crear el worktree.' } };
export const Disabled: Story = { args: { isDisabled: true, defaultSelectedKey: 'main' } };
export const WithoutLabel: Story = { args: { label: undefined, 'aria-label': 'Modelo', options: MODELS, placeholder: 'Elegir modelo' } };

export const Controlled: Story = {
  render: (args) => {
    const [key, setKey] = useState<Key | null>('main');
    return <Select {...args} selectedKey={key} onSelectionChange={setKey} description={`Elegida: ${String(key)}`} />;
  },
};

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
      <Select {...args} size="md" defaultSelectedKey="main" />
      <Select {...args} size="sm" defaultSelectedKey="main" />
      <Select {...args} />
      <Select {...args} isDisabled defaultSelectedKey="main" />
      <Select {...args} isInvalid errorMessage="Elige una rama." />
      <Select {...args} description="El worktree nuevo parte de esta rama." defaultSelectedKey="colas" />
    </div>
  ),
};

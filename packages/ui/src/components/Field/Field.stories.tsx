import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input, TextField } from 'react-aria-components';
import { Field, FieldFrame, FieldIcon } from './Field';
import { fieldInput, fieldRoot } from './Field.css';

const meta = {
  title: 'Components/Field',
  component: Field,
  tags: ['!autodocs'],
  args: { label: 'Directorio de trabajo', description: 'Ruta absoluta donde arranca la terminal.' },
  render: (args) => (
    <TextField className={fieldRoot} style={{ width: '20rem' }} defaultValue="~/proyectos/phantom">
      <Field {...args}>
        <FieldFrame mono>
          <FieldIcon name="folder" />
          <Input className={fieldInput} />
        </FieldFrame>
      </Field>
    </TextField>
  ),
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {};
export const WithoutDescription: Story = { args: { description: undefined } };

export const Invalid: Story = {
  args: { errorMessage: 'La ruta no existe en este equipo.' },
  render: (args) => (
    <TextField className={fieldRoot} style={{ width: '20rem' }} defaultValue="~/proyectos/fantom" isInvalid>
      <Field {...args}>
        <FieldFrame mono>
          <FieldIcon name="folder" />
          <Input className={fieldInput} />
        </FieldFrame>
      </Field>
    </TextField>
  ),
};

export const Disabled: Story = {
  render: (args) => (
    <TextField className={fieldRoot} style={{ width: '20rem' }} defaultValue="~/proyectos/phantom" isDisabled>
      <Field {...args}>
        <FieldFrame mono isDisabled>
          <FieldIcon name="folder" />
          <Input className={fieldInput} />
        </FieldFrame>
      </Field>
    </TextField>
  ),
};

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 16rem)', gap: 24, alignItems: 'start' }}>
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <TextField key={size} className={fieldRoot} defaultValue="main">
          <Field {...args} label={`Rama base · ${size}`} description="De aquí sale el worktree.">
            <FieldFrame size={size} mono>
              <FieldIcon name="branch" />
              <Input className={fieldInput} />
            </FieldFrame>
          </Field>
        </TextField>
      ))}
      {(['rounded', 'pill'] as const).map((shape) => (
        <TextField key={shape} className={fieldRoot} isInvalid defaultValue="feature/">
          <Field {...args} label={`Rama nueva · ${shape}`} errorMessage="El nombre no puede acabar en «/».">
            <FieldFrame shape={shape} mono>
              <FieldIcon name="branch" />
              <Input className={fieldInput} />
            </FieldFrame>
          </Field>
        </TextField>
      ))}
    </div>
  ),
};

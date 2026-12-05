import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input, TextField } from 'react-aria-components';
import { Field, FieldFrame, FieldIcon, fieldStyles } from './Field';

const meta = {
  title: 'Components/Field',
  component: Field,
  tags: ['!autodocs'],
  args: { label: 'Directorio de trabajo', description: 'Ruta absoluta donde arranca la terminal.' },
  render: (args) => (
    <TextField className={fieldStyles.root} style={{ width: '20rem' }} defaultValue="~/proyectos/phantom">
      <Field {...args}>
        <FieldFrame mono>
          <FieldIcon name="folder" />
          <Input className={fieldStyles.input} />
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
    <TextField className={fieldStyles.root} style={{ width: '20rem' }} defaultValue="~/proyectos/fantom" isInvalid>
      <Field {...args}>
        <FieldFrame mono>
          <FieldIcon name="folder" />
          <Input className={fieldStyles.input} />
        </FieldFrame>
      </Field>
    </TextField>
  ),
};

export const Disabled: Story = {
  render: (args) => (
    <TextField className={fieldStyles.root} style={{ width: '20rem' }} defaultValue="~/proyectos/phantom" isDisabled>
      <Field {...args}>
        <FieldFrame mono isDisabled>
          <FieldIcon name="folder" />
          <Input className={fieldStyles.input} />
        </FieldFrame>
      </Field>
    </TextField>
  ),
};

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 16rem)', gap: 24, alignItems: 'start' }}>
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <TextField key={size} className={fieldStyles.root} defaultValue="main">
          <Field {...args} label={`Rama base · ${size}`} description="De aquí sale el worktree.">
            <FieldFrame size={size} mono>
              <FieldIcon name="branch" />
              <Input className={fieldStyles.input} />
            </FieldFrame>
          </Field>
        </TextField>
      ))}
      {(['rounded', 'pill'] as const).map((shape) => (
        <TextField key={shape} className={fieldStyles.root} isInvalid defaultValue="feature/">
          <Field {...args} label={`Rama nueva · ${shape}`} errorMessage="El nombre no puede acabar en «/».">
            <FieldFrame shape={shape} mono>
              <FieldIcon name="branch" />
              <Input className={fieldStyles.input} />
            </FieldFrame>
          </Field>
        </TextField>
      ))}
    </div>
  ),
};

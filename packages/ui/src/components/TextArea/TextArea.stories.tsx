import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { TextArea } from './TextArea';

const SIZES = ['sm', 'md', 'lg'] as const;
const ENCARGO = 'Revisa los tests que fallan en la rama y propón el arreglo más pequeño. No toques la configuración de CI.';

const meta = {
  title: 'Components/TextArea',
  component: TextArea,
  tags: ['!autodocs'],
  args: {
    label: 'Instrucción para el agente',
    placeholder: 'Describe el encargo…',
    rows: 3,
    autoResize: false,
    size: 'md',
    mono: false,
    isInvalid: false,
    isDisabled: false,
    isReadOnly: false,
  },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    rows: { control: { type: 'number', min: 1, max: 12 } },
    description: { control: 'text' },
    errorMessage: { control: 'text' },
  },
  decorators: [(Story) => <div style={{ width: '24rem' }}><Story /></div>],
} satisfies Meta<typeof TextArea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { description: 'El agente lo recibe tal cual al abrir la sesión.', autoResize: true } };
export const WithDescription: Story = { args: { description: 'El agente lo recibe tal cual al abrir la sesión.', defaultValue: ENCARGO } };
export const AutoResize: Story = { args: { autoResize: true, rows: 1, defaultValue: ENCARGO, description: 'Crece con lo escrito, sin scroll.' } };
export const Mono: Story = {
  args: { label: 'Comando de arranque', mono: true, rows: 2, defaultValue: 'npm install\nnpm run dev -- --port 6006' },
};
export const Invalid: Story = {
  args: { isInvalid: true, defaultValue: 'Arréglalo', errorMessage: 'Demasiado corta: di qué hay que arreglar y dónde.' },
};
export const Disabled: Story = { args: { isDisabled: true, defaultValue: ENCARGO } };
export const ReadOnly: Story = { args: { isReadOnly: true, label: 'Encargo enviado', defaultValue: ENCARGO } };
export const Uncontrolled: Story = { args: { defaultValue: ENCARGO } };

export const Controlled: Story = {
  render: (args) => {
    const [value, setValue] = useState(ENCARGO);
    return <TextArea {...args} autoResize value={value} onChange={setValue} description={`${value.length} caracteres`} />;
  },
};

export const Matrix: Story = {
  decorators: [(Story) => <div style={{ width: '54rem' }}><Story /></div>],
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24, alignItems: 'start' }}>
      {SIZES.map((size) => <TextArea key={size} {...args} size={size} label={`Instrucción · ${size}`} defaultValue={ENCARGO} />)}
      <TextArea {...args} label="Inválido" defaultValue="Arréglalo" isInvalid errorMessage="Demasiado corta." />
      <TextArea {...args} label="Deshabilitado" defaultValue={ENCARGO} isDisabled />
      <TextArea {...args} label="Solo lectura" defaultValue={ENCARGO} isReadOnly />
    </div>
  ),
};

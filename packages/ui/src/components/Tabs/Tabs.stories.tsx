import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tab, TabList, TabPanel, Tabs } from './Tabs';

const VARIANTS = ['underline', 'pill'] as const;

const meta = {
  title: 'Components/Tabs',
  component: Tabs,
  tags: ['!autodocs'],
  args: { variant: 'underline', isDisabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
  },
  render: (args) => (
    <Tabs {...args}>
      <TabList aria-label="Vistas de la sesión">
        <Tab id="terminal" icon="terminal">Terminal</Tab>
        <Tab id="cambios" icon="branch" count={14}>Cambios</Tab>
        <Tab id="agentes" icon="bot" count={2} countTone="attention">Agentes</Tab>
        <Tab id="archivos" icon="folder">Archivos</Tab>
      </TabList>
      <TabPanel id="terminal">zsh en ~/phantom-workspace, rama main.</TabPanel>
      <TabPanel id="cambios">14 archivos cambiados en feature/canvas.</TabPanel>
      <TabPanel id="agentes">2 agentes esperan respuesta.</TabPanel>
      <TabPanel id="archivos">Árbol del worktree.</TabPanel>
    </Tabs>
  ),
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { variant: 'pill', defaultSelectedKey: 'cambios' } };
export const Underline: Story = { args: { variant: 'underline' } };
export const Pill: Story = { args: { variant: 'pill' } };
export const DisabledTab: Story = { args: { disabledKeys: ['archivos'] } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 32 }}>
      {VARIANTS.map((variant) => (
        <Tabs key={variant} variant={variant} disabledKeys={['archivos']} defaultSelectedKey="cambios">
          <TabList aria-label={`Vistas, ${variant}`}>
            <Tab id="terminal">Terminal</Tab>
            <Tab id="cambios" icon="branch" count={14}>Cambios</Tab>
            <Tab id="agentes" count={2} countTone="attention">Agentes</Tab>
            <Tab id="archivos" icon="folder">Archivos</Tab>
          </TabList>
          <TabPanel id="terminal">Terminal</TabPanel>
          <TabPanel id="cambios">Cambios</TabPanel>
          <TabPanel id="agentes">Agentes</TabPanel>
          <TabPanel id="archivos">Archivos</TabPanel>
        </Tabs>
      ))}
    </div>
  ),
};

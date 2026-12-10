import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type CSSProperties } from 'react';
import { Button } from '../../../components/Button/Button';
import { appVersion, draftSettings, engineOptions, modelsFacts, modelsFile, providerInfo, savedSettings, skills } from './fixtures';
import { SETTINGS_SECTIONS, type SettingsSectionId } from '../model';
import { Settings, SettingsWindow, type SettingsFacts, type SettingsProps } from '../Settings';

const facts: SettingsFacts = {
  providers: providerInfo,
  engines: engineOptions,
  skills,
  verifyJob: null,
  phoneCode: { code: '482 913', url: 'http://phantom.local:7420/emparejar', expiresIn: '4:32' },
  voiceInstalled: true,
  version: appVersion,
  models: modelsFacts,
};

/** Del tamaño de la ventana real sobre una pantalla de portátil. */
const frame: CSSProperties = { display: 'flex', height: 760, maxWidth: 1080 };

const meta = {
  title: 'Patterns/Settings',
  component: Settings,
  tags: ['!autodocs'],
  parameters: { layout: 'padded' },
  args: { values: savedSettings, facts, defaultSection: 'agents' },
  argTypes: {
    defaultSection: { control: 'select', options: SETTINGS_SECTIONS.map((section) => section.id) },
    values: { control: false },
    defaultDraft: { control: false },
    facts: { control: false },
  },
  render: (args: SettingsProps) => (
    <div style={frame}>
      <Settings key={args.defaultSection} {...args} />
    </div>
  ),
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Playground: Story = {};

const section = (id: SettingsSectionId): Story => ({ args: { defaultSection: id } });

export const Agents = section('agents');
export const Models = section('models');
export const Git = section('git');
export const Appearance = section('appearance');
export const Notices = section('notices');
export const Shortcuts = section('shortcuts');
export const Voice = section('voice');
export const Phone = section('phone');
export const Connections = section('connections');
export const Data = section('data');
export const Advanced = section('advanced');

/** Cambios sin guardar en Agentes, Avisos y Atajos: el pie los nombra y la barra los marca. */
export const Draft: Story = { args: { defaultDraft: draftSettings, defaultSection: 'notices' } };

/** Git en un proyecto que ya tiene su job de checks. */
export const GitWithVerify: Story = { args: { defaultSection: 'git', facts: { ...facts, verifyJob: 'docker compose run verify' } } };

/** Sin dispositivos, sin modelo de voz y sin sesiones en pausa: los estados vacíos. */
export const Empty: Story = {
  args: {
    defaultSection: 'phone',
    values: { ...savedSettings, phone: { devices: [] }, notices: { ...savedSettings.notices, muted: [] } },
    facts: { ...facts, voiceInstalled: false },
  },
};

/**
 * Conectada a medias, como en la app: `facts.live` nombra lo que guarda de verdad y el resto dice «No conectado»;
 * una sección entera fuera (`sections.phone`) explica por qué, y el pie cuenta lo que pasó al guardar.
 */
export const PartlyConnected: Story = {
  args: {
    defaultSection: 'agents',
    message: { tone: 'danger', text: 'No se guardó todo. Proveedores y motores: Codex no está habilitado.' },
    facts: {
      ...facts,
      live: ['agents.engines', 'agents.relay', 'agents.shell', 'git.integration', 'appearance.interfaceScale', 'notices.sound', 'notices.systemNotice', 'notices.doNotDisturb', 'shortcuts.overrides', 'voice.language', 'voice.vocabulary', 'data.export', 'data.import', 'data.folder', 'advanced.quit'],
      sections: {
        phone: { state: 'off', message: 'El emparejamiento del teléfono sigue en la app anterior; esta mesa aún no lo conecta.' },
        connections: { state: 'off', message: 'Las conexiones siguen en la app anterior; esta mesa aún no las conecta.' },
        notices: { state: 'note', message: 'La preferencia se guarda en este equipo; los avisos del sistema los emite otra parte de la app.' },
      },
      harness: { connected: false, label: 'Servicio del harness apagado' },
      enginesNote: 'Sin catálogo de modelos: Codex: no respondió en 20 s',
      voiceInstalled: false,
      voiceDetail: 'Falta el modelo de voz. Descarga un modelo ggml de whisper.cpp en ~/.cache/whisper.',
      diagnostics: JSON.stringify({ app: appVersion, host: { platform: 'linux', pid: 4821 } }, null, 2),
    },
  },
};

/**
 * Modelos con un error: el judge barato de directo (opus, tier 3) es más fuerte que el del carril (sonnet, tier 2).
 * El error se lee junto a su fila y Guardar espera hasta corregirlo.
 */
export const ModelsInvalid: Story = {
  args: {
    defaultSection: 'models',
    defaultDraft: {
      ...savedSettings,
      models: {
        ...savedSettings.models,
        file: { ...modelsFile, lanes: { ...modelsFile.lanes, direct: { ...modelsFile.lanes!.direct, judge: { ...modelsFile.lanes!.direct!.judge!, cascade: { first: { model: 'opus', variant: 'high' } } } } } },
      },
    },
  },
};

/** Un proyecto sin phantom.models.json y sin catálogo de OpenCode: se ofrece crearlo con Claude Code. */
export const ModelsMissing: Story = {
  args: {
    defaultSection: 'models',
    values: { ...savedSettings, models: { ...savedSettings.models, file: null } },
    facts: { ...facts, models: { ...modelsFacts, state: 'missing', catalog: modelsFacts.catalog.filter((entry) => entry.provider === 'claude'), catalogNote: 'No está el catálogo de OpenCode. Ejecuta `opencode models openrouter` una vez para descargarlo.' } },
  },
};

/** La ventana sobre la mesa: se abre con «Ajustes» (G, A) y se cierra con Esc, la X o pulsando fuera. */
export const Window: Story = {
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <Story />
      </div>
    ),
  ],
  render: (args) => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button variant="secondary" icon="settings" onPress={() => setOpen(true)}>
          Ajustes
        </Button>
        <SettingsWindow {...args} isOpen={open} onOpenChange={setOpen} />
      </>
    );
  },
};

/** Avisos en oscuro y claro, uno junto al otro. */
export const Matrix: Story = {
  /* Dos ventanas a la vez solo existen aquí: sus barras repiten nombre a propósito. */
  parameters: { a11y: { config: { rules: [{ id: 'landmark-unique', enabled: false }] } } },
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
      {(['dark', 'light'] as const).map((theme) => (
        <div key={theme} data-theme={theme} style={{ display: 'flex', height: 760, padding: 24, background: 'var(--ph-canvas)' }}>
          <Settings {...args} defaultSection="notices" values={{ ...savedSettings, appearance: { ...savedSettings.appearance, theme } }} />
        </div>
      ))}
    </div>
  ),
};

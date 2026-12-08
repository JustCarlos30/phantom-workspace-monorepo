/**
 * Datos de las stories de ajustes. Salen de lo que la app y el harness exponen hoy: proveedores y uso de la
 * mesa (`mesa/__stories__/fixtures`), proyectos reales, motores habilitados (Claude Code y OpenCode; Codex
 * solo chats y encargos), las rutas de Phantom Workspace y los umbrales del ADR 0008. La versión es de ejemplo.
 */
import { projects } from '../../mesa/__stories__/fixtures';
import type { Connection, EngineOption, PairedDevice, ProviderInfo, SettingsValues } from '../model';

export const providerInfo: ProviderInfo[] = [
  {
    id: 'claude',
    label: 'Claude',
    detected: { ok: true, path: '~/.local/bin/claude', version: '2.4.1' },
    plan: 'Max',
    usage: { notices: [{ kind: '5-hour', count: 1, resetsAt: '2026-12-07T16:40:00Z', active: true }] },
  },
  {
    id: 'codex',
    label: 'Codex',
    detected: { ok: true, path: '/usr/bin/codex', version: '0.71.0' },
    plan: 'Plus',
    usage: { usedPercent: 88, windowMinutes: 10080, resetsAt: '2026-12-14T08:00:00Z' },
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    detected: { ok: false, reason: 'No está en el PATH' },
  },
];

export const engineOptions: EngineOption[] = [
  { id: 'claude-code/sonnet', label: 'Claude Code · Sonnet', provider: 'claude' },
  { id: 'claude-code/opus', label: 'Claude Code · Opus', provider: 'claude' },
  { id: 'claude-code/haiku', label: 'Claude Code · Haiku', provider: 'claude' },
  { id: 'codex/gpt-5', label: 'Codex · GPT-5', provider: 'codex', onlyIn: ['chats', 'handoffs'] },
  { id: 'opencode/qwen3-coder', label: 'OpenCode · Qwen3 Coder', provider: 'opencode' },
];

export const skills = [
  { id: 'impeccable', label: 'impeccable', detail: 'Diseño de interfaz' },
  { id: 'card.prepare', label: 'card.prepare', detail: 'Plan y ruteo de una card' },
  { id: 'env.service', label: 'env.service', detail: 'Servicios de compose con x-phantom' },
  { id: 'memory.consolidate', label: 'memory.consolidate', detail: 'Pasar hallazgos a Knowledge' },
];

export const devices: PairedDevice[] = [
  { id: 'pixel', name: 'Pixel 9', kind: 'android', seen: 'ahora', online: true, capabilities: ['see', 'answer', 'talk'] },
  { id: 'firefox', name: 'Firefox en el portátil', kind: 'browser', seen: 'ayer, 22:14', online: false, capabilities: ['see'] },
];

export const connections: Connection[] = [
  { id: 'videos', label: 'Bitácora de videos', icon: 'activity', description: 'Guarda las grabaciones de pantalla de las sesiones con sus marcas de tiempo.', state: 'connected', detail: '3 videos esta semana' },
  { id: 'conventions', label: 'Convenciones', icon: 'note', description: 'Lee las convenciones adoptadas del proyecto y se las da a cada sesión.', state: 'not-ready', detail: 'Aparece cuando el proyecto tenga alguna adoptada' },
];

export const appVersion = { app: '0.38.2', electron: '39.1.0', harness: '1.12.0' };

export const savedSettings: SettingsValues = {
  agents: {
    enabled: { claude: true, codex: true, opencode: false },
    engines: { chats: 'claude-code/opus', handoffs: 'claude-code/sonnet', tasks: 'claude-code/sonnet', judge: 'claude-code/sonnet' },
    relay: true,
    relayOrder: ['claude', 'codex', 'opencode'],
    shell: '/bin/bash',
    harnessTimeout: 45,
    sessionDefaults: { project: 'phantom-workspace', permissionMode: 'ask' },
  },
  git: {
    base: 'main',
    worktreeRoot: '~/.local/state/phantom-workspace/worktrees',
    integration: { project: 'phantom-workspace', enabled: false, checks: '', detected: 'npm test' },
  },
  appearance: {
    /* El del sistema: así la story sigue al selector de tema de Storybook. */
    theme: 'system',
    density: 'comfortable',
    textSize: 'default',
    interfaceScale: 100,
    projects: projects.map((project) => ({ id: project.id, name: project.name, branch: project.branch, tone: project.ambient })),
  },
  notices: {
    settleSeconds: 20,
    onePerSession: true,
    sound: true,
    systemNotice: true,
    doNotDisturb: { on: false },
    muted: [{ id: 's6', title: 'Servidor de desarrollo', until: 'hasta que termine' }],
    digestAfter: 10,
    escalateAfter: 15,
    historyKeep: '7d',
  },
  shortcuts: { overrides: {}, autonomy: {} },
  voice: {
    language: 'es-MX',
    engine: 'whisper-local',
    vocabulary: ['Phantom', 'Titi', 'worktree', 'Storybook', 'harness', 'compose'],
    corrections: [
      { heard: 'fantom', meant: 'Phantom' },
      { heard: 'tití', meant: 'Titi' },
      { heard: 'guork tri', meant: 'worktree' },
    ],
    pauseMs: 900,
    sensitivity: 60,
    nativeAudio: true,
    modelsPath: '~/.local/share/phantom-workspace/voice',
  },
  phone: { devices },
  connections,
  data: {
    folder: '~/.local/state/phantom-workspace',
    includeHistory: false,
    lastExport: '28 de noviembre',
  },
  advanced: {
    onClose: 'background',
    gpu: true,
    dockerContext: 'default',
    routing: 'proxy',
  },
};

/** El mismo, con cambios sin guardar en tres secciones: para ver el borrador. */
export const draftSettings: SettingsValues = {
  ...savedSettings,
  agents: { ...savedSettings.agents, engines: { ...savedSettings.agents.engines, tasks: 'claude-code/haiku' } },
  notices: { ...savedSettings.notices, settleSeconds: 30, doNotDisturb: { on: true, until: 'hour', label: 'hasta las 16:00' } },
  shortcuts: { overrides: { 'canvas.note': 'Shift N' }, autonomy: { 'canvas.arrange': 'auto' } },
};

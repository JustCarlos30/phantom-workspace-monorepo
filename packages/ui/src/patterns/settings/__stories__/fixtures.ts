/**
 * Datos de las stories de ajustes. Salen de lo que la app y el harness exponen hoy: proveedores y uso de la
 * mesa (`mesa/__stories__/fixtures`), proyectos reales, motores habilitados (Claude Code y OpenCode; Codex
 * solo chats y encargos), las rutas de Phantom Workspace y los umbrales del ADR 0008. La versión es de ejemplo.
 */
import { projects } from '../../mesa/__stories__/fixtures';
import type { Connection, EngineOption, PairedDevice, ProviderInfo, SettingsValues } from '../model';
import { CLAUDE_VARIANTS, type CatalogModel, type ModelIssue, type ModelsFacts, type ModelsFile } from '../models';

/** Catálogo de ejemplo: los alias de Claude Code y unos de OpenRouter con su ventana y precio (models.dev). */
export const modelCatalog: CatalogModel[] = [
  ...(['haiku', 'sonnet', 'opus', 'fable'] as const).map((alias): CatalogModel => ({ id: `claude-code/${alias}`, name: `Claude ${alias}`, provider: 'claude', reasoning: true, images: true, variants: [...CLAUDE_VARIANTS] })),
  { id: 'openrouter/google/gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', provider: 'openrouter', context: 1048576, output: 65536, price: { input: 0.25, output: 1.5, cacheRead: 0.025 }, reasoning: true, images: true, variants: ['none', 'minimal', 'low', 'medium', 'high'] },
  { id: 'openrouter/deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash', provider: 'openrouter', context: 1048576, output: 384000, price: { input: 0.02, output: 0.2, cacheRead: 0.001 }, reasoning: true, images: true, variants: ['none', 'low', 'high', 'max'] },
  { id: 'openrouter/qwen/qwen3.8-flash', name: 'Qwen3.8 Flash', provider: 'openrouter', context: 1000000, output: 131072, price: { input: 0.15, output: 0.47 }, reasoning: true, images: true, variants: [] },
  { id: 'openrouter/z-ai/glm-5.2', name: 'GLM-5.2', provider: 'openrouter', context: 1000000, output: 131072, price: { input: 0.007, output: 0.03 }, reasoning: true, images: false, variants: ['none', 'high', 'xhigh'] },
  { id: 'openrouter/openai/gpt-5-mini', name: 'GPT-5 Mini', provider: 'openrouter', context: 400000, output: 128000, price: { input: 0.25, output: 2 }, reasoning: true, images: true, variants: ['minimal', 'low', 'medium', 'high'] },
];

/** El phantom.models.json del repositorio, resumido: Claude Code por carril con judge barato en cascada. */
export const modelsFile: ModelsFile = {
  version: 1,
  models: {
    haiku: { id: 'claude-code/haiku', tier: 1, price: { inputPerMTok: 0.1, outputPerMTok: 0.5 } },
    sonnet: { id: 'claude-code/sonnet', tier: 2, price: { inputPerMTok: 2, outputPerMTok: 10 } },
    opus: { id: 'claude-code/opus', tier: 3, price: { inputPerMTok: 4, outputPerMTok: 20 } },
  },
  planner: { model: 'haiku', variant: 'low' },
  lanes: {
    inspect: { executor: { ladder: [{ model: 'haiku', variant: 'low' }] } },
    direct: {
      executor: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }], start: { complexity: { simple: 0, complex: 1 }, risk: { high: 1 } } },
      judge: { model: 'sonnet', variant: 'low', auto: { minChangedLines: 20, minFiles: 3 }, cascade: { first: { model: 'haiku', variant: 'low' } } },
    },
    coordinated: {
      children: { ladder: [{ model: 'haiku', variant: 'medium' }, { model: 'sonnet', variant: 'medium' }] },
      judge: { model: 'sonnet', variant: 'high', retryChildren: true, cascade: { first: { model: 'haiku', variant: 'low' } } },
    },
    live: { judge: { model: 'sonnet', variant: 'medium' } },
  },
  escalation: { maxSteps: 1, on: ['checks_exhausted', 'judge_rejected'], roundsPerStep: 1, carry: 'patch' },
};

/**
 * Validación de ejemplo para las stories: solo dos reglas del harness (alias declarado y judge barato no más
 * fuerte que el del carril). La app usa la completa (`apps/desktop/src/shared/models-file.ts`).
 */
export function exampleValidate(file: ModelsFile): ModelIssue[] {
  const issues: ModelIssue[] = [];
  const tier = (alias: string) => file.models[alias]?.tier ?? 0;
  for (const [id, lane] of Object.entries(file.lanes ?? {})) {
    const judge = lane?.judge;
    if (!judge) continue;
    if (!file.models[judge.model]) issues.push({ path: `lanes.${id}.judge.model`, message: `«${judge.model}» no está declarado en Modelos`, level: 'error' });
    if (judge.cascade && tier(judge.cascade.first.model) > tier(judge.model)) {
      issues.push({ path: `lanes.${id}.judge.cascade.first.model`, message: `El judge barato (tier ${tier(judge.cascade.first.model)}) no puede ser más fuerte que el del carril (tier ${tier(judge.model)})`, level: 'error' });
    }
  }
  return issues;
}

export const modelsFacts: ModelsFacts = {
  path: '/home/carlos/phantom-workspace/phantom.models.json',
  state: 'ready',
  catalog: modelCatalog,
  contextCap: 140000,
  validate: exampleValidate,
};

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
  models: {
    file: modelsFile,
    app: { coordinator: { provider: 'claude', model: 'haiku' }, titleModel: 'openrouter/google/gemini-3.1-flash-lite' },
  },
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

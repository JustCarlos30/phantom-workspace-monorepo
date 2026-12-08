/**
 * API pública del patrón Session. Lo de `__stories__/` (stories, fixtures, demo) solo lo carga Storybook.
 */

export * from './model';
export * from './tree';
export * from './mesa';
export { SESSION_NODE_SIZE, SessionNode } from './SessionNode';
export type { AttachableObject, SessionConfig, SessionNodeProps, SessionPresence } from './SessionNode';
export { filterModels, MODEL_DEFAULT_LABEL, MODEL_SEARCH_FROM, ModelPicker, type ModelPickerProps } from './ModelPicker';
export { SetupBand, type SetupBandProps, type SetupBandStage, type SetupBandState } from './SetupBand';
export { SessionTree, type LaunchVerb, type SessionTreeProps } from './SessionTree';
export { ATTACH_HINT, OpenChangesContext, PlanTicks, SessionThread } from './SessionParts';
export type { ContextHandlers, DecisionHandlers, PermissionDecision } from './SessionParts';

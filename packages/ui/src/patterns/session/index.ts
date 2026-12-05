/**
 * API pública del patrón Session. Lo de `__stories__/` (stories, fixtures, demo) solo lo carga Storybook.
 */

export * from './model';
export * from './tree';
export * from './mesa';
export { SESSION_NODE_SIZE, SessionNode } from './SessionNode';
export type { AttachableObject, SessionConfig, SessionNodeProps, SessionPresence } from './SessionNode';
export { SessionTree, type LaunchVerb, type SessionTreeProps } from './SessionTree';
export { ATTACH_HINT, OpenChangesContext, PlanTicks, SessionThread } from './SessionParts';
export type { ContextHandlers, DecisionHandlers, PermissionDecision } from './SessionParts';

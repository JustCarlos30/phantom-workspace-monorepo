/**
 * API pública del patrón Canvas. La app y los demás patrones importan de aquí (`@ds/patterns/canvas`);
 * lo de `__stories__/` (stories, fixtures, capturas) solo lo carga Storybook.
 */

export { Canvas, CANVAS_ZOOM_STEP, type CanvasFocus, type CanvasFreeNode, type CanvasHandle, type CanvasProps, type CanvasRenderNode } from './Canvas';
export * from './types';
export type { CanvasHit } from './engine/useSelection';
export * from './selection';

/* Nodos del plano. */
export { TaskMark, TaskNode, CANVAS_STATUS_KEY, shortenPath, type TaskMarkProps, type TaskNodeProps } from './TaskNode';
export { NodeHead, type NodeHeadProps, type NodeHeadState } from './NodeHead';
export { ASK_MENU, AskField, CommentPins, CommentThreads, ObjectNode, OwnerChip, PlaneAction } from './ObjectNode';
export type { ObjectNodeProps, ObjectStateLine, OwnerChipProps, ThreadHandlers } from './ObjectNode';
export { NoteNode, type NoteAction, type NoteNodeProps } from './NoteNode';
export { ImageNode, imageNodeSize, type ImageAction, type ImageNodeProps } from './ImageNode';
export { BrowserNode, PreviewRow, type BrowserAction, type BrowserNodeProps, type PreviewRowProps } from './BrowserNode';
export { COMPARE_MAX, CompareNode, type CompareNodeProps } from './CompareNode';
export { GroupNode, type GroupNodeProps } from './GroupNode';
export { OwnerLine, type OwnerLineProps } from './OwnerLine';
export { InlineMarkdown, Markdown, parseMarkdown } from './markdown';

/* Modelo sin React. */
export * from './objects';
export * from './group';
export { deriveLayout, nodeHeight, NODE_WIDTH, type CanvasLayout, type LayoutEdge, type LayoutNode, type LayoutRegion } from './layout';

/* Motor: cámara pura y estado por repo. */
export { BAND_MID, BAND_NEAR, MAX_Z, MIN_Z, ZOOM_STEP, bandFor, type Camera, type Rect } from './engine/camera';
export { createCanvasStore, type CanvasState, type CanvasStore } from './engine/canvasStore';

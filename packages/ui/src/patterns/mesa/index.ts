/**
 * API pública de la mesa: los instrumentos que flotan sobre el lienzo (TopBar, CanvasBar, SessionRail,
 * Phantom, Dock), el compositor, el minimapa, el aura de la voz, el registro de comandos y el modelo.
 * HoverCard, Instrument y format son piezas internas de los instrumentos.
 */
export { TopBar, bindCanvasView, CANVAS_VIEW_KEYS, type TopBarProps, type TopBarViewAction } from './TopBar';
export { CanvasBar, type CanvasBarProps } from './CanvasBar';
export { SessionRail, sessionRailOcclusion, type RailBlock, type RailHost, type SessionAction, type SessionRailProps } from './SessionRail';
export {
  Phantom,
  type PhantomAlert,
  type PhantomGroup,
  type PhantomProps,
  type PhantomRow,
  type PhantomStep,
  type PhantomStepStatus,
  type PhantomTurn,
} from './Phantom';
export { Dock, type DockProps } from './Dock';
export { Composer, PHANTOM_TARGET, type ComposerProps, type ComposerTarget } from './Composer';
export { paletteMatches, PALETTE_KIND_WORD, type PaletteItem, type PaletteKind } from './palette';
export {
  Minimap,
  useCanvasMinimap,
  type MinimapItem,
  type MinimapKind,
  type MinimapMeta,
  type MinimapProps,
  type MinimapViewSource,
} from './Minimap';
export { VoiceAura, type VoiceAuraProps } from './VoiceAura';
export { useDictationField, useTranscript, useVoice, type TranscriptSource, type Voice } from './useVoice';
export { mergeDictation, type VoiceEngine, type VoiceEngineStatus } from './dictation';
export { CommandProvider, useCommands, useRunCommand, type CommandHandlers, type CommandProviderProps } from './CommandProvider';
export * from './commands';
export * from './model';

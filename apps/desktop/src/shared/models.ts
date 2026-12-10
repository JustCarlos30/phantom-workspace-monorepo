/**
 * Contrato del configurador de modelos entre el main y el renderer: el `phantom.models.json` del proyecto abierto,
 * el catálogo de OpenRouter que OpenCode guarda en caché (models.dev) y los modelos que usa la propia app
 * (coordinador y títulos de sesión). Validación del archivo: `models-file.ts`.
 */
import type { ModelIssue, ModelsFile } from './models-file';

/** Un modelo que se puede elegir: los alias de Claude Code y los de OpenRouter del catálogo. */
export interface CatalogModel {
  /** Id completo como lo ejecuta el harness: `claude-code/sonnet`, `openrouter/google/gemini-3.1-flash-lite`. */
  id: string;
  name: string;
  provider: 'claude' | 'openrouter';
  /** Ventana de contexto y salida máxima, en tokens. Claude Code no las publica aquí. */
  context?: number;
  output?: number;
  /** USD por millón de tokens. */
  price?: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
  reasoning: boolean;
  images: boolean;
  /** Variantes que admite (`--variant`): los esfuerzos de Claude o los del catálogo. Vacío: sin variantes. */
  variants: string[];
}

/** Quién lleva la conversación de Phantom (la isla de abajo). */
export interface CoordinatorEngine { provider: 'claude' | 'opencode'; model: string }

/** Modelos de la app. Nulo en lo guardado: el predeterminado. */
export interface AppModels {
  coordinator: CoordinatorEngine;
  /** Modelo ligero de OpenRouter con el que OpenCode pone título a las sesiones. */
  titleModel: string;
}

export interface ModelsSnapshot {
  /** Sin proyecto abierto no hay archivo que editar. */
  project: { name: string; path: string } | null;
  /** Ruta absoluta de `phantom.models.json`, o nulo sin proyecto. */
  file: string | null;
  /** Lo que hay en disco: el documento, que no existe todavía, o por qué no se pudo leer. */
  state: 'ready' | 'missing' | 'unreadable' | 'no-project';
  document: ModelsFile | null;
  /** Huella del texto leído: guardar sobre un archivo que cambió fuera de la app se rechaza. */
  revision: string | null;
  problem: string | null;
  /** Errores y avisos del archivo tal como está en disco. */
  issues: ModelIssue[];
  catalog: { models: CatalogModel[]; file: string; problem: string | null };
  /** Tope de contexto por sesión (`CONTEXT_CAP`), en tokens. */
  contextCap: number;
  /** Modelos de la app en vigor (con los predeterminados resueltos) y si son los predeterminados. */
  app: AppModels & { defaults: { coordinator: boolean; titleModel: boolean } };
}

export interface ModelsSaveInput {
  document: ModelsFile;
  /** La `revision` que se leyó (nula si el archivo no existía). */
  revision: string | null;
}

export type ModelsSaveResult = { saved: true; snapshot: ModelsSnapshot } | { saved: false; issues: ModelIssue[]; message: string };

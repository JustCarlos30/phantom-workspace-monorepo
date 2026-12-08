/**
 * Lo que el main lee del harness para la hoja «Contexto»: memoria, documentos con `sources:` y skills del
 * proyecto abierto. Son documentos ya validados en el main (`main/context.ts`); el renderer solo los traduce.
 */

/** Cada parte se lee por separado: si una falla, las otras se enseñan y la que falló dice por qué. */
export type ContextSection<T> = { ok: true; value: T } | { ok: false; message: string };

/** Una memoria de Knowledge (`memory_query list`), con su vigencia calculada contra la evidencia. */
export interface MemoryDocument {
  id: string;
  key: string;
  kind: 'rule' | 'decision' | 'fact' | 'hypothesis';
  title: string;
  body: string;
  scope: string;
  space: 'project' | 'workspace';
  revision: number;
  state: 'active' | 'retired';
  validity: { status: 'current' | 'stale' | 'retired'; changedEvidence?: { path: string; reason: string }[] };
  evidence: { path: string; observedAt: string }[];
  origin: { kind: string; declared: boolean };
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

/** Un documento con `sources:` y si su código cambió después de su última edición (`docs`). */
export interface DocDriftDocument {
  path: string;
  status: 'current' | 'stale' | 'missing_sources' | 'invalid';
  sources: string[];
  missing?: string[];
  commits?: { hash: string; date: string; subject: string }[];
  commitCount?: number;
  uncommitted?: string[];
  editing?: boolean;
  lastUpdate?: string | null;
  /** Solo en `invalid`: por qué no se pudo leer su frontmatter. */
  reason?: string;
}

/** Una skill publicada y activa, general o del proyecto (`skills_resolve`). Sin cuerpo. */
export interface SkillDocument {
  ref: { scope: string; id: string; version: string; sha256: string };
  description: string;
  actions: string[];
  requiresTools: string[];
}

export interface ContextDocument {
  project: { id: string; name: string; path: string };
  readAt: string;
  memory: ContextSection<MemoryDocument[]>;
  documents: ContextSection<DocDriftDocument[]>;
  /** `total` es lo que el harness dijo tener; `entries` puede traer menos (`truncated`). */
  skills: ContextSection<{ entries: SkillDocument[]; total: number; truncated: boolean }>;
}

/** Corregir una memoria: título y texto nuevos sobre la revisión que se leyó, con el motivo. */
export interface MemoryEditRequest { id: string; revision: number; title: string; body: string; reason: string }
/** Retirar una memoria en la revisión que se leyó, con el motivo. */
export interface MemoryRetireRequest { id: string; revision: number; reason: string }
/**
 * Resultado de una escritura de memoria. `conflict`: la revisión ya no es la que se leyó (otra sesión la cambió);
 * no se escribió nada y hay que volver a leer.
 */
export type MemoryWriteResult = { ok: true; revision: number } | { ok: false; conflict: true; message: string };

/** `memory_query history`: cada revisión con el motivo escrito al crearla, corregirla o retirarla. */
export interface MemoryHistoryDocument {
  id: string;
  revisions: { revision: number; reason: string; at: string; title: string }[];
}

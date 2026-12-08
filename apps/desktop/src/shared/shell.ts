/** Documentos del shell de escritorio que cruzan el IPC (`shell:*`). */

export interface ShellInfo {
  /** Versión de la app (`package.json`). */
  version: string;
  packaged: boolean;
}

/** ¿Puede la app pedir el arranque del host? Solo si su unidad de systemd de usuario está instalada. */
export type HostServiceStatus =
  | { available: true; unit: string; active: boolean }
  | { available: false; reason: string };

/**
 * API pública de la ficha de tarea: la hoja, el documento que pinta (también el del `.html`) y el modelo.
 *
 * `exportHtml` no se reexporta: arrastra `react-dom/server` y no debe entrar en el bundle de la app.
 * Para exportar desde fuera está `downloadTaskHtml`, que lo carga con `import()` al llamarla.
 */
import type { DownloadTaskHtmlOptions } from './exportHtml';
import type { TaskRecord } from './model';

export { TaskSheet, type TaskSheetProps } from './TaskSheet';
export { TaskDocument, type TaskDocumentProps } from './TaskDocument';
export * from './model';
export type { DownloadTaskHtmlOptions } from './exportHtml';

/** Descarga el `.html` autónomo de la ficha. Devuelve la limpieza que revoca la URL del blob. */
export async function downloadTaskHtml(task: TaskRecord, options?: DownloadTaskHtmlOptions): Promise<() => void> {
  const { downloadTaskHtml: download } = await import('./exportHtml');
  return download(task, options);
}

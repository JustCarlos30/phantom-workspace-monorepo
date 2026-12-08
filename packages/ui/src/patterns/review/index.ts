/**
 * API pública de la revisión: la hoja, el archivo de diff que pinta y el modelo (revisión, archivos,
 * trozos, agrupación y cuentas). El resaltado de sintaxis es interno.
 */
export { ReviewSheet, type ReviewSheetProps } from './ReviewSheet';
export { DiffFile, type DiffFileProps, type DiffMode, type LineSelection, type ReviewComment } from './DiffFile';
export { diffScope } from './Review.css';
export * from './model';

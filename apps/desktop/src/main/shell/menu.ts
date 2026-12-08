/**
 * Plantillas del menú nativo y del menú de la bandeja. Son datos: las acciones llegan inyectadas, así se
 * pueden leer en una prueba sin Electron.
 */
import type { MenuItemConstructorOptions } from 'electron';
import type { AttentionSnapshot } from '../../shared/coordinator';
import { itemLabel, needCount, needLabel } from './notice';

export interface MenuActions {
  showWindow(): void;
  openFolder(): void;
  closeWindow(): void;
  quit(): void;
}

export interface MenuContext {
  platform: NodeJS.Platform;
  packaged: boolean;
  /** La app sigue viva sin ventana (hay bandeja, o es macOS): cerrar la ventana no es salir. */
  background: boolean;
}

/** Menú de la aplicación: ventana, edición y vista. Recargar y las DevTools solo existen sin empaquetar. */
export function appMenu(actions: MenuActions, { platform, packaged, background }: MenuContext): MenuItemConstructorOptions[] {
  const mac = platform === 'darwin';
  return [
    { label: 'Phantom Workspace', submenu: [
      { label: 'Abrir ventana', click: actions.showWindow },
      { label: 'Abrir carpeta…', accelerator: 'CmdOrCtrl+O', click: actions.openFolder },
      { type: 'separator' },
      { label: background ? 'Cerrar ventana (Phantom sigue abierto)' : 'Cerrar ventana', accelerator: 'CmdOrCtrl+W', click: actions.closeWindow },
      { label: 'Salir', accelerator: 'CmdOrCtrl+Q', click: actions.quit },
    ] },
    { label: 'Editar', submenu: [
      { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
      { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' },
    ] },
    { label: 'Ver', submenu: [
      { role: 'togglefullscreen', label: 'Pantalla completa' },
      ...(packaged ? [] : [{ role: 'reload', label: 'Recargar' }, { role: 'toggleDevTools', label: 'Herramientas de desarrollo' }] satisfies MenuItemConstructorOptions[]),
    ] },
    ...(mac ? [{ role: 'windowMenu', label: 'Ventana' }] satisfies MenuItemConstructorOptions[] : []),
  ];
}

export interface TrayActions {
  showWindow(): void;
  /** Enfoca la ventana y vuela a lo que pide ese aviso. */
  openItem(itemId: string): void;
  quit(): void;
}

const TRAY_ITEMS = 6;

/** Menú de la bandeja: cuántos te necesitan, los primeros avisos (cada uno lleva a su sesión), abrir y salir. */
export function trayMenu(snapshot: AttentionSnapshot | null, actions: TrayActions): MenuItemConstructorOptions[] {
  const count = needCount(snapshot), items = count ? snapshot!.items : [];
  return [
    { label: needLabel(count), enabled: false },
    ...items.slice(0, TRAY_ITEMS).map(item => ({ label: itemLabel(item), click: () => actions.openItem(item.id) })),
    ...(items.length > TRAY_ITEMS ? [{ label: `y ${items.length - TRAY_ITEMS} más`, enabled: false }] : []),
    { type: 'separator' },
    { label: 'Abrir Phantom Workspace', click: actions.showWindow },
    { label: 'Salir', click: actions.quit },
  ];
}

/**
 * Permisos de Chromium para la sesión de la ventana propia. Sin manejador Electron concede todo (micrófono,
 * cámara, ubicación, avisos…) sin preguntar; aquí se concede solo lo que la app usa y se deniega el resto.
 * La partición del navegador del lienzo tiene su propio manejador, que lo deniega todo (`main/index.ts`).
 */
import type { Session, WebContents } from 'electron';

export interface PermissionAsk {
  permission: string;
  /** Lo pide el marco principal de una ventana propia (no un iframe, un `<webview>` ni las DevTools). */
  ownMainFrame: boolean;
  /** Para `media`: qué se pide. En una petición llegan todos los tipos; en una comprobación, uno o ninguno. */
  mediaTypes?: readonly string[];
}

/**
 * Lo que la app usa: el micrófono (dictado, `voz.md`) y escribir en el portapapeles (copiar del lienzo).
 * `media` sin tipo o con vídeo se deniega: la app no usa cámara ni captura de pantalla.
 */
export function permissionAllowed({ permission, ownMainFrame, mediaTypes }: PermissionAsk): boolean {
  if (!ownMainFrame) return false;
  if (permission === 'clipboard-sanitized-write') return true;
  if (permission === 'media') return Boolean(mediaTypes?.length) && mediaTypes!.every(type => type === 'audio');
  return false;
}

/** Instala los dos manejadores (petición y comprobación) en la sesión. `isOwn` dice si el contenido es una ventana propia. */
export function guardPermissions(target: Session, isOwn: (contents: WebContents) => boolean): void {
  target.setPermissionRequestHandler((contents, permission, callback, details) => {
    const media = details as { mediaTypes?: string[]; isMainFrame?: boolean };
    callback(permissionAllowed({ permission, ownMainFrame: Boolean(contents && isOwn(contents) && media.isMainFrame !== false), mediaTypes: media.mediaTypes }));
  });
  target.setPermissionCheckHandler((contents, permission, _origin, details) =>
    permissionAllowed({
      permission, ownMainFrame: Boolean(contents && isOwn(contents) && details.isMainFrame !== false),
      mediaTypes: details.mediaType && details.mediaType !== 'unknown' ? [details.mediaType] : undefined,
    }));
  // Dispositivos (USB, HID, serie, Bluetooth): la app no usa ninguno.
  target.setDevicePermissionHandler(() => false);
}

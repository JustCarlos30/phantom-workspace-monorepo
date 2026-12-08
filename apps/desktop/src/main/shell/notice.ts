/**
 * Qué se le dice a Carlos fuera de la ventana: la cuenta de la bandeja y la insignia, y qué avisos del
 * coordinador (`AttentionSnapshot`) merecen una notificación del sistema. Todo son funciones puras; quien
 * habla con Electron es `./index.ts`.
 */
import type { AttentionItem, AttentionSnapshot } from '../../shared/coordinator';
import type { NoticePreferences } from '../../shared/settings';

/** Preferencias de avisos, como las necesita el shell. Salen de Ajustes (`shellPreferences`); sin él vale el valor por defecto. */
export interface ShellPreferences {
  /** No molestar: no hay notificaciones del sistema. La bandeja y la insignia siguen contando. */
  doNotDisturb: boolean;
  /** La notificación suena. */
  sound: boolean;
  /** Sesiones (nodos del host) que no se vigilan: sus avisos no producen notificación. */
  muted?: readonly string[];
}
export const DEFAULT_PREFERENCES: ShellPreferences = { doNotDisturb: false, sound: true };

/**
 * De los avisos de Ajustes (perfil) a lo que decide el shell: sin «aviso del sistema» o con «no molestar»
 * vigente no hay notificación; las sesiones sin vigilar no avisan.
 */
export function shellPreferences(notices: NoticePreferences): ShellPreferences {
  return { doNotDisturb: notices.doNotDisturb || !notices.systemNotice, sound: notices.sound, muted: notices.muted };
}

/** Lo que sí se vigila: fuera los avisos de las sesiones en pausa. Un aviso sin nodo (tareas del proyecto) no se puede pausar. */
export function watched<T extends Pick<AttentionItem, 'nodeId'>>(items: readonly T[], muted: readonly string[] = []): T[] {
  return muted.length ? items.filter(item => !item.nodeId || !muted.includes(item.nodeId)) : [...items];
}

const WORD: Record<AttentionItem['kind'], string> = { permission: 'Permiso', question: 'Pregunta', review: 'Para revisar', blocked: 'Bloqueada' };
const TITLE_MAX = 120, BODY_MAX = 300;
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Cuántos te necesitan. Sin conexión con el host la lista no es de fiar: no se cuenta nada. */
export function needCount(snapshot: AttentionSnapshot | null): number {
  return snapshot?.status.state === 'connected' ? snapshot.items.length : 0;
}

/** «2 te necesitan», «1 te necesita», «Nadie te necesita». */
export function needLabel(count: number): string {
  const pending = Number.isInteger(count) && count > 0 ? count : 0;
  return pending === 0 ? 'Nadie te necesita' : pending === 1 ? '1 te necesita' : `${pending} te necesitan`;
}

export const TRAY_TITLE = 'Phantom Workspace';
export const trayTooltip = (count: number) => (count > 0 ? `${TRAY_TITLE} · ${needLabel(count)}` : TRAY_TITLE);

/** Una fila de la bandeja: de qué proyecto y sesión es. */
export const itemLabel = (item: AttentionItem) => cut(`${item.projectName} · ${item.title}`, 80);

/** Lo que distingue un aviso de otro en la misma sesión: si cambia lo que pide, es un aviso nuevo. */
const signature = (item: AttentionItem) => `${item.kind}\n${item.ask}`;

export type Seen = ReadonlyMap<string, string>;

/**
 * Lo que acaba de pasar a necesitar a Carlos respecto de la foto anterior. Solo cuenta lo que interrumpe
 * (permisos, preguntas, bloqueos); lo que espera sin interrumpir (revisiones, tareas del host) va a la bandeja
 * pero no salta. Con el host sin conexión no hay nada nuevo y lo visto se conserva: al reconectar no se
 * repite lo que ya se avisó.
 */
export function arrivals(seen: Seen | null, snapshot: AttentionSnapshot): { fresh: AttentionItem[]; seen: Seen } {
  if (snapshot.status.state !== 'connected') return { fresh: [], seen: seen ?? new Map() };
  const next = new Map<string, string>();
  const fresh: AttentionItem[] = [];
  for (const item of snapshot.items) {
    if (item.notice !== 'interrupt') continue;
    next.set(item.id, signature(item));
    if (seen?.get(item.id) !== signature(item)) fresh.push(item);
  }
  return { fresh, seen: next };
}

export interface SystemNotice {
  title: string;
  body: string;
  silent: boolean;
  /** A dónde lleva el clic. */
  itemId: string;
}

export interface NoticeContext {
  /** La ventana está visible y enfocada: Carlos ya lo está viendo en la isla. */
  focused: boolean;
  preferences: ShellPreferences;
}

/**
 * La notificación del sistema que corresponde a lo recién llegado: ninguna con la ventana enfocada o en «no
 * molestar»; una por aviso si llegó uno, y una sola que los resume si llegaron varios a la vez. Lo que llega
 * de una sesión sin vigilar no cuenta.
 */
export function planNotice(arrived: readonly AttentionItem[], { focused, preferences }: NoticeContext): SystemNotice | null {
  const fresh = watched(arrived, preferences.muted);
  const [first] = fresh;
  if (!first || focused || preferences.doNotDisturb) return null;
  const silent = !preferences.sound;
  if (fresh.length === 1) return { title: cut(itemLabel(first), TITLE_MAX), body: cut(`${WORD[first.kind]}: ${first.ask}`, BODY_MAX), silent, itemId: first.id };
  return {
    title: needLabel(fresh.length), silent, itemId: first.id,
    body: cut(fresh.slice(0, 3).map(item => `${itemLabel(item)} (${WORD[item.kind].toLowerCase()})`).join('\n') + (fresh.length > 3 ? `\ny ${fresh.length - 3} más` : ''), BODY_MAX),
  };
}

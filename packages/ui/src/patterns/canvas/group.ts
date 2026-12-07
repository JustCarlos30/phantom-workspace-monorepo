/**
 * El grupo del lienzo: la misión dibujada (DESIGN.md, «Tres decisiones», 2). Un marco con título que se
 * pliega a un chip. Pertenecer es estar dentro: lo que el marco encierra es de esa misión.
 * Estado: alpha. Estado local de la UI: el harness no agrupa (una card coordinada es otra cosa).
 */
import type { StatusKey } from '../../components/Status/Status';

/** Los ocho tonos del sistema (`--ph-sys-<tono>`), en el orden del círculo cromático. */
export const GROUP_TONES = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'] as const;
export type GroupTone = (typeof GROUP_TONES)[number];

export const GROUP_TONE_LABEL: Record<GroupTone, string> = {
  red: 'Rojo',
  orange: 'Naranja',
  yellow: 'Amarillo',
  green: 'Verde',
  cyan: 'Cian',
  blue: 'Azul',
  purple: 'Morado',
  pink: 'Rosa',
};

/**
 * Los cinco colores de zona de la app (`src/canvas-ui.css`) pasan a los tonos del sistema. `slate` era gris
 * azulado y no hay neutro entre los ocho: va a azul. `amber` va a naranja para no confundirse con «te necesita».
 */
export const LEGACY_ZONE_TONE: Record<'iris' | 'mint' | 'amber' | 'rose' | 'slate', GroupTone> = {
  iris: 'purple',
  mint: 'green',
  amber: 'orange',
  rose: 'pink',
  slate: 'blue',
};

export type GroupMemberKind = 'session' | 'note' | 'browser' | 'image';

/** Lo que el marco encierra, visto desde el grupo: qué es y, si es una sesión, cómo está (`sessionState`). */
export interface GroupMember {
  id: string;
  kind: GroupMemberKind;
  title: string;
  /** Tono de `sessionState`; solo las sesiones lo traen. */
  tone?: StatusKey;
  /** `sessionState(...).needsYou`. */
  needsYou?: boolean;
}

export interface CanvasGroup {
  id: string;
  /** El título es la misión. */
  title: string;
  tone: GroupTone;
  /** Caja del marco en el plano. Plegado, el marco no se pinta pero conserva su caja para desplegarse igual. */
  x: number;
  y: number;
  width: number;
  height: number;
  collapsed?: boolean;
  members: readonly GroupMember[];
  /** Próxima acción de la misión. Sus notas no van aquí: son una nota dentro del marco. */
  next?: string;
}

/** Caja del chip en unidades del plano. La misma en las tres bandas, como la del nodo de sesión. */
export const GROUP_CHIP_SIZE = { width: 480, height: 104 } as const;

/** Alto de la cabecera del marco en el plano: lo que hay debajo es el sitio de sus objetos. */
export const GROUP_HEAD_HEIGHT = 112;

const KIND_WORD: Record<GroupMemberKind, [string, string]> = {
  session: ['sesión', 'sesiones'],
  note: ['nota', 'notas'],
  browser: ['navegador', 'navegadores'],
  image: ['imagen', 'imágenes'],
};

const count = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`;

export interface GroupSummary {
  /** El estado que manda en el grupo, con la misma regla que la sesión: amarillo y rojo solo si te bloquea. */
  tone: StatusKey | null;
  /** «2 te necesitan», «1 falló», «3 trabajando»; null si nada se mueve. */
  word: string | null;
  needsYou: boolean;
  /** Lo que contiene: «3 sesiones · 1 nota». */
  contents: string;
  /** Para el borde del lienzo cuando el grupo plegado o fuera de vista esconde algo que te necesita. */
  attention?: 'blocked' | 'review';
}

/**
 * Lo que el grupo cuenta de sus objetos. Un solo estado, por prioridad: te necesitan, fallaron, trabajando.
 * Terminar y estar quieto no suben: el grupo calla cuando nada pide nada.
 */
export function groupSummary(members: readonly GroupMember[]): GroupSummary {
  const sessions = members.filter((member) => member.kind === 'session');
  const blocking = sessions.filter((member) => member.needsYou);
  const asking = blocking.filter((member) => member.tone !== 'error').length;
  const failing = blocking.filter((member) => member.tone === 'error').length;
  const working = sessions.filter((member) => member.tone === 'working').length;

  const kinds = (['session', 'note', 'browser', 'image'] as const)
    .map((kind) => [kind, members.filter((member) => member.kind === kind).length] as const)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => count(n, KIND_WORD[kind]));
  const contents = kinds.length ? kinds.join(' · ') : 'Vacío';

  if (failing > 0) return { tone: 'error', word: failing === 1 ? '1 falló' : `${failing} fallaron`, needsYou: true, contents, attention: 'blocked' };
  if (asking > 0) return { tone: 'attention', word: asking === 1 ? '1 te necesita' : `${asking} te necesitan`, needsYou: true, contents, attention: 'blocked' };
  if (working > 0) return { tone: 'working', word: `${working} trabajando`, needsYou: false, contents };
  return { tone: null, word: null, needsYou: false, contents };
}

/** Pertenecer es estar dentro: un objeto es del grupo si su centro cae en el marco, bajo la cabecera o no. */
export function contains(group: Pick<CanvasGroup, 'x' | 'y' | 'width' | 'height'>, box: { x: number; y: number; width: number; height: number }) {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return cx >= group.x && cx <= group.x + group.width && cy >= group.y && cy <= group.y + group.height;
}

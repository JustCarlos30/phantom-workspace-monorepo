/**
 * Lo que ofrecen el menú contextual del lienzo y la barra de la selección, decidido sin React: sobre qué se
 * actúa (el nodo pulsado o toda la selección), a qué espacios puede ir y qué significa «cerrar» para cada cosa.
 * Se prueba con `node --test`.
 */
export type TargetKind = 'session' | 'note' | 'image' | 'browser' | 'group';

export interface Target {
  id: string;
  kind: TargetKind;
  title: string;
}

/** Sobre qué actúa el menú de un nodo: toda la selección si el nodo pulsado forma parte de una de varios; si no, solo él. */
export function menuTargets(nodeId: string, selection: readonly string[]): string[] {
  return selection.length > 1 && selection.includes(nodeId) ? [...selection] : [nodeId];
}

/** Los espacios a los que se puede mover algo que está en `current`: todos menos ese. */
export function otherSpaces<T extends { id: string }>(spaces: readonly T[], current: string | undefined): T[] {
  return spaces.filter((space) => space.id !== (current ?? ''));
}

/** Qué le pasa a cada cosa al cerrar un conjunto: las sesiones se cierran, los navegadores se ocultan y lo demás se borra. */
export function dismissPlan(targets: readonly Target[]): { sessions: string[]; closed: string[]; removed: string[] } {
  return {
    sessions: targets.filter((target) => target.kind === 'session').map((target) => target.id),
    closed: targets.filter((target) => target.kind === 'browser').map((target) => target.id),
    removed: targets.filter((target) => target.kind !== 'session' && target.kind !== 'browser').map((target) => target.id),
  };
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** La consecuencia de cerrar un conjunto, en una frase, para el diálogo de confirmación. */
export function dismissSummary(targets: readonly Target[]): string {
  const plan = dismissPlan(targets);
  const parts = [
    plan.sessions.length ? `${count(plan.sessions.length, 'sesión se cierra', 'sesiones se cierran')} y deja${plan.sessions.length === 1 ? '' : 'n'} el lienzo` : null,
    plan.closed.length ? `${count(plan.closed.length, 'navegador se cierra', 'navegadores se cierran')} y sigue${plan.closed.length === 1 ? '' : 'n'} en la barra` : null,
    plan.removed.length ? `${count(plan.removed.length, 'objeto se borra', 'objetos se borran')} (se puede deshacer justo después)` : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return 'No hay nada que cerrar.';
  const last = parts.pop()!;
  const text = parts.length ? `${parts.join(', ')} y ${last}` : last;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** Lo que pasa al borrar un espacio, en una frase. */
export function removeSpaceSummary(name: string, inside: number): string {
  return inside === 0 ? `«${name}» está vacío.` : `${count(inside, 'cosa pasa', 'cosas pasan')} a Principal, donde ${inside === 1 ? 'estaba' : 'estaban'}. No se cierra ni se borra nada.`;
}

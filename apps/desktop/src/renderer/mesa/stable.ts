/**
 * Valores que conservan su identidad mientras digan lo mismo. Una foto del host que solo trae texto de una
 * conversación cambia la lista de sesiones, y con ella todo lo que se deriva de la lista; lo que React compara
 * por identidad (dependencias, props, valores de contexto) no debe cambiar si su contenido no cambió. Importa
 * sobre todo en los contextos que envuelven el lienzo: al cambiar uno, React recorre el árbol entero buscando
 * quién lo lee (medido el 2026-12-07: era el 60 % del tiempo de cada foto con 50 sesiones largas).
 */
import { useRef } from 'react';

/** El valor anterior si `same` dice que el nuevo es igual. */
export function useStable<T>(value: T, same: (before: T, next: T) => boolean): T {
  const kept = useRef(value);
  if (kept.current !== value && !same(kept.current, value)) kept.current = value;
  return kept.current;
}

/** Dos objetos planos con los mismos campos y valores (comparados por identidad). */
export function shallowEqual(a: object, b: object): boolean {
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>, keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.is(left[key], right[key]));
}

/** Dos listas con los mismos elementos según `same`, en el mismo orden. */
export const sameList = <T>(same: (a: T, b: T) => boolean) => (a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((item, index) => item === b[index] || same(item, b[index]!));

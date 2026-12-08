// Interfaces de función pura que J4 sabe ejecutar. Solo las tareas cuya interfaz es una función pura (o una máquina de estados con
// reloj/temporizadores inyectados) tienen arnés: ka (readableTitle, noticeGate) y kb (membersOf, createClock, ownerChipOf).
// t1 (`route`: tareas, store y motor) y t2 (`createWorktree`: repos Git reales) no son puras y quedan fuera de J4.
// `doc` se inserta en el prompt de J4: describe SOLO el formato de los casos, nunca el comportamiento esperado.

export const TARGETS = Object.freeze({
  readableTitle: {
    tasks: ['ka'], module: 'apps/desktop/src/shared/readable-title.ts', exportName: 'readableTitle',
    doc: `target "readableTitle": llama a readableTitle(title, f).
  input:  {"title": string | null, "f": {"id"?: string, "kind": "chat"|"terminal"|"task", "goal"?: string}}   (title null = undefined)
  expect: string (el valor devuelto exacto) | {"length"?: number, "maxLength"?: number, "startsWith"?: string}
          (úsalo cuando el objetivo fija solo una propiedad del resultado y deja libre el resto: p. ej. cómo se acorta un texto)`,
  },
  noticeGate: {
    tasks: ['ka'], module: 'apps/desktop/src/main/shell/notice.ts', exportName: 'createNoticeGate',
    doc: `target "noticeGate": crea createNoticeGate(options) y ejecuta los pasos en orden sobre la MISMA compuerta.
  input:  {"options"?: {"settleMs"?: number, "cooldownMs"?: number},
           "steps": [ {"op":"observe","now":number,"connected"?:boolean(true por defecto),"items":[{"id":string,"nodeId"?:string,"notice":"interrupt"|"waits","kind"?:"permission"|"question"|"review"|"blocked","ask"?:string}]},
                      {"op":"tick","now":number}, {"op":"nextAt"} ]}
    (el arnés rellena los demás campos de cada AttentionItem)
  expect: lista de la MISMA longitud que steps; por paso, null (no comprobar) o:
           para observe/tick: [{"id":string,"replaces"?:boolean}] (las entregas de ese paso; el orden no importa; sin "replaces" solo se compara el id)
           para nextAt: number | null`,
  },
  membersOf: {
    tasks: ['kb'], module: 'apps/desktop/src/renderer/mesa/objects/model.ts', exportName: 'membersOf',
    doc: `target "membersOf": llama a membersOf(group, docs, sessions, boxes) y compara los ids devueltos (ordenados).
  input:  {"group": string (id de uno de los docs de tipo group),
           "docs": [{"id":string,"kind":"group"|"note","x":number,"y":number,"width":number,"height":number,"hidden"?:boolean,"spaceId"?:string}],
           "sessions": [{"id":string}],
           "boxes": {"<sessionId>": {"x":number,"y":number,"width":number,"height":number}}}
  expect: [string] (ids de los miembros del grupo, sin importar el orden)`,
  },
  createClock: {
    tasks: ['kb'], module: 'apps/desktop/src/renderer/mesa/clock.ts', exportName: 'createClock',
    doc: `target "createClock": crea createClock(periodMs, timers) con temporizadores falsos (setInterval/clearInterval/now) y ejecuta los pasos.
  input:  {"periodMs": number, "startAt"?: number (instante inicial del reloj falso, 1000 por defecto),
           "steps": [ {"op":"subscribe","name":string}, {"op":"unsubscribe","name":string},
                      {"op":"fire","at":number} (fija el instante falso en "at" y dispara TODOS los intervalos vivos),
                      {"op":"setTime","at":number} (cambia el instante falso sin disparar), {"op":"observe"} ]}
  expect: lista de la MISMA longitud que steps; por paso, null o un objeto parcial del estado tras el paso:
           {"started":number (setInterval llamados hasta ahora), "cleared":number (clearInterval llamados), "live":number (intervalos vivos),
            "periods":[number] (periodos de los setInterval llamados), "active":boolean, "now":number, "calls":{"<name>":number (veces que se llamó a ese suscriptor)}}`,
  },
  ownerChipOf: {
    tasks: ['kb'], module: 'packages/ui/src/patterns/canvas/objects.ts', exportName: 'ownerChipOf',
    doc: `target "ownerChipOf": llama a ownerChipOf(owner).
  input:  {"owner": {"id":string,"title":string,"tone":string,"word":string,"closed"?:boolean}}
  expect: {"live":boolean,"navigable":boolean}`,
  },
});

export const targetsFor = task => Object.entries(TARGETS).filter(([, target]) => target.tasks.includes(task)).map(([name, target]) => ({ name, ...target }));
export const j4Applicable = task => targetsFor(task).length > 0;

# Ya_Cayo: scopes exactos con padres ausentes

## Estado y evidencia

Reparación preparada en los archivos del mandato. Los checks, el judge GPT, la aceptación y la integración corresponden al controlador; este ejecutor no ejecutó shell, instalaciones, benchmarks ni otro run. No hay resultados de tests posteriores al cambio observados en este turno.

El handoff declara una base de 40/40 en los cuatro archivos focalizados; es un antecedente recibido, no una ejecución reproducida aquí. Las lecturas de `src/contract.mjs` y `test/routing.test.mjs` confirmaron respectivamente el `stat(parent)` obligatorio y el uso de un padre ausente como rechazo de admisión.

## Antes y después

| Frontera | Antes observado en código | Cambio preparado |
| --- | --- | --- |
| Archivo exacto nuevo anidado | El lint exigía que el padre existiera, aunque `boundedPath` toleraba componentes ausentes. | Se elimina únicamente esa exigencia. El lint no crea nada y sigue recorriendo los componentes existentes mediante `boundedPath`. |
| Routing | La prueba de admisión rechazaba `falta/sum.mjs`. | La prueba conserva `--execute`, `admission_rejected`, el diagnóstico y la ausencia de tarea de cambio, usando un directorio existente. Se añade propuesta positiva anidada sin crear padres. |
| Escritura runtime | El gate comprobaba scope, enlaces y uso de `write` solo para archivos nuevos. | Se comprueba además que un destino existente sea archivo regular, también para `edit`/`apply_patch`; las rutas de escritura con componentes `..` se rechazan antes de normalizarlas. |
| Dependencias | Existía autorización Bash literal mediante `shell.commands`. | Se documenta un contrato direct con `npm ci --ignore-scripts --no-audit --no-fund` y se añade prueba de autorización literal frente a variantes, sin ejecutar npm. |

## Decisiones y cobertura añadida

Se reutilizan `boundedPath`, `lstat`, el gate y la creación recursiva de directorios de la biblioteca estándar en la fixture. El código de admisión y el gate no crean padres ni incorporan una herramienta mkdir. El efecto de creación corresponde a la herramienta de archivos tras recibir autorización; el scope continúa siendo una lista de archivos exactos.

Se añaden 11 casos de test en los cuatro archivos focalizados:

- `test/contract-lint.test.mjs`: uno o varios padres ausentes sin efectos; padre archivo con distintos niveles de profundidad; hardlinks y symlinks colgantes; traversal y rutas no exactas.
- `test/routing.test.mjs`: propuesta positiva de archivo anidado sin padres. Los rechazos de CLI/lint dependientes de la semántica anterior usan ahora directorios existentes, conservando las aserciones de admisión y ausencia de tareas.
- `test/symlinks.test.mjs`: creación anidada tras `/before` real, con registro `/after` y snapshot; archivos hermanos, otra rama, escape y traversal rechazados; parche mixto rechazado sin efecto; ausencia de Bash/mkdir; symlinks de padre y destino, hardlinks, padre archivo y destino directorio introducidos después de admitir; autoridad, skills y política revocados antes del efecto y del consumo de herramientas.
- `test/shell.test.mjs`: cadena npm exacta autorizada, variantes y contrato sin shell rechazados.

La fixture usa el gate HTTP, el Store, el dialecto OpenCode y snapshots de producción. Sustituye el efecto de la herramienta nativa por `mkdir({ recursive: true })` + `writeFile` únicamente después de una respuesta 200; no invoca un motor ni un modelo. Está diseñada para demostrar que los rechazos no crean padres y que crear el archivo admitido no permite escribir otros archivos en los directorios recién creados. Su resultado está pendiente de los checks del controlador; no acredita por sí misma disponibilidad de una versión instalada de OpenCode ni una ejecución real en Ya_Cayo.

## Dependencias y límites

El ejemplo de `README.md` requiere `package-lock.json` existente y consistente, y protege ambos manifiestos. Los prerrequisitos de los checks deben estar preparados antes del preflight, que ocurre antes de las herramientas del ejecutor; la autorización npm no es un bootstrap para un check no ejecutable.

`shell.commands` comprueba coincidencia exacta y raíz real, sin sandbox de procesos ni inspección de efectos internos del comando. Un `node_modules` compartido/enlazado no queda aislado por esta autorización y las dependencias ignoradas por Git no quedan verificadas por el snapshot. El ejemplo presupone dependencias locales no compartidas. Omitir scripts de instalación puede impedir preparar paquetes que los necesiten. No se ejecutó instalación ni se otorgó shell a este encargo.

Las comprobaciones de rutas son las existentes del harness, revalidadas antes de la herramienta; no constituyen una operación de filesystem atómica frente a mutaciones concurrentes entre autorización y efecto. Este cambio no acredita protección nueva contra esas carreras ni aislamiento de procesos.

## Checks y pendientes de cierre

Checks declarados, sin resultados observados todavía por este ejecutor:

```sh
node --test test/routing.test.mjs test/contract-lint.test.mjs test/symlinks.test.mjs test/shell.test.mjs
npm test
```

Pendientes del controlador/orquestador:

1. Ejecutar ambos checks y comprobar el crecimiento mínimo declarado de cinco pruebas aprobadas; someter el cambio al judge GPT requerido por el alcance.
2. Medir la misma tarea con OpenCode virgen y con el harness, conservando condiciones, resultados y límites. La regla declarada exige esa comparación antes de declarar cierre integral. No puede medirse con las herramientas/permisos de este run; las pruebas funcionales no la sustituyen y no se afirma mejora comparativa.
3. Confirmar disponibilidad del código reparado en el harness que atenderá Ya_Cayo, soporte de creación de padres en sus herramientas nativas y prerrequisitos locales de checks/dependencias. Este worktree no acredita instalación ni desbloqueo operativo de otra terminal.
4. Aceptar e integrar por el mecanismo reservado al controlador. No se declara integración, publicación ni cierre integral desde este reporte.

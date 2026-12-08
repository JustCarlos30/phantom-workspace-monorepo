# Skills bajo demanda en Phantom

Para mantener una base madre reutilizable y decisiones de adopción/adaptación
por repositorio, véase [convencions](CONVENTIONS.md). Su MCP portable permite
registro e integración explícitos con historial; las skills conservan su
contrato de paquetes e instrucciones bajo demanda. convencions v1 no incorpora
reglas automáticamente a tareas ni ejecuta las comprobaciones declaradas.

Phantom tiene un catálogo central local en `skills.sqlite`, junto a su almacén
de tareas. El contenido se publica como paquetes versionados; el ejecutor lo
recibe por MCP o como contexto requerido del contrato. La biblioteca completa
no se anuncia ni se incorpora al prompt.

El mismo catálogo se puede consultar desde Claude Code, Codex y OpenCode con
el [toolkit portable](INSTALL.md). El modo gestionado descrito aquí conserva
sus contratos, presupuestos y recibos por intento; el MCP portable ofrece
consultas dentro del cliente elegido.

## Probar el flujo completo

```sh
npm run demo:skills
npm run demo:skills -- --on-demand
```

Ambas demos crean un repositorio y estado aislados en `.phantom/skills-demo-*`.
Usan OpenCode real con un proveedor determinista de pruebas, preparan una
propuesta de mensaje conforme a una convención de ejemplo y la verifican.
La primera carga las skills requeridas desde el controlador; la segunda usa
las llamadas MCP del ejecutor. `summary.json` conserva las referencias y el
resultado. Para usar un modelo configurado explícitamente:

```sh
npm run demo:skills -- --on-demand --model openai/gpt-6-astra --variant medium
```

## 1. Publicar procedimientos y convenciones

### Preparación y consolidación del toolkit

Los paquetes incluidos `toolkit/phantom-card.json` y
`toolkit/phantom-memory.json` son manifiestos planos del catálogo MCP, con sus
cuerpos hermanos `.md`; no son carpetas de skills de Codex. Publicarlos requiere
una acción explícita del operador, en el mismo almacén que consulta el MCP:

```sh
node bin/phantom.mjs skill-publish toolkit/phantom-card.json --global
node bin/phantom.mjs skill-publish toolkit/phantom-memory.json --global
node bin/phantom.mjs skill-resolve card.prepare --workspace /ruta/repo
node bin/phantom.mjs skill-resolve memory.consolidate --workspace /ruta/repo
```

Instalar la entrada `toolkit/phantom/SKILL.md` no publica estos paquetes. La
entrada instruye al agente para resolver `card.prepare` al preparar y
`memory.consolidate` al consolidar, y cargar con `skills_load` las referencias
exactas devueltas por `skills_resolve`. En ejecución controlada los nombres son
`phantom_skills_resolve` / `phantom_skills_load`; los prefijos portables dependen
del cliente. Conserva ámbito, versión y hash; reutiliza el cuerpo si sigue en
contexto. No se incorpora un cargador automático ni un scheduler nuevo.

Si el catálogo está vacío o falta la acción, la entrada exige declarar la ausencia
y continuar solo dentro del mandato: antes/después esperado, alcance, checks y
aprobación explícita cuando proceda, más propuestas de memoria con fuentes.
No se finge carga ni persistencia. Una acción requerida en el contrato sin
resultados bloquea la admisión y no admite ese fallback.

`phantom-card` fija la plantilla del cambio, propuesta/aprobación para cambios
fuertes y revisión del resultado antes de integrar. `phantom-memory` consulta
antes de investigar y consolida notas con procedencia. Los manifiestos requieren
solo lectura de archivos y contexto/fuentes; las escrituras de notas y memoria
dependen del permiso y herramientas reales del cliente, no de cargar una skill.
En MCP portable, cuando estén disponibles, `memory_query`, `memory_add`,
`memory_edit` y `memory_retire` permiten consulta/escritura explícita con revisión
esperada al corregir/retirar y razones. Un conflicto exige releer y reconciliar.
Los ejecutores controlados mantienen memoria de solo lectura y devuelven
propuestas al padre. Si falta una herramienta, queda un pendiente explícito.

El ciclo es consultar → preparar/aprobar → implementar → revisar evidencia →
integrar → revalidar en destino → consolidar. El padre revisa hijos y es el
escritor de notas compartidas. Los hechos locales no se trasladan entre worktrees;
las notas Git son el puente durable, con revalidación en destino. Las skills son
instrucciones: no añaden enforcement de aprobación o revisión semántica. El
controlador aplica alcance, presupuestos, checks y estado; la carga no acredita
el comportamiento del agente ni el cierre del encargo.

Registrar el procedimiento general incluido:

```sh
node bin/phantom.mjs skill-publish examples/skills/commit-procedure.json --global
node bin/phantom.mjs skill-publish examples/skills/change-validation.json --global
```

Para un proyecto, prepara su propio paquete. Hay una plantilla en
`examples/skills/project-commit.example.json`; adapta sus reglas al repositorio
antes de publicarla:

```sh
node bin/phantom.mjs skill-publish /ruta/commit-convention.json --workspace /ruta/repo
node bin/phantom.mjs skill-resolve commit.prepare --workspace /ruta/repo
node bin/phantom.mjs skill-resolve --query "validación" --workspace /ruta/repo
```

`--data` o `PHANTOM_HOME` seleccionan el almacén, igual que para las tareas. Usa
el mismo almacén al publicar y al ejecutar. Los ejemplos se registran mediante
estos comandos; abrir Phantom no instala procedimientos ni convenciones.

### Formato del paquete

```json
{
  "id": "commit-convention",
  "version": "1.0.0",
  "description": "Convenciones de commits del proyecto",
  "actions": ["commit.prepare"],
  "requiresTools": ["read"],
  "bodyFile": "SKILL.md",
  "resources": [
    {
      "name": "references/examples.md",
      "mediaType": "text/markdown",
      "file": "references/examples.md"
    }
  ]
}
```

- `body` permite texto inline; `bodyFile` importa un archivo del paquete. Así se
  puede publicar un `SKILL.md` existente, incluido uno creado con AIDX, mediante
  un manifiesto explícito. Las instrucciones deben corresponder a las
  herramientas y al mandato del ejecutor; no hay traducción automática de CLIs,
  hooks o comandos propios de otros runtimes.
- Los recursos aceptan `content` o `file`, son de texto y se recuperan aparte.
  Las rutas importadas permanecen dentro del paquete; se guardan los bytes, no
  enlaces a archivos que puedan cambiar después.
- `requiresTools` declara dependencias reales. Una skill incompatible bloquea
  su carga; no habilita herramientas por sí misma. `examples/skills/index-guide.json`
  declara las herramientas de contexto/índice de Phantom.
- Una versión tiene un hash del paquete completo: metadatos, cuerpo y recursos.
  El cuerpo admite hasta 16 KiB, cada recurso 16 KiB, ocho recursos y un paquete
  de hasta 128 000 bytes. La descripción es breve (máximo 512 bytes).

## 2. Usar una acción requerida en la Card o tarea

### Referencias de archivo para evitar relecturas

Desde 0.5, `bodySource` declara una ruta **relativa al repo consumidor** que
contiene exactamente el cuerpo del paquete. Es independiente de `bodyFile`,
que identifica el archivo dentro del paquete importado:

```json
{
  "id": "repo-procedure",
  "version": "1.1.0",
  "description": "Procedimiento vigente del proyecto",
  "actions": ["change.validate"],
  "bodyFile": "SKILL.md",
  "bodySource": ".repo/procedures/change.md",
  "requiresTools": ["read"]
}
```

Para recursos, `source` declara un espejo del mismo modo. Añadir o corregir estas
referencias cambia el paquete y requiere una versión nueva; los paquetes antiguos
sin estos campos conservan su hash. No se adivinan orígenes a partir del nombre.

Al preparar un intento, Phantom comprueba ruta y SHA-256. Una coincidencia de
un cuerpo precargado produce una entrada `contextFiles` con `contentRef`; un
archivo ausente, diferente o inseguro no recibe esa equivalencia. Los recursos
lazy no están entregados por aparecer en un listado. La declaración `source`
de un recurso tampoco acredita por sí sola la vigencia del archivo del repo.

En el paquete inicial, cuerpos textuales idénticos se representan una vez con
referencias JSON Pointer (`bodyRef` / `textRef`). Se conservan ref, ámbito,
capacidades y metadatos de cada entrada; compartir bytes no comparte autoridad.
`context.json` mantiene la selección íntegra y `prompt-context.json` la entrega
real. `context-delivery.json` registra bytes y equivalencias. El presupuesto de
skills sigue siendo conservador respecto a los cuerpos cargados, aunque la
representación inicial pueda compartir contenido.

Read sigue devolviendo el archivo completo. Tras perder texto o compactar,
puede releerse el archivo o usar `reload:true` en MCP. El manifiesto acredita la
entrega inicial, no la retención futura del modelo. No hay interceptación de Read
ni deduplicación universal de todo el historial de OpenCode.

La pareja diagnóstica de `.phantom/context-delivery-sMGCAy/` eliminó cuatro
relecturas de procedimientos manteniendo 22/22 checks externos. El coste total
reportado quedó próximo y la caché cambió; no acredita ahorro monetario general.
Ese recibo, como los de demos citados más abajo, se generó en el checkout
independiente previo al monorepo y no está en este `.phantom/`.

### Declarar una acción

Con un workspace que tenga `change.json` y un verificador `check-commit.mjs`:

```sh
node bin/phantom.mjs do "Prepara commit-message.txt para el cambio descrito en change.json" \
  --workspace /ruta/repo --scope commit-message.txt \
  --check '["node","check-commit.mjs"]' --protect check-commit.mjs \
  --action commit.prepare --model proveedor/modelo
```

`--action` es repetible y también está disponible en `inspect` y `card`. Phantom
resuelve las skills generales y del proyecto que declaran esas acciones,
fija sus versiones y carga sus instrucciones antes de llamar al modelo. Una
acción requerida sin resultados, una referencia ausente/retirada, un conflicto
o una dependencia de herramientas incumplida bloquean antes de ejecutar.

En JSON, como en `examples/skill-task.json`:

```json
"skills": {
  "actions": ["commit.prepare"],
  "maxBytes": 16000
}
```

Para fijar una versión desde la creación del contrato, `skills.required` admite
los objetos `ref` devueltos por `skill-resolve`: `{scope,id,version,sha256}`.
La CLI acepta esos mismos objetos con `--require-skill JSON`. Una referencia
explícita prevalece sobre la versión activa de ese mismo ID al resolver las
acciones del intento.

La Card mantiene el encargo, los checks y las referencias, no una copia del
catálogo. Su ejecución coordinada sigue el carril de coordinación de Phantom.

## 3. Consultar cuando la necesidad aparece durante el trabajo

Si el catálogo tiene entradas visibles, el motor gestionado (OpenCode o Claude
Code) recibe tres herramientas; Claude Code las ve como `mcp__phantom__skills_*`:

| Herramienta | Resultado |
|---|---|
| `phantom_skills_resolve` | Metadatos por acción o consulta textual; hasta 20 resultados, con indicador de truncamiento. |
| `phantom_skills_load` | Instrucciones y lista de recursos de una referencia exacta. |
| `phantom_skills_resource` | Contenido de un recurso de esa misma versión. |

Fuera de una ejecución controlada, `skills_resolve` del MCP `phantom` admite además
`list: true` para enumerar las skills vigentes (generales y del proyecto) sin acción
ni consulta: pagina con `limit` (1–100, 20 por defecto) y `offset`, en orden estable
(ámbito, id), y devuelve `total`, `offset` y `truncated`. `action` y `query` siguen
valiendo como filtros. Sin `list` nada cambia: exige acción o consulta y devuelve
20 como mucho. `phantom_skills_resolve` no enumera: fija al intento lo que resuelve.

Estas consultas también funcionan cuando la Card no declara `skills.actions`.
El modelo decide si necesita conocimiento adicional. Las acciones obligatorias
se expresan en el contrato: todavía no hay un clasificador automático de toda
la intención de la conversación ni un scheduler de pasos.

El MCP es un endpoint local autenticado y efímero del controlador, configurado
por Phantom en el motor que gestiona. Las llamadas se correlacionan con la
autorización del guard y consumen el presupuesto de herramientas. Los comandos
de publicación y retirada pertenecen a la CLI del operador.

### Carga y deduplicación

- La resolución devuelve metadatos, no cuerpos. Las precargas obligatorias usan
  el mismo catálogo desde el controlador; las consultas del modelo usan MCP.
- Una carga confirmada se reutiliza con `already_loaded`. La confirmación MCP
  se contrasta con el resultado observado por el plugin; una respuesta perdida
  se puede reenviar sin fingir que ya estaba en contexto.
- `reload:true` permite recuperar instrucciones o recursos después de una
  pérdida de contexto. El MVP deduplica por intento; no administra de forma
  automática la retención de cuerpos durante la compactación del motor.
- `skills.maxBytes` / `--skill-bytes` acota los bytes de cuerpos y recursos
  enviados, incluidas recargas/reintentos (16 000 por defecto, hasta 48 000).
  Los metadatos están acotados aparte y los turnos/tools tienen su presupuesto.
  El contenido obligatorio no se trunca silenciosamente.

## Ámbitos y versiones

- **General:** visible desde todos los proyectos del mismo almacén.
- **Proyecto:** identidad basada en el directorio común de Git. Sus worktrees
  comparten skills; repositorios distintos llamados igual quedan separados.
- Usa IDs distintos para componer procedimiento general y convención de
  proyecto. Dos definiciones diferentes del mismo ID producen un conflicto,
  no una sobrescritura implícita. Paquetes idénticos se deduplican.
- Publicar una versión nueva la activa para siguientes intentos. El intento
  actual conserva su versión exacta. Republicar idéntico es idempotente y no
  reactiva una versión antigua.
- Retirar una versión impide seguir utilizándola: se comprueba antes de turnos,
  escrituras y cierre. Los efectos ya ocurridos siguen en la evidencia.

```sh
node bin/phantom.mjs skill-list --workspace /ruta/repo
node bin/phantom.mjs skill-show commit-procedure --global --version 1.0.0
node bin/phantom.mjs skill-list --global --all-versions
node bin/phantom.mjs skill-activate commit-procedure --global --version 1.0.0
node bin/phantom.mjs skill-retire commit-convention --workspace /ruta/repo --version 1.0.0
```

## Evidencia y aceptación

- `skills.sqlite`: paquetes inmutables, versión activa, retiradas y auditoría de
  publicación. Se mantiene fuera del workspace, junto a `phantom.sqlite`.
- `context.json`: instrucciones iniciales realmente seleccionadas.
- `skills.json`: paquetes y recursos recuperados, referencias, confirmación de
  entrega y presupuesto. Se actualiza en el directorio de evidencia del intento.
- `run.skills`, `task.skillContext` y eventos: referencias sin cuerpos, versión,
  hash, acción y procedencia de la recuperación.

Cargar instrucciones no acredita cumplirlas. El cierre sigue requiriendo los
checks declarados y evidencia vigente del artefacto. Las skills no conceden
shell, delegación ni escrituras fuera del alcance.

## Verificación

```sh
npm test
npm run test:skills
```

Las pruebas cubren ámbito general/proyecto/worktree, inmutabilidad, versiones
fijadas, retirada durante ejecución, recursos lazy, cargas duplicadas, respuesta
MCP perdida, incompatibilidad de herramientas, presupuesto y fallos de evidencia.
La integración usa OpenCode real con proveedor determinista y comprueba tanto
`do --action` como consultas MCP y convivencia con memoria/indexación.
`test/workflow-skills.test.mjs` importa los dos manifiestos reales en un catálogo
temporal y prueba resolución/carga MCP, compatibilidad y retirada; no verifica
que un modelo siga las instrucciones ni publica en el almacén del operador.

### Recorrido integrado comprobado

El 2026-11-09 se ejecutó además la demo bajo demanda con `openai/gpt-6-astra`:
terminó `completed`, en cuatro turnos y siete herramientas. La tarea no llevaba
las convenciones en `skills.actions`; el modelo resolvió y cargó el procedimiento
general y la convención del proyecto mediante MCP. Phantom validó el mensaje,
conservó los archivos protegidos y registró ambas referencias y sus hashes.

Evidencia: `.phantom/skills-demo-I9JGto/summary.json` y su directorio de artefactos.
La demo de precarga determinista también completó el recorrido:
`.phantom/skills-demo-UHBIK5/summary.json`. Son comprobaciones funcionales del
runtime integrado, no una nueva comparación de rendimiento. Ambos recibos
quedaron en el checkout independiente previo al monorepo.

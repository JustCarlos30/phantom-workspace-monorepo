---
name: phantom-memory
description: Consultar y consolidar memoria con fuentes, revisiones y notas durables sin convertir hipótesis en normas.
---

# Consultar antes de investigar

Al explorar un área nueva, o ante incertidumbre o contradicción relevante, recupera
selectivamente con `phantom_context` usando `query` y `path` concretos;
no consultes de nuevo lo que sigue vigente en contexto. Usa `phantom_source` para comprobar citas
y `memory_query` para recuerdos existentes si está disponible. En MCP portable
los dos primeros se llaman `context` y `source`; respeta los nombres reales del
cliente. Reutiliza el contexto vigente. Lee las notas relevantes existentes
antes de investigar o proponer una escritura. Si falta una herramienta, declara
qué consulta o persistencia queda pendiente; no simules su resultado.

Entrega hallazgos con fuentes y separa:
- `fact`: observación sustentada por fuentes reales del repo. Por defecto es local al worktree; con `space: project`
  (bugs, trampas, mediciones) la ve todo el repo y vale en cada worktree donde su evidencia coincide.
- `hypothesis`: inferencia con incertidumbre y modo de contrastarla; con evidencia también admite `space: project`.
- `rule` / `decision`: declaración explícita del operador, con motivo y alcance;
  una inferencia o implementación no la crea ni revoca.

Un hash vigente comprueba bytes, no la verdad semántica. Documenta fuentes
externas en la nota con URL y fecha de consulta; no las hagas pasar por evidencia
del repo. Si hace falta un `fact` persistente, su evidencia debe apuntar a fuentes
reales del repositorio (por ejemplo esa nota), con la procedencia externa visible.

# Cierre: consolidar lo útil

Al cerrar una investigación o cambio, pregunta: **¿qué descubrimiento sustentado
cambiaría una decisión o evitaría investigar de nuevo en una tarea futura concreta?**
Es un criterio de selección, no una pregunta ritual al usuario ni una escritura
automática. Una conversación trivial no dispara consolidación. Sin hallazgo nuevo
y durable, basta registrar brevemente `noop` y el motivo. Falta de permiso o tools
significa `pendiente`, nunca ausencia de novedad.

Consulta lo existente, incluso si figura `stale`: comprueba contenido, id/key,
revisión y fuentes actuales antes de elegir `noop/add/edit/retire`.
- `add`: solo conocimiento novedoso, durable y no duplicado.
- `edit`: corrección del mismo tema/key o renovación de evidencia stale tras releer
  la fuente vigente, conservando continuidad y usando CAS. Si solo cambió el
  formato y el valor sigue correcto, conserva cuerpo/valor y refresca la evidencia
  con la revisión esperada: no afirmes un cambio semántico.
- `retire`: evidencia actual de obsolescencia real; un hash cambiado o estado
  `stale` por sí solos no prueban que el contenido sea falso ni obsoleto.
- `noop`: contenido ya correcto con evidencia vigente o sin novedad durable, incluidos logs efímeros
  y resultados triviales de checks; no guardes transcripciones.
  Un noop sobre evidencia stale la dejaría stale: relee y propone edit para renovarla.

Para proponer `add/edit`, incluye tipo, ámbito estrecho, clave, cuerpo, motivo,
fecha, evidencia primaria mínima válida y un ejemplo de recuperación futura
(tarea concreta y consulta que recuperaría el hallazgo). Las fuentes históricas
pueden acompañar, pero no sustituir la fuente actual que sustenta la afirmación.
Prepara la propuesta aunque la persistencia quede pendiente. Distingue la nota versionada en Git de
Knowledge: actualiza primero la nota funcional autorizada antes de referenciarla
como evidencia del nuevo hecho. Conserva motivo, fecha y evidencia de la corrección;
crea otra solo cuando aporte continuidad útil. Los hechos nuevos no son reglas;
las convenciones ya declaradas no necesitan duplicarse en Knowledge.
No captures todo automáticamente. El padre autorizado revisa
los resultados de hijos y escribe mediante MCP después; usa un escritor por nota. Los hijos
devuelven hallazgos/propuestas, no promociones normativas autónomas.

En el MCP portable, si están expuestas y autorizadas, `memory_add`, `memory_edit`,
`memory_retire` y `memory_query` permiten persistir y recuperar. Consulta el
schema real; usa razones explícitas y CAS (comparación de revisión esperada)
al editar o retirar. La evidencia portable es un array de rutas string: el
controlador lee sus bytes y guarda/comprueba los hashes; no calcules ni inventes
hashes. Para retirar bastan id, revisión esperada y razón sustentada por la fuente
actual; no se exige cuerpo ni facts enabled:false. Ante rechazo por conflicto, relee el registro y su revisión,
reconcilia y decide de nuevo: no repitas ciegamente la escritura. No declares
persistencia hasta observar confirmación de la herramienta.

Nota y memoria no son una transacción atómica: registra por separado qué edición
de nota y qué operación de Knowledge quedaron aplicadas, propuestas o pendientes.
Un fallo de memoria no deshace ni acredita la nota, ni permite reintentar a ciegas.

Los ejecutores controlados de Phantom siguen con memoria de solo lectura:
devuelve al padre una propuesta con tipo, ámbito, clave, texto, motivo, fecha,
evidencia y revisión esperada cuando corresponda. La escritura portable no les
concede ese permiso. Si faltan tools o autorización, entrega la misma propuesta
con el pendiente explícito.

Cierra con el mínimo concreto por destino: operación, nota/ruta o Knowledge
(key/id), antes → después, motivo/evidencia, revisión esperada y observada si
corresponde, y estado propuesto/aplicado/pendiente realmente observado. Para `noop`,
indica qué ya era correcto y por qué no hay novedad durable; no fuerces escritura.

# Integración y vigencia

Revalida las fuentes y los hechos tras integrar en el workspace destino. Hechos
e hipótesis locales no pasan entre worktrees; no los conviertas en `rule` para
compartirlos. Las notas versionadas en Git son el puente durable: integra la nota
autorizada y vuelve a comprobar su contenido en destino antes de registrar allí
un hecho local. Solo reglas/decisiones explícitas pueden compartirse en espacio
de proyecto. Conserva correcciones e historial y retira recuerdos superados con
razón; no borres evidencia para aparentar vigencia.

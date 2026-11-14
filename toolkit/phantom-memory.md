---
name: phantom-memory
description: Consultar y consolidar memoria con fuentes, revisiones y notas durables sin convertir hipótesis en normas.
---

# Consultar antes de investigar

Usa `phantom_context` para el área concreta, `phantom_source` para comprobar citas
y `memory_query` para recuerdos existentes si está disponible. En MCP portable
los dos primeros se llaman `context` y `source`; respeta los nombres reales del
cliente. Reutiliza el contexto vigente. Lee las notas relevantes existentes
antes de investigar o proponer una escritura. Si falta una herramienta, declara
qué consulta o persistencia queda pendiente; no simules su resultado.

Entrega hallazgos con fuentes y separa:
- `fact`: observación sustentada por fuentes reales del repo, local al workspace.
- `hypothesis`: inferencia con incertidumbre y modo de contrastarla, también local.
- `rule` / `decision`: declaración explícita del operador, con motivo y alcance;
  una inferencia o implementación no la crea ni revoca.

Un hash vigente comprueba bytes, no la verdad semántica. Documenta fuentes
externas en la nota con URL y fecha de consulta; no las hagas pasar por evidencia
del repo. Si hace falta un `fact` persistente, su evidencia debe apuntar a fuentes
reales del repositorio (por ejemplo esa nota), con la procedencia externa visible.

# Consolidar lo útil

Edita la nota relevante solo si está autorizada, conservando motivo, fecha y
evidencia de la corrección; crea otra solo cuando aporte continuidad útil.
No dupliques transcripciones ni captures todo automáticamente. El padre revisa
los resultados de hijos y consolida después; usa un escritor por nota. Los hijos
devuelven hallazgos/propuestas, no promociones normativas autónomas.

En el MCP portable, si están expuestas y autorizadas, `memory_add`, `memory_edit`,
`memory_retire` y `memory_query` permiten persistir y recuperar. Consulta el
schema real; usa razones explícitas y CAS (comparación de revisión esperada)
al editar o retirar. Ante rechazo por conflicto, relee el registro y su revisión,
reconcilia y decide de nuevo: no repitas ciegamente la escritura. No declares
persistencia hasta observar confirmación de la herramienta.

Los ejecutores controlados de Phantom siguen con memoria de solo lectura:
devuelve al padre una propuesta con tipo, ámbito, clave, texto, motivo, fecha,
evidencia y revisión esperada cuando corresponda. La escritura portable no les
concede ese permiso. Si faltan tools o autorización, entrega la misma propuesta
con el pendiente explícito.

# Integración y vigencia

Revalida las fuentes y los hechos tras integrar en el workspace destino. Hechos
e hipótesis locales no pasan entre worktrees; no los conviertas en `rule` para
compartirlos. Las notas versionadas en Git son el puente durable: integra la nota
autorizada y vuelve a comprobar su contenido en destino antes de registrar allí
un hecho local. Solo reglas/decisiones explícitas pueden compartirse en espacio
de proyecto. Conserva correcciones e historial y retira recuerdos superados con
razón; no borres evidencia para aparentar vigencia.

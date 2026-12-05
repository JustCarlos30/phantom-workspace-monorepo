---
name: phantom-card
description: Preparar y revisar un cambio Phantom con antes observado, alcance, aprobación y evidencia del resultado.
---

# Preparar el cambio

Consulta memoria relevante con `phantom_context` y comprueba las citas necesarias
con `phantom_source`; usa los nombres que exponga el cliente. Reutiliza la tarea
o card existente. Pregunta o cuestiona supuestos solo ante incertidumbres que
cambien el resultado o el alcance; no impongas un interrogatorio previo.

Completa esta plantilla fija con evidencia o pendientes explícitos:

```markdown
## Título
## Propósito / resultado observable
## Antes observado
## Después esperado
## Alcance
## Comprobaciones
## Aprobación
```

Captura el **antes antes de editar**: comportamiento, ejemplo, fuentes y estado
relevante. Delimita archivos, exclusiones, presupuesto y checks que comprueben
el resultado. Consulta las convenciones aplicables si están disponibles y conserva
su alcance: una excepción para cambios solo de texto no cubre lógica. No añadir
tests por una excepción explícita no significa omitir verificación; no dupliques
esas reglas en Knowledge. Usa `direct` para cambios pequeños; una tarea de Phantom
(`phantom create` + `run`) exige una razón (ver «Elige cómo delegar») y un plan
de hijos solo va como `coordinated` con plan explícito autorizado. Un hijo continúa su contrato: no
crea tareas/runs ni delega por cargar estas instrucciones.

Para cambios fuertes (features nuevas, rediseños, cambios de comportamiento,
arquitectura, migraciones o efectos difíciles de revertir), presenta una propuesta
concreta y obtén aprobación explícita del USUARIO antes de implementar. Antes de
integrar, presenta el resultado concreto y obtén también su aprobación explícita.
Respeta la aprobación previa si ya cubre ese mismo alcance y resultado; no pidas
reaprobarlo. El silencio nunca aprueba. Investigar o prototipar para fundamentar
la propuesta es válido dentro de la autorización existente. Registra en
Aprobación quién, cuándo y qué alcance y resultado aprobó, o el bloqueo pendiente.
La investigación de un hijo no acredita aprobación. Los pequeños cambios
reversibles siguen directos, sin añadir estas puertas de aprobación.

## Plan y ruteo

Antes de ejecutar, decide el plan y decláralo en el contrato; no lo dejes al
ejecutor.

- **Clasifica el pedido.** Consulta o conversación: responde sin crear tarea.
  Lectura o investigación del repositorio: `inspect`. Cambio pequeño, acotado y
  verificable por checks: `direct`. Trabajo que cruza varias áreas, admite
  partes independientes o no cabe en un contexto: `coordinated` con plan de
  hijos.
- **Clasifica modo y riesgo.** Declara `classification` con `mode`
  (research, exploration, defined), `risk` (low, medium, high), `reasons` y
  `docs` (la documentación consultada). Si el alcance toca `judgeRequired`, el
  piso es riesgo alto. El riesgo bajo puede ir por `phantom live --risk low
  --reason T` si la política lo admite; la exploración cierra con `phantom live
  --risk medium|high` y checks/judge.
- **Elige cómo delegar.** Inline por defecto; delegar requiere una razón.
  Subagente para investigación de solo lectura o volumen mecánico corto; tarea
  (`phantom create` + `run`) si hace falta verificación controlada, paralelismo
  real o sobrevivir a la sesión; encargo (handoff del cliente a otra sesión) para otra terminal,
  proyecto o rama. Detalle en la skill `phantom`.
- **Sigue lo que abres.** Sigue cada tarea hasta cerrarla (`phantom events ID
  --follow`) y verifica el resultado; si queda blocked, aplica `task.next`
  (amend, revise, recover/verify o cancel con razón). No dejes tareas ready sin
  correr: córrelas o cancélalas (`phantom expire --older-than Nd`). Apaga los
  procesos y servicios que lanzaste.
- **Descompón solo cuando lo justifique.** Compara el beneficio con el coste de
  coordinación: una cadena dependiente que cabe en un contexto va en una sola
  tarea. Cada hijo declara alcance, inputs, output, checks y budget propios, con
  un único propietario por archivo.
- **Declara modelo y esfuerzo** por tarea o por hijo con `model` y `variant`,
  proporcionales a la dificultad: lo rápido, mecánico o bien especificado va al
  modelo económico disponible con esfuerzo bajo; reserva el modelo más capaz y
  el esfuerzo alto para núcleo, diseño difícil o un reintento tras un fallo. Usa
  solo modelos comprobados en este entorno.
- **Declara el presupuesto.** `budget.maxTokens` por tarea o por hijo y, en una
  card, el tope agregado en el padre.
- **Declara el judge** cuando el alcance toque rutas de `phantom.policy.json`
  (es obligatorio y la admisión rechaza el contrato si falta) o cuando los
  checks no basten para acreditar el objetivo. Ponlo en un modelo distinto al
  del ejecutor y escribe requisitos comprobables.

Usa un único nivel nativo de hijos. Asigna un escritor por nota compartida; el
padre revisa, verifica y consolida las entregas antes de integrar. Decidir el
plan no sustituye la aprobación del usuario para cambios fuertes.

## Entrega y revisión

Conserva el después esperado y adjunta el **después real**, su comparación con el
antes y los límites conocidos. Si es visual, aporta capturas comparables; para
una feature, un ejemplo reproducible con pasos, entrada y salida observada.
Incluye evidencia de checks realmente observados y los pendientes: no presentes
una sesión terminada como aceptación. Phantom ejecuta los checks declarados y
controla el cierre de sus runs; las instrucciones no lo sustituyen.

Cierra brevemente con resultado antes → después **observado**, verificación real
o pendiente y estado del commit (hash observado o pendiente). No inventes checks
ni commits. Decide si añadir tests de forma proporcional al riesgo y al alcance
del cambio y explica la verificación usada. Si la decisión se basa en una convención
o excepción explícita, cítala y respeta su alcance.

Al cerrar investigación/cambio, identifica qué descubrimiento sustentado cambiaría
una decisión o evitaría investigación en una tarea futura concreta. Si hay hallazgo
o contradicción relevante, resuelve `memory.consolidate` con
`phantom_skills_resolve` y carga la referencia pertinente con `phantom_skills_load`
(o los nombres reales del cliente). Reutiliza la skill si ya está cargada y vigente.
Sigue ese procedimiento para proponer `noop/add/edit/retire`, con destino,
evidencia y estado observado; distingue nota Git de Knowledge. El ejecutor no
autopersiste: el padre autorizado revisa, escribe MCP y confirma el resultado.
Sin hallazgo durable basta un registro explícito y breve `noop`; una conversación
trivial no dispara la skill. Si faltan permiso/tools para un hallazgo, registra
el pendiente, no `noop`.

En un experimento declara hipótesis, límite de tiempo/alcance/recursos y criterio
para conservar o descartar el resultado; registra lo observado sin convertirlo
en regla general.

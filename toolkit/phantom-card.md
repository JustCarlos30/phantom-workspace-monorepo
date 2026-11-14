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
esas reglas en Knowledge. Usa `direct` para cambios pequeños; delegar en Phantom requiere
`coordinated` con plan explícito autorizado. Un hijo continúa su contrato: no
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

## Delegación selectiva

Como pauta configurable, considera delegar investigación que cruza varias áreas
o compara alternativas, o tras dos rondas focalizadas sin resolver una
incertidumbre relevante. También puede compensar trabajo mecánico repetitivo,
acotado y verificable. Compara el beneficio con el coste de coordinación; las
ediciones pequeñas siguen directas. No es un umbral automático ni un permiso.

Si está autorizado, usa un único nivel nativo de hijos: define alcance, inputs,
output, checks y budget de cada uno. Asigna un escritor por nota compartida;
el padre revisa, verifica y consolida las entregas antes de integrar.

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
o excepción explícita, cítala y respeta su alcance. Para conocimiento, concreta
operación (`noop/add/edit/retire`), destino, antes → después, evidencia y estado
propuesto/aplicado/pendiente observado; distingue nota Git de Knowledge y no
fuerces una escritura cuando no haya nada durable nuevo.

En un experimento declara hipótesis, límite de tiempo/alcance/recursos y criterio
para conservar o descartar el resultado; registra lo observado sin convertirlo
en regla general.

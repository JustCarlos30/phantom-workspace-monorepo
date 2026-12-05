# ADR 0014: Gobernanza y comunicación del agente

- **Fecha:** 2026-11-08 / 2026-11-10 (registrado como ADR el 2026-12-05, desde `PHANTOM_MEMORY.md`)
- **Estado:** Aceptada

## Contexto

Con harnesses anteriores, el usuario sufrió respuestas saturadas, decisiones tomadas sin consultarle e inferencias tratadas como normas. Estos acuerdos fijan cómo se comporta un agente que trabaja con Phantom. No confundir con ADR 0012, que trata de la gobernanza técnica (procesos y hooks).

## Decisión

**Autoridad**

- El usuario conserva la autoridad sobre normas y decisiones importantes; el agente actúa dentro del mandato confirmado.
- Separar normas explícitas, hechos observados, convenciones inferidas e incógnitas. La frecuencia en el código o la confianza del modelo no convierten una inferencia en obligación.
- El silencio, un timeout o el cierre de una ejecución no equivalen a aprobación. Una excepción local no cambia la norma general.
- Consultar solo cuando la respuesta cambie materialmente el resultado, lo autorizado o los límites. Cada pregunta explica qué decisión resuelve.

**Comunicación (política Caveman)**

- Responder primero a lo pedido, en 1–4 líneas por defecto, con detalle bajo demanda. Conservar íntegros el código, los comandos y la incertidumbre.
- Para decisiones: recomendación, motivo decisivo, impacto o incertidumbre material y la elección requerida.
- Mostrar la evidencia decisiva y no ocultar contraevidencia.
- Al cerrar: resultado comprobado, alcance de la verificación, pendientes y consumo atribuible, distinguiendo mediciones de estimaciones.

**«Sin fallbacks»**

- Es una norma recurrente del usuario, pero su alcance se define por proyecto. No prohíbe indiscriminadamente `catch`, valores por defecto ni toda recuperación.

## Consecuencias

- `src/communication.mjs` implementa la política de respuesta breve en `promptFor` y `converse`.
- Se evalúa por tiempo humano, calidad de decisiones y correcciones posteriores, no solo por brevedad o por número de preguntas.

# ADR 0013: Base de implementación de Phantom

- **Fecha:** 2026-11-08 (registrado como ADR el 2026-12-05, desde `PHANTOM_MEMORY.md`)
- **Estado:** Aceptada

## Contexto

Phantom es el harness que transforma una intención en trabajo alineado con el proyecto: contexto selectivo, esfuerzo proporcional, consumo atribuible y resultados verificables. Nace de problemas observados con harnesses anteriores (Nahual, Cucuy): demasiada planificación, debate confundido con ejecución, cards abiertas, convenciones ignoradas, contexto excesivo y MCPs frágiles.

## Decisión

Decisiones del usuario:

- **Motor:** OpenCode ejecuta las sesiones del agente y sus herramientas. Superficie de trabajo: Paradev en su origen; hoy también la app de escritorio de `apps/desktop` (ADR 0009). Más tarde se añadió Claude Code como motor (`claude-code/<modelo>`).
- **Autoridad:** Phantom controla mandato, contexto, presupuesto, estado de tarea, creación de cards, verificación y aceptación. La autoridad sobre las cards es de Phantom.
- **Contrato portable** entre motores y clientes (Claude Code, Codex, OpenCode).
- **Cuatro etapas:** (1) cambio directo verificable; (2) recuperación y memoria vigente; (3) trabajo coordinado; (4) operación continua y mejoras medidas.
- **Memoria expuesta como MCP**, con una sola implementación de persistencia y recuperación (motor de Knowledge más adaptador MCP).

Elecciones de ingeniería al ejecutar el mandato (no son preferencias del usuario): JavaScript ESM, SQLite nativo de Node, archivos de evidencia, adaptador HTTP de OpenCode con plugin de control e identidad separada de workspace/tarea/intento/sesión.

## Arquitectura

- **Dos loops:** el agente observa, decide, actúa y comprueba; el control de Phantom organiza intención, carril, contexto, presupuesto, ejecución, verificación y desenlace.
- **Carriles:** conversación, inspección, cambio directo y trabajo coordinado. Una conversación no necesita card.
- **Roles condicionales:** coordinador, planner, executor y verifier son capacidades, no llamadas ni modelos separados obligatorios.
- **Card:** contrato con objetivo, aceptación, restricciones, dependencias, referencias y presupuesto. El estado estructurado es canónico; Markdown es solo una vista.
- **Cierre:** terminar un run, bloquear una tarea y completar el objetivo son hechos distintos. La aceptación exige evidencia sobre el artefacto.

## Consecuencias

- Etapas 1–3 implementadas (README, RECOVERY.md, COORDINATION.md). Siguen pendientes la etapa 4 (supervisor), la reanudación automática de sesiones y un Cartographer semántico autónomo.
- Las mediciones que respaldaron estas decisiones están en `packages/harness/reports/pilotos-y-benchmarks.md`. Son orientativas: no prueban ahorro causal ni superioridad general.

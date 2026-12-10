---
sources: [packages/harness/src/contract.mjs, packages/harness/src/contract-schema.mjs, packages/harness/src/path-rules.mjs, packages/harness/src/policy.mjs, packages/harness/src/delegation-context.mjs, packages/harness/src/engine-connection.mjs, packages/harness/src/runtime.mjs, packages/harness/src/judge.mjs, packages/harness/src/task-protocol.mjs, packages/harness/src/task-vocabulary.mjs, apps/desktop/test/architecture.test.mjs, phantom.policy.json]
---
<!-- 2026-12-10: los ciclos quota-controller → contract → model-routing → quota-controller y coordination → runtime → coordination se rompieron con dos módulos sin dependencias de vuelta: `src/engine-rules.mjs` (puro: executionRoute, CONTEXT_CAP, fórmula de tokens) y `src/judge-escalation.mjs` (escalatedJudge/judgeSpecFor, que importa coordination). engine-connection y judge ganaron validación de variante en OpenCode, 429 de OpenRouter y judge visual sin visión; las fronteras no cambiaron. runtime.mjs ya no copia escalatedJudge/judgeSpecFor: los reexporta de judge-escalation.mjs. claude-code.mjs toma CONTEXT_CAP de engine-rules.mjs. -->
# Límites modulares del controlador y el escritorio

## Qué es

El monorepo mantiene un controlador modular y una aplicación Electron que lo consulta por HTTP. Las fronteras descritas aquí separan normalización, admisión, conexión de motores y lectura; se comprueban sobre las dependencias reales, incluidos imports dinámicos.

## Diagrama

```mermaid
flowchart LR
  A[admisión · contract.mjs] --> N[normalización · contract-schema]
  A --> P[política]
  P --> N
  N --> D[contexto delegado]
  N & D & P --> R[reglas de ruta]
  X[runtime] --> C[coordinación]
  X & C --> J[juez]
  X & J --> E[conexión de motores]
  E --> M[adaptadores de motor]
```

## Piezas

| Pieza | Archivo | Responsabilidad |
| --- | --- | --- |
| Reglas de ruta | `path-rules.mjs` | Sintaxis de rutas exactas; no depende de políticas ni contratos. |
| Normalización | `contract-schema.mjs` | Carriles, checks, presupuestos y planes. No consulta la política del proyecto. |
| Admisión | `contract.mjs` | Combina normalización con política y comprobación del filesystem. Conserva las exportaciones públicas anteriores. |
| Política | `policy.mjs` | Lee y valida política; usa la normalización sin depender de la fachada de admisión. |
| Conexión | `engine-connection.mjs` | Arranque, salud y asociación de sesión. No conoce Store, tareas, juez ni coordinación. |
| Ejecución | `runtime.mjs`, `coordination.mjs` | Control del intento, verificación y publicación; comparten conexión con el juez. |
| Contrato de lectura | `task-protocol.mjs`, `task-vocabulary.mjs` | Únicas entradas de código del harness permitidas al cliente de Electron: esquemas y vocabulario, sin I/O. El renderer solo carga vocabulario y cálculo de consumo, sin Zod. |

## Flujos

1. Los consumidores existentes siguen importando `contract` y `lintContract` desde la fachada. La política usa directamente la normalización, evitando `contract ↔ policy`.
2. El contexto delegado importa las reglas de ruta, evitando `contract ↔ delegation-context`.
3. El juez importa la conexión de motores, no el runtime que lo invoca. Así desaparece `runtime → coordination → judge → runtime`.
4. El build de las pruebas obtiene el grafo de imports con esbuild y falla si reintroduce un ciclo alcanzable desde runtime o servidor HTTP.
5. Otra prueba construye el entrypoint real del main, incluidos el cliente del host y el lector de evidencia, y comprueba que no arrastra ningún módulo del harness salvo el contrato puro. La del modelo de UI comprueba que solo carga vocabulario y no incorpora Zod al renderer.
6. La política protege los cinco módulos extraídos con `judgeRequired`, autorizado por Carlos para esta integración. Una prueba comprueba la cobertura real de sus rutas.

## Límites y trampas

- Esto no convierte Store en un repositorio puro ni descompone todas las fases del runtime: ambas responsabilidades todavía requieren trabajo posterior.
- El API interno de motores conserva rutas con forma de OpenCode; la extracción elimina una dependencia circular, no promete portabilidad nueva.
- La prueba de ciclos cubre el grafo alcanzable desde los entrypoints declarados. No certifica todo archivo de investigación, scripts o dependencias externas.
- El contrato compartido se escribe en JavaScript con esquemas Zod. TypeScript consume sus tipos inferidos con `allowJs`; no hay un segundo archivo de interfaces copiado ni TS que deba ejecutarse desde `node_modules`.

## Cómo verificarlo

- `npm run test:desktop`: comprobaciones de arquitectura y de cobertura de la política.
- `node --test test/contract-lint.test.mjs test/policy.test.mjs test/runtime.test.mjs test/judge-contract.test.mjs` desde `packages/harness`: comportamiento de las fronteras extraídas.
- `npm run verify` y `npm run test:harness`: comprobaciones del conjunto.

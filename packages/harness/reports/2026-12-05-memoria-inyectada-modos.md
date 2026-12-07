# Memoria inyectada: full, relevant o pointer

- **Fecha:** 2026-12-05 · harness 0.9.1 + parámetro `mode` del hook · Claude Code 2.1.337, `claude -p --model sonnet`
- **Escenario:** repo de prueba con 50 memorias de proyecto (20 normas, 30 hechos), worktrees del mismo repo, servidor MCP HTTP aislado. Sin CLAUDE.md: solo lo que inyecta el hook en el primer prompt.

## Modos

| Modo | Qué inyecta | Tamaño |
| --- | --- | --- |
| `full` (el actual) | Normas con cuerpo hasta 6 KB, hechos relacionados por título y 10 keys más | ~1.600 tok |
| `relevant` | Solo normas y hechos que comparten términos con el prompt, con cuerpo | 140–290 tok |
| `pointer` | Una línea: cuántas hay y que se busquen con `context` | ~135 tok |

## Encargos

- **T1** norma (`assertCents` en funciones de dinero); el prompt nombra el área.
- **T2** hecho escondido entre 30 (formato del id de pedido); el prompt nombra el área.
- **T3** neutro (qué exporta un módulo).
- **T4** el mismo tipo de hecho pero el prompt usa otras palabras («folio de la orden» frente a «numeración visible de pedidos»), con un formato imposible de adivinar (`Q126-MX`).

## Resultados (n=2 salvo T3)

| | full | relevant | pointer |
| --- | --- | --- | --- |
| T1 correcto | 2/2 | 2/2 | 2/2 |
| T2 correcto | 2/2 (+1 `memory_query`) | 2/2 (sin llamadas) | 2/2 (+1 `context`) |
| T4 correcto | **2/2** (llamó `memory_query`) | **0/2** (inventó `PED-000042`) | **2/2** (llamó `context`) |
| Costo medio por encargo | $0,047 | $0,033 | $0,065 |
| Turnos típicos | 3–7 | 3–7 | 6–9 |

Una primera versión de T4 con formato `PED-000042` no sirvió: los tres modos lo adivinaban sin memoria.

## Hallazgos

1. **`relevant` es el más barato, pero falla en silencio** cuando el encargo y la memoria usan palabras distintas: le dice al agente «estas son las que tocan» y el agente no busca más.
2. **`pointer` acierta siempre, pero es el más caro**: cada encargo paga ToolSearch + `context` + turnos extra (~$0,02–0,04), incluso cuando la memoria cabía en 300 tokens.
3. **`full` acierta porque muestra que hay 30 hechos** y el agente decide consultarlos; los ~1.500 tokens de normas cuestan poco porque van en caché después del primer turno (T3: $0,039 frente a $0,030).
4. El costo no viene de inyectar, viene de los **turnos extra** de buscar.

## Siguiente paso

Probar un modo **híbrido**: el cuerpo de lo relevante (como `relevant`) más un índice de una línea por memoria (`key: título`) de todas las demás. Así el agente hace el enlace semántico (orden ↔ pedido) leyendo títulos, sin pagar búsquedas cuando no hacen falta. Con 50 memorias el índice suma ~600 tokens; con cientos se trunca a las más recientes.

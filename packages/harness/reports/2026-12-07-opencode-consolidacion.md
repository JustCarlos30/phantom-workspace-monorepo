# Consolidación global 0.10.1 — 2026-12-07

## Procedencia

Base: monorepo `phantom_workspace_refactor`, commit `dbf21cf`, paquete 0.10.0.
Se integra la diferencia `e38f1ce..fdb664e` de `harness_engineer` bajo
`packages/harness`: cola durable de cuota, CLI, eventos y sus pruebas.
Se conservan política de motores, readScope, tiempos medidos de checks,
propiedad de procesos y servicios MCP de la base 0.10.0.

## Fallos corregidos

- Arranque OpenCode 1.19.0: un perfil efímero vacío esperaba instalar
  `@opencode-ai/plugin` antes de cargar el guard. Con salud HTTP disponible,
  `/agent` agotaba 30 segundos y el modelo nunca recibía trabajo. El perfil
  ahora enlaza la dependencia fijada e instalada con el harness; ambos
  directorios de configuración coinciden. Prueba con registro npm inaccesible
  y edición real desde un paquete extraído.
- Codex 0.174.0: `server/discover` mezclaba campos de InitializeResult y
  DiscoverResult, y omitía campos requeridos de caché. El resultado moderno
  separa ambos contratos y anuncia identidad por metadata. La prueba de
  app-server realiza descubrimiento y llamada real de contexto sin inferencia.

## Verificación

- Suite del núcleo: 1046/1046, sin skips, 183,15 s.
- OpenCode real: 18/18, incluidos ejecución directa, inspección, coordinación,
  reparación, cancelación, shell acotado y arranque offline.
- Paquete extraído: ejecutable, MCP, instalación/desinstalación y edición
  verificada desde la copia instalada, con proveedor local determinista.
- Clientes: OpenCode y Claude Code pasaron inicialmente; Codex pasó después
  de corregir DiscoverResult. Los fixtures no usan inferencia comercial.

## Cierre de instalación

- El judge real `openai/gpt-6.1-sol` detectó inicialmente que el checkpoint de
  cuota lanzaba hooks de Git fuera del guardián. Se corrigió con un tracker de
  checkpoint, recibos independientes, auditoría `quota.process_*` y
  `trackedCommand`; la prueba nueva comprueba propietario heredado y ausencia
  de descendientes activos. Los checks posteriores del área pasaron 23/23.
- La revisión corregida quedó `completed`, 5/5 ítems del judge y 42/42 checks:
  tarea `task_2db7a298-ce52-401e-ad37-4da22320b194`, run
  `run_ef8f2849-59d5-43ec-9d34-ed5eefbe95e0`, evidencia en el estado global
  habitual. El primer registro rechazado se canceló conservando su evidencia.
- Instalado `phantom-harness` **0.10.1** en `~/.local`, con los tres registros
  de usuario actualizados y healthy. Claude Code y OpenCode usan el servidor
  HTTP compartido; Codex usa stdio. Servicio systemd reiniciado y activo;
  `opencode mcp list` confirmó conexión.
- Se ejecutaron las demos desde el paquete global: tarea directa
  `task_e0cd1f48-eefb-400f-9540-27a85ea901ff` y card
  `task_fb1e3983-472b-4c3e-9a7d-67349a1b3671`, ambas completadas con evidencia
  aislada bajo la carpeta `.phantom` del paquete. La card completó sus dos
  hijos, conservando HEAD, índice y trabajo previo.
- Copia anterior: `~/.local/state/phantom/phantom-harness-0.10.0.tgz`.
  Paquete instalado: SHA-512
  `4MXbsDkO5+QG7MhFqGkofgv/Sz0lV8hExUM0I+xl9wE/BgyPwQygvC+6M+5kzDQ4TpAhQjTarSli27MUdKkT0A==`.
- Fuentes sincronizadas en el monorepo principal; los cambios quedan sin
  commit. Reiniciar los clientes abiertos para cargar la nueva configuración.

## Comparación con OpenCode limpio (resultados)

Comando: `node packages/harness/scripts/benchmark-quota.mjs`.
OpenCode 1.19.0, proveedor local sintético, reset tras 4 segundos; orden
native/harness/harness/native. Evidencia bruta conservada en
`/tmp/phantom-quota-benchmark-s9i6Q3` durante esta ejecución.

| Brazo | Tiempo | Requests | Respuestas 429 | Check externo |
| --- | ---: | ---: | ---: | --- |
| OpenCode limpio (`--pure`) 1 | 23618 ms | 4 | 2 | pasa |
| Harness 1 | 19802 ms | 4 | 2 | pasa |
| Harness 2 | 18778 ms | 4 | 2 | pasa |
| OpenCode limpio (`--pure`) 2 | 18227 ms | 4 | 2 | pasa |

Los cuatro entregaron una suma correcta. El harness registró aceptación
verificada en ambos casos. El motor resolvió los 429 con sus reintentos
internos: no hubo transición a la cola de Phantom en esta comparación.
Por tanto este benchmark no acredita recuperación durable tras un 429
terminal, mejora general de velocidad ni ahorro de tokens/dinero. La cola
durable se comprueba por sus pruebas de reinicio, concurrencia y CLI.

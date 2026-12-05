/**
 * Tareas reales de Phantom, de solo lectura: `phantom show ID` y `baseline-checks.json` del 2026-12-04,
 * recortados con la forma de `TaskRecord` (sin rutas, salidas ni procesos; objetivos de hijos y evidencias
 * del juez acortados). No se inventa nada: cada número viene del run.
 */
import type { TaskRecord } from "../model";

/** Card «Cadena de sesiones y avisos» (task_acc4ee51): los seis hijos pasaron, la suite ya no terminaba en la base y la verificación conjunta la bloqueó. */
export const blockedCard: TaskRecord = {
  "id": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
  "kind": "card",
  "status": "blocked",
  "contract": {
    "goal": "Cadena de sesiones y avisos (encargo de phantom_workspace_refactor, plan del inventario aprobado por Carlos; docs/INVENTARIO.md §1, §3 y §13 de ese repo). Seis frentes con archivos disjuntos: hooks Notification/StopFailure/UserPromptSubmit en el shim de Claude con causa del bloqueo; cuatro estados de sesión (Esperando a, Sin actividad, En bucle, Pendiente de cerrar); huecos del host (orquestador en chat como worker, ORCH_CARD y queued, varios proyectos, global.autopilot.set); subagentes y procesos en la tarjeta de la terminal; reglas de avisos (asiento 20 s, uno por sesión, pausa 10 min, caducidad, insignia); títulos legibles sin ids. Sin previews ni skills. No commits ni integración.",
    "lane": "coordinated",
    "scope": [
      "scripts/agent-shims/claude",
      "scripts/agent-shims/codex",
      "scripts/agent.mjs",
      "test/agent-policy.test.mjs",
      "test/subagents.test.mjs",
      "src/hooks/session-state.mjs",
      "src/hooks/session-state.test.mjs",
      "src/hooks/session-signals.mjs",
      "src/hooks/session-signals.test.mjs",
      "src/hooks/useSessionSignals.js",
      "src/hooks/sidebarModel.mjs",
      "test/sidebar-model.spec.mjs",
      "host/server.mjs",
      "host/event-delivery.mjs",
      "desktop/security.mjs",
      "test/event-delivery.test.mjs",
      "test/event-delivery-host.test.mjs",
      "test/desktop-security.test.mjs",
      "src/hooks/terminal-journey.mjs",
      "src/hooks/terminal-journey.test.mjs",
      "src/hooks/processes-view.mjs",
      "src/hooks/processes-view.test.mjs",
      "src/components/TerminalCard.jsx",
      "src/hooks/sessionAlerts.mjs",
      "src/hooks/sessionAlerts.test.mjs",
      "src/hooks/useSessionAlerts.js",
      "src/hooks/desktop-alerts.mjs",
      "src/hooks/desktop-alerts.test.mjs",
      "src/hooks/useDesktopAlerts.js",
      "src/hooks/activityModel.mjs",
      "src/hooks/activityModel.test.mjs",
      "src/hooks/orchestrator-inbox.mjs",
      "src/hooks/orchestrator-inbox.test.mjs",
      "shared/workspace-events.mjs",
      "host/workspace-events.mjs",
      "host/event-notice.mjs",
      "test/workspace-events.test.mjs",
      "test/workspace-events-host.test.mjs",
      "test/event-notice.test.mjs"
    ],
    "checks": [
      {
        "name": "suite",
        "kind": "acceptance",
        "argv": [
          "npm",
          "test"
        ],
        "timeoutMs": 300000
      },
      {
        "name": "build",
        "kind": "acceptance",
        "argv": [
          "npm",
          "run",
          "build"
        ],
        "timeoutMs": 300000
      }
    ],
    "dependencies": [],
    "model": "claude-code/sonnet",
    "budget": {
      "timeoutMs": 3600000,
      "maxTurns": 180,
      "maxTools": 900,
      "maxRepairs": 0,
      "maxTokens": 2600000
    },
    "classification": {
      "mode": "defined",
      "risk": "medium",
      "reasons": [
        "Cambia entrega de eventos del host y avisos al usuario",
        "Cada frente tiene tests unitarios; suite completa y build sobre el conjunto"
      ]
    },
    "coordination": {
      "maxConcurrency": 4,
      "children": [
        {
          "key": "hooks",
          "goal": "Hooks de Claude en el shim. scripts/agent-shims/claude (y su copia idéntica scripts/agent-shims/codex: deben seguir siendo byte a byte iguales) registra 8 hooks async en --settings; añade Notification, StopFailure y UserPromptSubmit con la misma entrada async. scripts/agent.mjs…",
          "scope": [
            "scripts/agent-shims/claude",
            "scripts/agent-shims/codex",
            "scripts/agent.mjs",
            "test/agent-policy.test.mjs",
            "test/subagents.test.mjs"
          ],
          "checks": [
            {
              "name": "politica",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/agent-policy.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 25
            },
            {
              "name": "hooks",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/subagents.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 43,
              "minNewPassedTests": 1
            },
            {
              "name": "shims-iguales",
              "kind": "acceptance",
              "argv": [
                "cmp",
                "scripts/agent-shims/claude",
                "scripts/agent-shims/codex"
              ],
              "timeoutMs": 10000
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 300000
          }
        },
        {
          "key": "estados",
          "goal": "Estados de sesión que faltan. Hoy src/hooks/session-state.mjs (sessionState) y src/hooks/sidebarModel.mjs (BUSY línea ~158, declaredSessions) llaman «En reposo»/«En espera» a todo lo que no trabaja. Añade a sessionState cuatro estados (tono idle salvo donde se indique, needsYou=…",
          "scope": [
            "src/hooks/session-state.mjs",
            "src/hooks/session-state.test.mjs",
            "src/hooks/session-signals.mjs",
            "src/hooks/session-signals.test.mjs",
            "src/hooks/useSessionSignals.js",
            "src/hooks/sidebarModel.mjs",
            "test/sidebar-model.spec.mjs"
          ],
          "checks": [
            {
              "name": "session-state",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/session-state.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 16,
              "minNewPassedTests": 2
            },
            {
              "name": "signals",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/session-signals.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 11
            },
            {
              "name": "sidebar",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/sidebar-model.spec.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 8,
              "minNewPassedTests": 1
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 450000
          }
        },
        {
          "key": "cadena",
          "goal": "Huecos de la cadena de eventos en el host. (1) host/server.mjs reconcileDelivery (~444-461): un orquestador abierto como chat (sin PTY, n.data.chat.provider) se suscribe como 'worker'; elige el orquestador entre los members (vivos o chat), no solo entre los PTY vivos. (2) host/e…",
          "scope": [
            "host/server.mjs",
            "host/event-delivery.mjs",
            "desktop/security.mjs",
            "test/event-delivery.test.mjs",
            "test/event-delivery-host.test.mjs",
            "test/desktop-security.test.mjs"
          ],
          "checks": [
            {
              "name": "delivery",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/event-delivery.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 32,
              "minNewPassedTests": 2
            },
            {
              "name": "delivery-host",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/event-delivery-host.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 28,
              "minNewPassedTests": 1
            },
            {
              "name": "security",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/desktop-security.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 21,
              "minNewPassedTests": 1
            },
            {
              "name": "autopilot",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/global-autopilot.test.mjs",
                "test/global-chat-host.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 23
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 450000
          }
        },
        {
          "key": "subagentes",
          "goal": "Los subagentes y procesos de una terminal deben verse en su propia tarjeta, no solo en el tablero «Agentes». src/hooks/terminal-journey.mjs delegatesOf/terminalJourney (~171-190) ignora node.data.subagents (lista viva que mantiene el host vía terminal.agent.subagent); añade esas…",
          "scope": [
            "src/hooks/terminal-journey.mjs",
            "src/hooks/terminal-journey.test.mjs",
            "src/hooks/processes-view.mjs",
            "src/hooks/processes-view.test.mjs",
            "src/components/TerminalCard.jsx"
          ],
          "checks": [
            {
              "name": "journey",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/terminal-journey.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 17,
              "minNewPassedTests": 1
            },
            {
              "name": "processes",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/processes-view.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 6,
              "minNewPassedTests": 1
            },
            {
              "name": "journey-ui",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/terminal-journey-ui.test.mjs",
                "test/subagent-card-width.test.mjs"
              ],
              "timeoutMs": 300000,
              "minPassedTests": 10
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 350000
          }
        },
        {
          "key": "avisos",
          "goal": "Reglas de avisos sin spam (renderer). Hoy: src/hooks/sessionAlerts.mjs sessionAlert (:5) avisa en cuanto cambia el pulso; src/hooks/desktop-alerts.mjs trackAlerts (:138) avisa al ser nuevo, createAlertClaims (:171) solo tiene 4 s, planNotifications (:149) agrupa pero no por sesi…",
          "scope": [
            "src/hooks/sessionAlerts.mjs",
            "src/hooks/sessionAlerts.test.mjs",
            "src/hooks/useSessionAlerts.js",
            "src/hooks/desktop-alerts.mjs",
            "src/hooks/desktop-alerts.test.mjs",
            "src/hooks/useDesktopAlerts.js",
            "src/hooks/activityModel.mjs",
            "src/hooks/activityModel.test.mjs",
            "src/hooks/orchestrator-inbox.mjs",
            "src/hooks/orchestrator-inbox.test.mjs"
          ],
          "checks": [
            {
              "name": "session-alerts",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/sessionAlerts.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 12,
              "minNewPassedTests": 2
            },
            {
              "name": "desktop-alerts",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/desktop-alerts.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 26,
              "minNewPassedTests": 3
            },
            {
              "name": "activity",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/activityModel.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 43,
              "minNewPassedTests": 1
            },
            {
              "name": "inbox",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "src/hooks/orchestrator-inbox.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 39,
              "minNewPassedTests": 1
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 500000
          }
        },
        {
          "key": "titulos",
          "goal": "Título legible en los eventos del workspace, nunca un id. Hoy caen a un id: host/workspace-events.mjs:35 (title ?? r.taskId) y :61 (step ?? nodeId); shared/workspace-events.mjs:140 (clean(title)||entityId); host/event-notice.mjs:34-41 who() imprime «La tarea ${id}»/«La terminal…",
          "scope": [
            "shared/workspace-events.mjs",
            "host/workspace-events.mjs",
            "host/event-notice.mjs",
            "test/workspace-events.test.mjs",
            "test/workspace-events-host.test.mjs",
            "test/event-notice.test.mjs"
          ],
          "checks": [
            {
              "name": "events",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/workspace-events.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 51,
              "minNewPassedTests": 2
            },
            {
              "name": "events-host",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/workspace-events-host.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 28
            },
            {
              "name": "notice",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/event-notice.test.mjs"
              ],
              "timeoutMs": 120000,
              "minPassedTests": 24,
              "minNewPassedTests": 1
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 30,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 300000
          }
        }
      ]
    }
  },
  "contractRevision": 2,
  "createdAt": "2026-12-04T06:20:15.575Z",
  "updatedAt": "2026-12-04T06:36:02.043Z",
  "admissionWarnings": [
    "maxRepairs 0 con más de 5 archivos en scope",
    "maxTurns: tope agregado compartido de 40 turnos inferior a la capacidad local total de los hijos (180); los hijos compartirán ese límite del padre",
    "maxTools: tope agregado compartido de 200 herramientas inferior a la capacidad local total de los hijos (900); los hijos compartirán ese límite del padre",
    "long_goal: el goal del hijo avisos tiene 1601 caracteres (más de 1500); el judge puede no verificar entero un objetivo largo: pasa el detalle a judge.requirements o referencia archivos"
  ],
  "budgetHistory": [
    {
      "at": "2026-12-04T06:20:29.506Z",
      "changes": [
        {
          "field": "maxTurns",
          "from": 40,
          "to": 180
        },
        {
          "field": "maxTools",
          "from": 200,
          "to": 900
        }
      ],
      "reason": "Tope agregado del padre por debajo de la suma de los 6 hijos"
    }
  ],
  "reason": "La verificación conjunta falló; las entregas permanecen aisladas",
  "cause": "work",
  "next": "La verificación falló: revisa los checks con `phantom show task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6` y reintenta con `phantom run task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6`, o reemplaza con `phantom create CONTRATO.json --supersedes task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6`.",
  "baseline": [
    {
      "name": "suite",
      "passed": false,
      "exitCode": 1,
      "error": "timeout",
      "durationMs": 300189,
      "tests": null
    },
    {
      "name": "build",
      "passed": true,
      "exitCode": 0,
      "error": null,
      "durationMs": 14805,
      "tests": null
    }
  ],
  "run": {
    "id": "run_66af0c0e-3647-4249-a792-7d0817cd7356",
    "status": "failed",
    "startedAt": "2026-12-04T06:20:31.654Z",
    "endedAt": "2026-12-04T06:36:02.039Z",
    "turns": 63,
    "tools": 149,
    "childTokens": {
      "run_62214cef-8a61-4644-a3d6-601207ff41fb": 62343,
      "run_e934b3df-ba8b-4c41-9323-02c6697559bf": 37602,
      "run_76729f42-0fb1-442c-946b-acb23b415818": 40717,
      "run_56099c05-594f-4c83-b6d6-818c9b106bd5": 72597,
      "run_6a799318-6be6-432a-a56f-9408acccacf8": 114560,
      "run_6b21326e-c864-4118-b952-204e60356ffe": 48245
    },
    "timings": {
      "mode": "coordinated",
      "phases": [
        {
          "name": "reuse_validation",
          "startMs": 337,
          "endMs": 347,
          "durationMs": 10,
          "status": "completed"
        },
        {
          "name": "integration_workspace",
          "startMs": 350,
          "endMs": 1497,
          "durationMs": 1147,
          "status": "completed"
        },
        {
          "name": "preflight",
          "startMs": 1497,
          "endMs": 316818,
          "durationMs": 315321,
          "status": "completed"
        },
        {
          "name": "children",
          "startMs": 316951,
          "endMs": 600959,
          "durationMs": 284008,
          "status": "completed"
        },
        {
          "name": "integration",
          "startMs": 602348,
          "endMs": 616735,
          "durationMs": 14387,
          "status": "completed"
        },
        {
          "name": "integration_verification",
          "startMs": 616946,
          "endMs": 929960,
          "durationMs": 313014,
          "status": "completed"
        }
      ],
      "totalMs": 930354
    },
    "evidence": [
      {
        "stage": "integration",
        "passed": false,
        "checks": [
          {
            "name": "suite",
            "passed": false,
            "exitCode": 1,
            "error": "timeout",
            "durationMs": 300206,
            "tests": null
          },
          {
            "name": "build",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 12807,
            "tests": null
          }
        ]
      }
    ],
    "reason": "La verificación conjunta falló; las entregas permanecen aisladas",
    "result": {
      "childStates": [
        {
          "key": "hooks",
          "taskId": "task_255b8760-fbb2-4c19-a455-dde38f02c6d0",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_e934b3df-ba8b-4c41-9323-02c6697559bf"
        },
        {
          "key": "estados",
          "taskId": "task_aa7f6d7e-bbbd-41b5-98dd-dabdcf55db93",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_62214cef-8a61-4644-a3d6-601207ff41fb"
        },
        {
          "key": "cadena",
          "taskId": "task_4046e010-d919-4cf5-b7d5-3c9ccd322a7a",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_56099c05-594f-4c83-b6d6-818c9b106bd5"
        },
        {
          "key": "subagentes",
          "taskId": "task_230a1e25-b193-4071-ad2f-65f491ba7299",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_76729f42-0fb1-442c-946b-acb23b415818"
        },
        {
          "key": "avisos",
          "taskId": "task_8b414f5a-606d-46d1-b85b-04300a457118",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_6a799318-6be6-432a-a56f-9408acccacf8"
        },
        {
          "key": "titulos",
          "taskId": "task_8b70e554-ca5b-4a9e-ac9f-67079d2579e2",
          "status": "completed",
          "reason": "Aceptación declarada comprobada sobre el artefacto final",
          "runId": "run_6b21326e-c864-4118-b952-204e60356ffe"
        }
      ]
    }
  },
  "children": [
    {
      "id": "task_255b8760-fbb2-4c19-a455-dde38f02c6d0",
      "kind": "task",
      "status": "completed",
      "childKey": "hooks",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Hooks de Claude en el shim. scripts/agent-shims/claude (y su copia idéntica scripts/agent-shims/codex: deben seguir siendo byte a byte iguales) registra 8 hooks async en --settings; añade Notification, StopFailure y UserPromptSubmit con la misma entrada async. scripts/agent.mjs hookStatusPatch ya los traduce a status; además, al bloquear, el patch debe llevar la causa legible en `step` (Notificat…",
        "lane": "direct",
        "scope": [
          "scripts/agent-shims/claude",
          "scripts/agent-shims/codex",
          "scripts/agent.mjs",
          "test/agent-policy.test.mjs",
          "test/subagents.test.mjs"
        ],
        "checks": [
          {
            "name": "politica",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/agent-policy.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 25
          },
          {
            "name": "hooks",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/subagents.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 43,
            "minNewPassedTests": 1
          },
          {
            "name": "shims-iguales",
            "kind": "acceptance",
            "argv": [
              "cmp",
              "scripts/agent-shims/claude",
              "scripts/agent-shims/codex"
            ],
            "timeoutMs": 10000
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 300000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.504Z",
      "updatedAt": "2026-12-04T06:26:46.811Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_e934b3df-ba8b-4c41-9323-02c6697559bf",
        "status": "completed",
        "startedAt": "2026-12-04T06:25:53.188Z",
        "endedAt": "2026-12-04T06:26:46.811Z",
        "turns": 6,
        "tools": 12,
        "tokensSpent": 37602,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 795,
              "durationMs": 795,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 995,
              "endMs": 1409,
              "durationMs": 414,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 996,
              "endMs": 9555,
              "durationMs": 8559,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 9604,
              "endMs": 9605,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 9619,
              "endMs": 47236,
              "durationMs": 37617,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 47248,
              "endMs": 54210,
              "durationMs": 6962,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 54210,
              "endMs": 54212,
              "durationMs": 2,
              "status": "completed"
            }
          ],
          "totalMs": 54410
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "politica",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 4027,
                "tests": {
                  "counts": {
                    "tests": 25,
                    "passed": 25,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 25
                }
              },
              {
                "name": "hooks",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 2119,
                "tests": {
                  "counts": {
                    "tests": 44,
                    "passed": 44,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 43,
                  "baselinePassedTests": 43,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "shims-iguales",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 107,
                "tests": null
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "scripts/agent-shims/claude",
            "scripts/agent-shims/codex",
            "scripts/agent.mjs",
            "test/agent-policy.test.mjs",
            "test/subagents.test.mjs"
          ],
          "summary": "Los tres hooks nuevos y la causa legible en `step` están implementados. No ejecuté ningún test, así que los resultados de los checks los verá el controlador.\n\n- **Shims:** `claude` y `codex` registran ahora 11 hooks async. Añadí `Notification`, `StopFailure` y `UserPromptSubmit` con la misma entrada, y apliqué la misma edición a los dos archivos para que sigan siendo idénticos.\n- **`hookStatusPatch`:** al bloquear, el patch lleva `step`.\n  - `Notification` `permission_prompt` da `'Pide permiso'`.\n  - `elicitation_dialog` y `agent_needs_input` dan `'Hace una pregunta'`.\n  - `StopFailure` da `'El turno falló'`.\n- **Vuelta a working:** `UserPromptSubmit`, `PostToolUse` y `PostToolUseFailure` l…"
        }
      }
    },
    {
      "id": "task_aa7f6d7e-bbbd-41b5-98dd-dabdcf55db93",
      "kind": "task",
      "status": "completed",
      "childKey": "estados",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Estados de sesión que faltan. Hoy src/hooks/session-state.mjs (sessionState) y src/hooks/sidebarModel.mjs (BUSY línea ~158, declaredSessions) llaman «En reposo»/«En espera» a todo lo que no trabaja. Añade a sessionState cuatro estados (tono idle salvo donde se indique, needsYou=false en todos): «Esperando a <título>» cuando su turno terminó pero una tarea, card o proceso suyo sigue corriendo (det…",
        "lane": "direct",
        "scope": [
          "src/hooks/session-state.mjs",
          "src/hooks/session-state.test.mjs",
          "src/hooks/session-signals.mjs",
          "src/hooks/session-signals.test.mjs",
          "src/hooks/useSessionSignals.js",
          "src/hooks/sidebarModel.mjs",
          "test/sidebar-model.spec.mjs"
        ],
        "checks": [
          {
            "name": "session-state",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/session-state.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 16,
            "minNewPassedTests": 2
          },
          {
            "name": "signals",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/session-signals.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 11
          },
          {
            "name": "sidebar",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/sidebar-model.spec.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 8,
            "minNewPassedTests": 1
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 450000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.522Z",
      "updatedAt": "2026-12-04T06:27:23.860Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_62214cef-8a61-4644-a3d6-601207ff41fb",
        "status": "completed",
        "startedAt": "2026-12-04T06:25:53.297Z",
        "endedAt": "2026-12-04T06:27:23.859Z",
        "turns": 9,
        "tools": 19,
        "tokensSpent": 62343,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 862,
              "durationMs": 862,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 991,
              "endMs": 1480,
              "durationMs": 489,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 991,
              "endMs": 3136,
              "durationMs": 2145,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 3224,
              "endMs": 3225,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 3248,
              "endMs": 89695,
              "durationMs": 86447,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 89704,
              "endMs": 91180,
              "durationMs": 1476,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 91180,
              "endMs": 91182,
              "durationMs": 1,
              "status": "completed"
            }
          ],
          "totalMs": 91419
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "session-state",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 224,
                "tests": {
                  "counts": {
                    "tests": 18,
                    "passed": 18,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 16,
                  "baselinePassedTests": 16,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "signals",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 263,
                "tests": {
                  "counts": {
                    "tests": 14,
                    "passed": 14,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 11
                }
              },
              {
                "name": "sidebar",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 291,
                "tests": {
                  "counts": {
                    "tests": 9,
                    "passed": 9,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 8,
                  "baselinePassedTests": 8,
                  "minNewPassedTests": 1
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "src/hooks/session-signals.mjs",
            "src/hooks/session-signals.test.mjs",
            "src/hooks/session-state.mjs",
            "src/hooks/session-state.test.mjs",
            "src/hooks/sidebarModel.mjs",
            "src/hooks/useSessionSignals.js",
            "test/sidebar-model.spec.mjs"
          ],
          "summary": "Añadí los cuatro estados en el código y escribí sus tests, pero no ejecuté nada. Los checks los corre el controlador, así que ninguno está confirmado todavía.\n\n- **`session-state.mjs`:** `sessionState` acepta cuatro entradas nuevas. Todas dan `needsYou=false`.\n  - **`loop`:** «En bucle», tono error, detail «Posible bucle de actividad».\n  - **`inactive`:** «Sin actividad», solo si la sesión debería estar trabajando.\n  - **`waitingOn`:** «Esperando a <título>», con el título también en el detail. Aplica solo cuando no hay run en curso.\n  - **`unclosed`:** «Pendiente de cerrar», con el motivo en el detail.\n  - Permisos, preguntas y bloqueos siguen ganando a todos ellos. Si `turn` es true, «Te…"
        }
      }
    },
    {
      "id": "task_4046e010-d919-4cf5-b7d5-3c9ccd322a7a",
      "kind": "task",
      "status": "completed",
      "childKey": "cadena",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Huecos de la cadena de eventos en el host. (1) host/server.mjs reconcileDelivery (~444-461): un orquestador abierto como chat (sin PTY, n.data.chat.provider) se suscribe como 'worker'; elige el orquestador entre los members (vivos o chat), no solo entre los PTY vivos. (2) host/event-delivery.mjs: ORCH_CARD (línea 25) no se usa; en isMaterial el rol orchestrator debe recibir cards de su workspace…",
        "lane": "direct",
        "scope": [
          "host/server.mjs",
          "host/event-delivery.mjs",
          "desktop/security.mjs",
          "test/event-delivery.test.mjs",
          "test/event-delivery-host.test.mjs",
          "test/desktop-security.test.mjs"
        ],
        "checks": [
          {
            "name": "delivery",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/event-delivery.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 32,
            "minNewPassedTests": 2
          },
          {
            "name": "delivery-host",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/event-delivery-host.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 28,
            "minNewPassedTests": 1
          },
          {
            "name": "security",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/desktop-security.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 21,
            "minNewPassedTests": 1
          },
          {
            "name": "autopilot",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/global-autopilot.test.mjs",
              "test/global-chat-host.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 23
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 450000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.544Z",
      "updatedAt": "2026-12-04T06:29:08.017Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_56099c05-594f-4c83-b6d6-818c9b106bd5",
        "status": "completed",
        "startedAt": "2026-12-04T06:25:54.107Z",
        "endedAt": "2026-12-04T06:29:08.015Z",
        "turns": 13,
        "tools": 32,
        "tokensSpent": 72597,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 1277,
              "durationMs": 1277,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 1497,
              "endMs": 1786,
              "durationMs": 290,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 1497,
              "endMs": 42446,
              "durationMs": 40949,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 42500,
              "endMs": 42500,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 42511,
              "endMs": 95886,
              "durationMs": 53375,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 95893,
              "endMs": 136164,
              "durationMs": 40271,
              "status": "failed"
            },
            {
              "name": "agent_round_1",
              "startMs": 136170,
              "endMs": 154553,
              "durationMs": 18383,
              "status": "completed"
            },
            {
              "name": "verification_1",
              "startMs": 154560,
              "endMs": 195028,
              "durationMs": 40468,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 195028,
              "endMs": 195030,
              "durationMs": 2,
              "status": "completed"
            }
          ],
          "totalMs": 195178
        },
        "evidence": [
          {
            "passed": false,
            "checks": [
              {
                "name": "delivery",
                "passed": false,
                "exitCode": 0,
                "error": "insufficient_new_tests",
                "durationMs": 295,
                "tests": {
                  "counts": {
                    "tests": 33,
                    "passed": 33,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 32,
                  "baselinePassedTests": 32,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "delivery-host",
                "passed": false,
                "exitCode": 1,
                "error": "test_failures",
                "durationMs": 30316,
                "tests": {
                  "counts": {
                    "tests": 29,
                    "passed": 28,
                    "failed": 1,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 28,
                  "baselinePassedTests": 28,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "security",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 321,
                "tests": {
                  "counts": {
                    "tests": 24,
                    "passed": 22,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 2,
                    "todo": 0
                  },
                  "minPassedTests": 21,
                  "baselinePassedTests": 21,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "autopilot",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 8725,
                "tests": {
                  "counts": {
                    "tests": 23,
                    "passed": 23,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 23
                }
              }
            ]
          },
          {
            "passed": true,
            "checks": [
              {
                "name": "delivery",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 262,
                "tests": {
                  "counts": {
                    "tests": 34,
                    "passed": 34,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 32,
                  "baselinePassedTests": 32,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "delivery-host",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 30356,
                "tests": {
                  "counts": {
                    "tests": 29,
                    "passed": 29,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 28,
                  "baselinePassedTests": 28,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "security",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 430,
                "tests": {
                  "counts": {
                    "tests": 24,
                    "passed": 22,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 2,
                    "todo": 0
                  },
                  "minPassedTests": 21,
                  "baselinePassedTests": 21,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "autopilot",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 9092,
                "tests": {
                  "counts": {
                    "tests": 23,
                    "passed": 23,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 23
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "desktop/security.mjs",
            "host/event-delivery.mjs",
            "host/server.mjs",
            "test/desktop-security.test.mjs",
            "test/event-delivery-host.test.mjs",
            "test/event-delivery.test.mjs"
          ],
          "summary": "Reparé los dos fallos, pero no ejecuté ningún test; los corre el controlador.\n\n- **`delivery`:** faltaba un test nuevo, porque solo había 33 pasados. Añadí en `test/event-delivery.test.mjs` un test de `isMaterial`: el orquestador recibe cards `blocked`, `failed` y `review` sin alert, y `queued` de integración.\n- **`delivery-host`:** el test «sin agente en primer plano escala directo al chat principal…» esperaba 0 envíos al orquestador. Con el cambio pedido, el orquestador sí recibe la card bloqueada de su proyecto. Cambié esa aserción en `test/event-delivery-host.test.mjs` para esperar 1 envío. El test sigue comprobando que la escalada al chat principal y el dueño sin agente no cambian."
        }
      }
    },
    {
      "id": "task_230a1e25-b193-4071-ad2f-65f491ba7299",
      "kind": "task",
      "status": "completed",
      "childKey": "subagentes",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Los subagentes y procesos de una terminal deben verse en su propia tarjeta, no solo en el tablero «Agentes». src/hooks/terminal-journey.mjs delegatesOf/terminalJourney (~171-190) ignora node.data.subagents (lista viva que mantiene el host vía terminal.agent.subagent); añade esas entradas con source:'subagent' (TerminalJourney.jsx ya las etiqueta y cuenta vía sessionGlance). Procesos: son nodos te…",
        "lane": "direct",
        "scope": [
          "src/hooks/terminal-journey.mjs",
          "src/hooks/terminal-journey.test.mjs",
          "src/hooks/processes-view.mjs",
          "src/hooks/processes-view.test.mjs",
          "src/components/TerminalCard.jsx"
        ],
        "checks": [
          {
            "name": "journey",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/terminal-journey.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 17,
            "minNewPassedTests": 1
          },
          {
            "name": "processes",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/processes-view.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 6,
            "minNewPassedTests": 1
          },
          {
            "name": "journey-ui",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/terminal-journey-ui.test.mjs",
              "test/subagent-card-width.test.mjs"
            ],
            "timeoutMs": 300000,
            "minPassedTests": 10
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 350000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.566Z",
      "updatedAt": "2026-12-04T06:27:02.697Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_76729f42-0fb1-442c-946b-acb23b415818",
        "status": "completed",
        "startedAt": "2026-12-04T06:25:53.549Z",
        "endedAt": "2026-12-04T06:27:02.697Z",
        "turns": 6,
        "tools": 18,
        "tokensSpent": 40717,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 1135,
              "durationMs": 1135,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 1282,
              "endMs": 1823,
              "durationMs": 542,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 1282,
              "endMs": 15457,
              "durationMs": 14175,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 15507,
              "endMs": 15507,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 15522,
              "endMs": 54588,
              "durationMs": 39066,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 54595,
              "endMs": 70029,
              "durationMs": 15434,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 70029,
              "endMs": 70031,
              "durationMs": 2,
              "status": "completed"
            }
          ],
          "totalMs": 70280
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "journey",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 311,
                "tests": {
                  "counts": {
                    "tests": 18,
                    "passed": 18,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 17,
                  "baselinePassedTests": 17,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "processes",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 280,
                "tests": {
                  "counts": {
                    "tests": 7,
                    "passed": 7,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 6,
                  "baselinePassedTests": 6,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "journey-ui",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 14180,
                "tests": {
                  "counts": {
                    "tests": 10,
                    "passed": 10,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 10
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "src/components/TerminalCard.jsx",
            "src/hooks/processes-view.mjs",
            "src/hooks/processes-view.test.mjs",
            "src/hooks/terminal-journey.mjs",
            "src/hooks/terminal-journey.test.mjs"
          ],
          "summary": "Los subagentes y procesos ya tienen su sitio en la tarjeta de la terminal, pero no ejecuté nada, así que no sé si los tests pasan. Lo comprobará el controlador.\n\n- **Subagentes:** `delegatesOf` en `src/hooks/terminal-journey.mjs` ahora lee `node.data.subagents`. Cada entrada con `id` se añade como `subagent:<id>`, con `source:'subagent'` y estado «running». Si el mismo `id` ya llegó por los mensajes, queda una sola fila. Un subagente que figura en esa lista viva siempre aparece como en curso, aunque su mensaje diga que terminó.\n- **Procesos:** `processesOf(nodes, nodeId)` en `src/hooks/processes-view.mjs` devuelve los nodos terminal con `data.process` cuyo `process.from.nodeId` es ese nodo,…"
        }
      }
    },
    {
      "id": "task_8b414f5a-606d-46d1-b85b-04300a457118",
      "kind": "task",
      "status": "completed",
      "childKey": "avisos",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Reglas de avisos sin spam (renderer). Hoy: src/hooks/sessionAlerts.mjs sessionAlert (:5) avisa en cuanto cambia el pulso; src/hooks/desktop-alerts.mjs trackAlerts (:138) avisa al ser nuevo, createAlertClaims (:171) solo tiene 4 s, planNotifications (:149) agrupa pero no por sesión, pendingCount (:187) cuenta todo. Implementa en módulos puros, cableados en src/hooks/useSessionAlerts.js y src/hooks…",
        "lane": "direct",
        "scope": [
          "src/hooks/sessionAlerts.mjs",
          "src/hooks/sessionAlerts.test.mjs",
          "src/hooks/useSessionAlerts.js",
          "src/hooks/desktop-alerts.mjs",
          "src/hooks/desktop-alerts.test.mjs",
          "src/hooks/useDesktopAlerts.js",
          "src/hooks/activityModel.mjs",
          "src/hooks/activityModel.test.mjs",
          "src/hooks/orchestrator-inbox.mjs",
          "src/hooks/orchestrator-inbox.test.mjs"
        ],
        "checks": [
          {
            "name": "session-alerts",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/sessionAlerts.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 12,
            "minNewPassedTests": 2
          },
          {
            "name": "desktop-alerts",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/desktop-alerts.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 26,
            "minNewPassedTests": 3
          },
          {
            "name": "activity",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/activityModel.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 43,
            "minNewPassedTests": 1
          },
          {
            "name": "inbox",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "src/hooks/orchestrator-inbox.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 39,
            "minNewPassedTests": 1
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 500000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.587Z",
      "updatedAt": "2026-12-04T06:30:32.126Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_6a799318-6be6-432a-a56f-9408acccacf8",
        "status": "completed",
        "startedAt": "2026-12-04T06:26:50.477Z",
        "endedAt": "2026-12-04T06:30:32.125Z",
        "turns": 19,
        "tools": 46,
        "tokensSpent": 114560,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 440,
              "durationMs": 440,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 501,
              "endMs": 737,
              "durationMs": 236,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 502,
              "endMs": 2366,
              "durationMs": 1865,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 2424,
              "endMs": 2425,
              "durationMs": 1,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 2443,
              "endMs": 220073,
              "durationMs": 217630,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 220088,
              "endMs": 221896,
              "durationMs": 1809,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 221896,
              "endMs": 221899,
              "durationMs": 2,
              "status": "completed"
            }
          ],
          "totalMs": 222088
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "session-alerts",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 321,
                "tests": {
                  "counts": {
                    "tests": 14,
                    "passed": 14,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 12,
                  "baselinePassedTests": 12,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "desktop-alerts",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 320,
                "tests": {
                  "counts": {
                    "tests": 30,
                    "passed": 30,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 26,
                  "baselinePassedTests": 26,
                  "minNewPassedTests": 3
                }
              },
              {
                "name": "activity",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 274,
                "tests": {
                  "counts": {
                    "tests": 44,
                    "passed": 44,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 43,
                  "baselinePassedTests": 43,
                  "minNewPassedTests": 1
                }
              },
              {
                "name": "inbox",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 296,
                "tests": {
                  "counts": {
                    "tests": 40,
                    "passed": 40,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 39,
                  "baselinePassedTests": 39,
                  "minNewPassedTests": 1
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "src/hooks/activityModel.mjs",
            "src/hooks/activityModel.test.mjs",
            "src/hooks/desktop-alerts.mjs",
            "src/hooks/desktop-alerts.test.mjs",
            "src/hooks/orchestrator-inbox.mjs",
            "src/hooks/orchestrator-inbox.test.mjs",
            "src/hooks/sessionAlerts.mjs",
            "src/hooks/sessionAlerts.test.mjs",
            "src/hooks/useDesktopAlerts.js",
            "src/hooks/useSessionAlerts.js"
          ],
          "summary": "Implementé las seis reglas de avisos en los módulos puros y las cableé en los dos hooks. No pude ejecutar nada: este entorno no tiene shell, así que ningún test ni check se ha corrido y el código y los tests nuevos no están verificados.\n\n- **(a) Asiento y (c) pausa, sesiones** (`sessionAlerts.mjs`): `SETTLE_MS` y `COOLDOWN_MS` exportadas, más `alertTiming`. Un aviso solo sale si el estado dura 20 s, y después hay 10 min de pausa por sesión. Los permisos y preguntas (`pulse-attention`) no respetan la pausa, pero sí los 20 s. `useSessionAlerts.js` re-chequea con un timer.\n- **(a) Asiento y (c) pausa, escritorio** (`desktop-alerts.mjs`): `settleFacts` aplica el asiento a los avisos nuevos de `…"
        }
      }
    },
    {
      "id": "task_8b70e554-ca5b-4a9e-ac9f-67079d2579e2",
      "kind": "task",
      "status": "completed",
      "childKey": "titulos",
      "parentTaskId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
      "contract": {
        "goal": "Título legible en los eventos del workspace, nunca un id. Hoy caen a un id: host/workspace-events.mjs:35 (title ?? r.taskId) y :61 (step ?? nodeId); shared/workspace-events.mjs:140 (clean(title)||entityId); host/event-notice.mjs:34-41 who() imprime «La tarea ${id}»/«La terminal ${id}». Crea un helper puro readableTitle(title,{branch,cwd,ids}) en shared/workspace-events.mjs: si el título falta o e…",
        "lane": "direct",
        "scope": [
          "shared/workspace-events.mjs",
          "host/workspace-events.mjs",
          "host/event-notice.mjs",
          "test/workspace-events.test.mjs",
          "test/workspace-events-host.test.mjs",
          "test/event-notice.test.mjs"
        ],
        "checks": [
          {
            "name": "events",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/workspace-events.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 51,
            "minNewPassedTests": 2
          },
          {
            "name": "events-host",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/workspace-events-host.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 28
          },
          {
            "name": "notice",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/event-notice.test.mjs"
            ],
            "timeoutMs": 120000,
            "minPassedTests": 24,
            "minNewPassedTests": 1
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 30,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 300000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:25:48.611Z",
      "updatedAt": "2026-12-04T06:28:28.982Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_6b21326e-c864-4118-b952-204e60356ffe",
        "status": "completed",
        "startedAt": "2026-12-04T06:27:05.684Z",
        "endedAt": "2026-12-04T06:28:28.982Z",
        "turns": 10,
        "tools": 22,
        "tokensSpent": 48245,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 410,
              "durationMs": 410,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 489,
              "endMs": 640,
              "durationMs": 151,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 490,
              "endMs": 12296,
              "durationMs": 11807,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 12342,
              "endMs": 12342,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 12353,
              "endMs": 71297,
              "durationMs": 58944,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 71307,
              "endMs": 83517,
              "durationMs": 12210,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 83517,
              "endMs": 83520,
              "durationMs": 3,
              "status": "completed"
            }
          ],
          "totalMs": 83699
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "events",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 613,
                "tests": {
                  "counts": {
                    "tests": 53,
                    "passed": 53,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 51,
                  "baselinePassedTests": 51,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "events-host",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 10800,
                "tests": {
                  "counts": {
                    "tests": 28,
                    "passed": 28,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 28
                }
              },
              {
                "name": "notice",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 245,
                "tests": {
                  "counts": {
                    "tests": 25,
                    "passed": 25,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 24,
                  "baselinePassedTests": 24,
                  "minNewPassedTests": 1
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "host/event-notice.mjs",
            "host/workspace-events.mjs",
            "shared/workspace-events.mjs",
            "test/event-notice.test.mjs",
            "test/workspace-events.test.mjs"
          ],
          "summary": "He añadido `readableTitle` y lo he aplicado en los puntos del contrato. No he ejecutado ningún test. Sin shell no pude correr los checks, y los actualizará el controlador.\n\n- **Helper:** `readableTitle(title, {branch, cwd, ids, kind})` está en `shared/workspace-events.mjs`. Si el título falta o parece un id, un UUID o `task_…`, usa la rama. Una rama `phantom/terminal-<uuid>` se salta y se usa la carpeta del `cwd`. Como último recurso devuelve «Una tarea», «Una terminal» o «Una integración».\n- **Puntos aplicados:**\n  - `entityEvent` y el motivo de «Hija bloqueada» en `shared/workspace-events.mjs`.\n  - Título de `tool.status` y `adaptAgentReport` en `host/workspace-events.mjs`.\n  - `describe`…"
        }
      }
    }
  ]
};

/** Card «Retención de worktrees» (task_cb61fd1f): tres hijos, uno dependiente, integrada, juez a favor y publicada. */
export const completedCard: TaskRecord = {
  "id": "task_cb61fd1f-ca28-4297-8701-fe895627c3c5",
  "kind": "card",
  "status": "completed",
  "contract": {
    "goal": "Retención de worktrees de corridas (quitar worktrees al cerrar, conservar parches) y sección «Sin cerrar» en phantom board. Regla aprobada por Carlos el 2026-12-04: al cerrar una corrida coordinada se quita siempre workspaces/integration; los workspaces/child-* se quitan solo si la card queda completed/cancelled/superseded/expired y se conservan mientras esté blocked/ready/recovering (coordination-resume y recover/verify los leen). Antes de quitar un worktree se guarda workspaces/<nombre>.patch. Los task.patch existentes nunca se borran.",
    "lane": "coordinated",
    "scope": [
      "src/retention.mjs",
      "test/retention.test.mjs",
      "src/board.mjs",
      "test/board.test.mjs",
      "src/coordination.mjs",
      "bin/phantom.mjs",
      "test/retention-wiring.test.mjs",
      "test/coordination.test.mjs",
      "COORDINATION.md"
    ],
    "checks": [
      {
        "name": "Tablero",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/board.test.mjs"
        ],
        "timeoutMs": 60000,
        "minPassedTests": 14
      },
      {
        "name": "Retención",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/retention.test.mjs"
        ],
        "timeoutMs": 60000,
        "minPassedTests": 1,
        "minNewPassedTests": 4
      },
      {
        "name": "Cableado de retención",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/retention-wiring.test.mjs"
        ],
        "timeoutMs": 180000,
        "minPassedTests": 1,
        "minNewPassedTests": 2
      },
      {
        "name": "Coordinación sin regresión",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/coordination.test.mjs"
        ],
        "timeoutMs": 300000,
        "minPassedTests": 63
      }
    ],
    "dependencies": [],
    "model": "claude-code/sonnet",
    "budget": {
      "timeoutMs": 3600000,
      "maxTurns": 120,
      "maxTools": 400,
      "maxRepairs": 0,
      "maxTokens": 700000
    },
    "judge": {
      "requirements": [
        "Nunca se quita un worktree child-* de una card blocked, ready, recovering o running, ni ningún worktree de una corrida running/recovering",
        "Antes de quitar cada worktree se escribe su .patch (cambios rastreados y sin rastrear) y no se borra ningún task.patch ni otro archivo de evidencia",
        "La retención usa git worktree remove y git worktree prune contra el repositorio dueño, y un fallo de retención nunca cambia el estado final de la corrida (solo se registra un evento)",
        "artifacts-prune --dry-run no modifica nada en disco"
      ],
      "budget": {
        "timeoutMs": 600000,
        "maxTurns": 20,
        "maxTokens": 120000
      },
      "model": "claude-code/sonnet"
    },
    "coordination": {
      "maxConcurrency": 2,
      "children": [
        {
          "key": "retention",
          "goal": "Crear src/retention.mjs (ESM, solo node:*, mismo estilo que src/worktrees.mjs: git con hooksPath=/dev/null y sin GIT_DIR/GIT_WORK_TREE heredados) y test/retention.test.mjs (node:test, repos git temporales en tmpdir). Exportar: (1) TERMINAL_TASK = ['completed','cancelled','supers…",
          "scope": [
            "src/retention.mjs",
            "test/retention.test.mjs"
          ],
          "checks": [
            {
              "name": "Retención",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/retention.test.mjs"
              ],
              "timeoutMs": 60000,
              "minPassedTests": 1,
              "minNewPassedTests": 4
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1500000,
            "maxTurns": 40,
            "maxTools": 120,
            "maxRepairs": 1,
            "maxTokens": 220000
          }
        },
        {
          "key": "board",
          "goal": "En src/board.mjs añadir a board() result.unclosed (null si tasks es null): tareas con status blocked, ready o recovering cuya antigüedad (now - Date.parse(updatedAt ?? createdAt)) es al menos 1 día, respetando el filtro workspace igual que result.classification. Forma: { minDays…",
          "scope": [
            "src/board.mjs",
            "test/board.test.mjs"
          ],
          "checks": [
            {
              "name": "Tablero",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/board.test.mjs"
              ],
              "timeoutMs": 60000,
              "minPassedTests": 14,
              "minNewPassedTests": 3
            }
          ],
          "dependencies": [],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 1200000,
            "maxTurns": 30,
            "maxTools": 80,
            "maxRepairs": 1,
            "maxTokens": 150000
          }
        },
        {
          "key": "wiring",
          "goal": "Usar src/retention.mjs (ya entregado). (a) src/coordination.mjs: justo antes de cada store.finish de executeCoordinated (éxito y catch), llamar retireRunWorktrees(directory, mode) con mode 'all' en éxito y, en el catch, 'all' solo si la tarea ya es terminal (TERMINAL_TASK) y si…",
          "scope": [
            "src/coordination.mjs",
            "bin/phantom.mjs",
            "test/retention-wiring.test.mjs",
            "test/coordination.test.mjs",
            "COORDINATION.md"
          ],
          "checks": [
            {
              "name": "Cableado de retención",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/retention-wiring.test.mjs"
              ],
              "timeoutMs": 180000,
              "minPassedTests": 1,
              "minNewPassedTests": 2
            },
            {
              "name": "Coordinación sin regresión",
              "kind": "acceptance",
              "argv": [
                "node",
                "--test",
                "test/coordination.test.mjs"
              ],
              "timeoutMs": 300000,
              "minPassedTests": 63
            }
          ],
          "dependencies": [
            "retention"
          ],
          "model": "claude-code/sonnet",
          "budget": {
            "timeoutMs": 2400000,
            "maxTurns": 50,
            "maxTools": 150,
            "maxRepairs": 1,
            "maxTokens": 300000
          }
        }
      ]
    }
  },
  "contractRevision": 1,
  "createdAt": "2026-12-04T06:22:45.741Z",
  "updatedAt": "2026-12-04T06:32:31.087Z",
  "admissionWarnings": [
    "maxRepairs 0 con más de 5 archivos en scope",
    "heavy_check_per_child: el hijo retention declara el check Retención con el mismo argv que el check del conjunto Retención; el check del conjunto ya lo cubre una vez",
    "long_goal: el goal del hijo retention tiene 1831 caracteres (más de 1500); el judge puede no verificar entero un objetivo largo: pasa el detalle a judge.requirements o referencia archivos",
    "heavy_check_per_child: el hijo board declara el check Tablero con el mismo argv que el check del conjunto Tablero; el check del conjunto ya lo cubre una vez",
    "heavy_check_per_child: el hijo wiring declara el check Cableado de retención con el mismo argv que el check del conjunto Cableado de retención; el check del conjunto ya lo cubre una vez",
    "heavy_check_per_child: el hijo wiring declara el check Coordinación sin regresión con el mismo argv que el check del conjunto Coordinación sin regresión; el check del conjunto ya lo cubre una vez"
  ],
  "reason": "Conjunto integrado y comprobado sobre el workspace final",
  "baseline": [
    {
      "name": "Tablero",
      "passed": true,
      "exitCode": 0,
      "error": null,
      "durationMs": 512,
      "tests": {
        "counts": {
          "tests": 14,
          "passed": 14,
          "failed": 0,
          "cancelled": 0,
          "skipped": 0,
          "todo": 0
        },
        "minPassedTests": 14
      }
    },
    {
      "name": "Retención",
      "passed": false,
      "exitCode": 1,
      "error": "missing_test_report",
      "durationMs": 139,
      "tests": {}
    },
    {
      "name": "Cableado de retención",
      "passed": false,
      "exitCode": 1,
      "error": "missing_test_report",
      "durationMs": 184,
      "tests": {}
    },
    {
      "name": "Coordinación sin regresión",
      "passed": true,
      "exitCode": 0,
      "error": null,
      "durationMs": 113759,
      "tests": {
        "counts": {
          "tests": 63,
          "passed": 63,
          "failed": 0,
          "cancelled": 0,
          "skipped": 0,
          "todo": 0
        },
        "minPassedTests": 63
      }
    }
  ],
  "run": {
    "id": "run_409582b7-518a-431a-824f-44144be8b043",
    "status": "completed",
    "startedAt": "2026-12-04T06:22:58.345Z",
    "endedAt": "2026-12-04T06:32:31.085Z",
    "turns": 22,
    "tools": 44,
    "childTokens": {
      "run_354a6c6d-436f-4496-b433-8b5e79bf0dc1": 18872,
      "run_c0d36f03-63b1-4ff2-83dd-05a9ec2e9957": 27589,
      "run_d360e0d9-b19b-44a1-9148-e18b8a48885f": 56514
    },
    "timings": {
      "mode": "coordinated",
      "phases": [
        {
          "name": "reuse_validation",
          "startMs": 164,
          "endMs": 175,
          "durationMs": 11,
          "status": "completed"
        },
        {
          "name": "integration_workspace",
          "startMs": 177,
          "endMs": 1001,
          "durationMs": 824,
          "status": "completed"
        },
        {
          "name": "preflight",
          "startMs": 1001,
          "endMs": 115977,
          "durationMs": 114976,
          "status": "completed"
        },
        {
          "name": "children",
          "startMs": 116089,
          "endMs": 424232,
          "durationMs": 308143,
          "status": "completed"
        },
        {
          "name": "integration",
          "startMs": 424633,
          "endMs": 426563,
          "durationMs": 1931,
          "status": "completed"
        },
        {
          "name": "integration_verification",
          "startMs": 426688,
          "endMs": 530018,
          "durationMs": 103331,
          "status": "completed"
        },
        {
          "name": "judge",
          "startMs": 530564,
          "endMs": 568063,
          "durationMs": 37499,
          "status": "completed"
        },
        {
          "name": "publication",
          "startMs": 568253,
          "endMs": 571822,
          "durationMs": 3569,
          "status": "completed"
        }
      ],
      "totalMs": 572598
    },
    "evidence": [
      {
        "stage": "integration",
        "passed": true,
        "checks": [
          {
            "name": "Tablero",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 547,
            "tests": {
              "counts": {
                "tests": 18,
                "passed": 18,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 14
            }
          },
          {
            "name": "Retención",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 515,
            "tests": {
              "counts": {
                "tests": 5,
                "passed": 5,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 1,
              "baselinePassedTests": 0,
              "minNewPassedTests": 4
            }
          },
          {
            "name": "Cableado de retención",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 3706,
            "tests": {
              "counts": {
                "tests": 2,
                "passed": 2,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 1,
              "baselinePassedTests": 0,
              "minNewPassedTests": 2
            }
          },
          {
            "name": "Coordinación sin regresión",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 98562,
            "tests": {
              "counts": {
                "tests": 63,
                "passed": 63,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 63
            }
          }
        ]
      },
      {
        "stage": "publication",
        "passed": true,
        "checks": [
          {
            "name": "Tablero",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 547,
            "tests": {
              "counts": {
                "tests": 18,
                "passed": 18,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 14
            }
          },
          {
            "name": "Retención",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 515,
            "tests": {
              "counts": {
                "tests": 5,
                "passed": 5,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 1,
              "baselinePassedTests": 0,
              "minNewPassedTests": 4
            }
          },
          {
            "name": "Cableado de retención",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 3706,
            "tests": {
              "counts": {
                "tests": 2,
                "passed": 2,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 1,
              "baselinePassedTests": 0,
              "minNewPassedTests": 2
            }
          },
          {
            "name": "Coordinación sin regresión",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 98562,
            "tests": {
              "counts": {
                "tests": 63,
                "passed": 63,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 63
            }
          }
        ]
      }
    ],
    "reason": "Conjunto integrado y comprobado sobre el workspace final",
    "judge": {
      "passed": true,
      "model": "claude-code/sonnet",
      "items": [
        {
          "id": "goal",
          "text": "Retención de worktrees de corridas (quitar worktrees al cerrar, conservar parches) y sección «Sin cerrar» en phantom board. Regla aprobada por Carlos el 2026-12-04: al cerrar una corrida coordinada se quita siempre workspaces/integration;…"
        },
        {
          "id": "child:retention",
          "text": "Crear src/retention.mjs (ESM, solo node:*, mismo estilo que src/worktrees.mjs: git con hooksPath=/dev/null y sin GIT_DIR/GIT_WORK_TREE heredados) y test/retention.test.mjs (node:test, repos git temporales en tmpdir). Exportar: (1) TERMINAL…"
        },
        {
          "id": "child:board",
          "text": "En src/board.mjs añadir a board() result.unclosed (null si tasks es null): tareas con status blocked, ready o recovering cuya antigüedad (now - Date.parse(updatedAt ?? createdAt)) es al menos 1 día, respetando el filtro workspace igual que…"
        },
        {
          "id": "child:wiring",
          "text": "Usar src/retention.mjs (ya entregado). (a) src/coordination.mjs: justo antes de cada store.finish de executeCoordinated (éxito y catch), llamar retireRunWorktrees(directory, mode) con mode 'all' en éxito y, en el catch, 'all' solo si la ta…"
        },
        {
          "id": "req:1",
          "text": "Nunca se quita un worktree child-* de una card blocked, ready, recovering o running, ni ningún worktree de una corrida running/recovering"
        },
        {
          "id": "req:2",
          "text": "Antes de quitar cada worktree se escribe su .patch (cambios rastreados y sin rastrear) y no se borra ningún task.patch ni otro archivo de evidencia"
        },
        {
          "id": "req:3",
          "text": "La retención usa git worktree remove y git worktree prune contra el repositorio dueño, y un fallo de retención nunca cambia el estado final de la corrida (solo se registra un evento)"
        },
        {
          "id": "req:4",
          "text": "artifacts-prune --dry-run no modifica nada en disco"
        }
      ],
      "verdicts": [
        {
          "id": "goal",
          "status": "met",
          "evidence": "La regla está implementada en src/retention.mjs:55-58 (retentionPlan) y src/coordination.mjs:331 y 348-350. En el éxito se llama a retire('all'). En el catch se usa 'all' solo si TERMINAL_TASK incluye el estado de la tarea; si no, 'integration'. El parche se escribe antes de quitar (src/retention.mjs:33-35) y solo se tocan carpetas de workspaces/, así que t…"
        },
        {
          "id": "child:retention",
          "status": "met",
          "evidence": "src/retention.mjs exporta TERMINAL_TASK (línea 5), removeRunWorktree (19-45), retentionPlan (55-58), retireRunWorktrees (67-75) y pruneArtifacts (77-90). Git corre con hooksPath=/dev/null y sin GIT_DIR/GIT_WORK_TREE/GIT_COMMON_DIR/GIT_INDEX_FILE (líneas 8-11). Usa rev-parse --git-common-dir, `add -A` + `diff --cached --binary HEAD`, `worktree remove --force…"
        },
        {
          "id": "child:board",
          "status": "met",
          "evidence": "src/board.mjs añade result.unclosed, que es null sin tasks y se calcula sobre inScope, el mismo conjunto que classification. Tiene minDays, total, byStatus con count y maxDays, byProject ordenado desc y tasks ordenadas por days desc. La antigüedad usa updatedAt ?? createdAt con umbral de 1 día. El nombre de proyecto sale de commonDir (con el caso .git), lue…"
        },
        {
          "id": "child:wiring",
          "status": "met",
          "evidence": "(a) src/coordination.mjs:48-55 define retire, que envuelve en try/catch y emite worktree.retired {mode, removed, errors} o worktree.retention_failed {reason}. Se llama justo antes de store.finish en el éxito (línea 331) y en el catch (348-350), sin alterar estado ni razón. (b) bin/phantom.mjs añade el comando artifacts-prune con --dry-run y --json, store en…"
        },
        {
          "id": "req:1",
          "status": "met",
          "evidence": "retentionPlan devuelve 'none' si el run está running/recovering o si falta run o task (src/retention.mjs:55-57). Si la tarea no es terminal devuelve 'integration', y pruneArtifacts conserva entonces los child-* con reason 'task_open' (líneas 84-85). En coordination.mjs:348-350 una card bloqueada recibe solo 'integration'. test/retention-wiring.test.mjs (seg…"
        },
        {
          "id": "req:2",
          "status": "met",
          "evidence": "removeRunWorktree ejecuta `add -A` y `diff --cached --binary HEAD`, y escribe patchFile (src/retention.mjs:32-35) antes de `worktree remove`. Si falla algo antes de quitar, el worktree no se quita. Solo se eliminan carpetas de workspaces/, así que task.patch y la evidencia quedan intactos; test/retention-wiring.test.mjs:21 comprueba que task.patch sigue ahí…"
        },
        {
          "id": "req:3",
          "status": "met",
          "evidence": "src/retention.mjs:36-37 ejecuta `git --git-dir=<common> worktree remove --force` y luego `worktree prune`, con common sacado de rev-parse --git-common-dir. Los errores quedan en result.error. En src/coordination.mjs:48-55 retire está envuelto en try/catch, incluido el store.event de fallo, y retire se llama antes de store.finish sin tocar su estado ni su ra…"
        },
        {
          "id": "req:4",
          "status": "met",
          "evidence": "En pruneArtifacts, con dryRun solo se hace out.removed.push(worktree) y no se llama a removeRunWorktree (src/retention.mjs:86). El CLI abre el Store con readOnly: true (bin/phantom.mjs, rama artifacts-prune). test/retention.test.mjs comprueba que el worktree sigue existiendo tras el dry-run, y test/retention-wiring.test.mjs:38 comprueba que el listado de wo…"
        }
      ],
      "summary": "El artefacto cumple todos los ítems. La retención sigue la regla aprobada: integration siempre se quita y los child-* solo con la card terminal. Guarda el .patch antes de quitar, usa git worktree remove y prune contra el repo dueño, y los fallos solo emiten eventos. La sección «Sin cerrar» del board, el comando artifacts-prune, los tests y COORDINATION.md están completos, y los checks del controlador pasaron. No hay un test que fuerce un fallo de retención, aunque el código lo cubre con try/catch."
    },
    "result": {
      "changed": [
        "src/retention.mjs",
        "test/retention.test.mjs",
        "src/board.mjs",
        "test/board.test.mjs",
        "COORDINATION.md",
        "bin/phantom.mjs",
        "src/coordination.mjs",
        "test/coordination.test.mjs",
        "test/retention-wiring.test.mjs"
      ],
      "summary": "3 entregas integradas y verificadas.\nretention: Creé `src/retention.mjs` y `test/retention.test.mjs`, pero no ejecuté nada, así que los tests no se han probado. De los checks se encarga Phantom.\n\nAlgunas decisiones que tomé donde el contrato no era explícito:\n- **Patch vacío:** `removeRunWorktree` solo escribe el patch si el diff no está vacío. Si no hay cambios, `patch` queda en `null`.\n- **Fallo del diff:** si el diff o `git add` fallan en un worktree válido, no lo borra. Devuelve `error` y deja el worktree en disco para no perder cambios.\n- **Qué cuenta como worktree:** una carpeta cuenta como worktree git solo si su `--show-toplevel` coincide con ella. Así una carpeta suelta dentro de o…",
      "children": [
        {
          "key": "retention",
          "taskId": "task_06722b26-fa10-4c9a-8953-f949386e161d",
          "runId": "run_354a6c6d-436f-4496-b433-8b5e79bf0dc1"
        },
        {
          "key": "board",
          "taskId": "task_aa3f6317-9e6a-44e9-9010-b67642d38b27",
          "runId": "run_c0d36f03-63b1-4ff2-83dd-05a9ec2e9957"
        },
        {
          "key": "wiring",
          "taskId": "task_42e3d332-4fd6-4c54-9662-0ad1acad4264",
          "runId": "run_d360e0d9-b19b-44a1-9148-e18b8a48885f"
        }
      ]
    }
  },
  "children": [
    {
      "id": "task_06722b26-fa10-4c9a-8953-f949386e161d",
      "kind": "task",
      "status": "completed",
      "childKey": "retention",
      "parentTaskId": "task_cb61fd1f-ca28-4297-8701-fe895627c3c5",
      "contract": {
        "goal": "Crear src/retention.mjs (ESM, solo node:*, mismo estilo que src/worktrees.mjs: git con hooksPath=/dev/null y sin GIT_DIR/GIT_WORK_TREE heredados) y test/retention.test.mjs (node:test, repos git temporales en tmpdir). Exportar: (1) TERMINAL_TASK = ['completed','cancelled','superseded','expired']. (2) async removeRunWorktree(worktree, patchFile): si existe, escribe patchFile con el diff binario del…",
        "lane": "direct",
        "scope": [
          "src/retention.mjs",
          "test/retention.test.mjs"
        ],
        "checks": [
          {
            "name": "Retención",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/retention.test.mjs"
            ],
            "timeoutMs": 60000,
            "minPassedTests": 1,
            "minNewPassedTests": 4
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1500000,
          "maxTurns": 40,
          "maxTools": 120,
          "maxRepairs": 1,
          "maxTokens": 220000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:24:54.367Z",
      "updatedAt": "2026-12-04T06:25:33.392Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_354a6c6d-436f-4496-b433-8b5e79bf0dc1",
        "status": "completed",
        "startedAt": "2026-12-04T06:24:57.831Z",
        "endedAt": "2026-12-04T06:25:33.392Z",
        "turns": 3,
        "tools": 3,
        "tokensSpent": 18872,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 578,
              "durationMs": 578,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 662,
              "endMs": 1077,
              "durationMs": 416,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 663,
              "endMs": 1362,
              "durationMs": 699,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 1411,
              "endMs": 1411,
              "durationMs": 1,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 1427,
              "endMs": 34677,
              "durationMs": 33250,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 34686,
              "endMs": 35911,
              "durationMs": 1226,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 35912,
              "endMs": 35915,
              "durationMs": 4,
              "status": "completed"
            }
          ],
          "totalMs": 36137
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "Retención",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 739,
                "tests": {
                  "counts": {
                    "tests": 5,
                    "passed": 5,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 1,
                  "baselinePassedTests": 0,
                  "minNewPassedTests": 4
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "src/retention.mjs",
            "test/retention.test.mjs"
          ],
          "summary": "Creé `src/retention.mjs` y `test/retention.test.mjs`, pero no ejecuté nada, así que los tests no se han probado. De los checks se encarga Phantom.\n\nAlgunas decisiones que tomé donde el contrato no era explícito:\n- **Patch vacío:** `removeRunWorktree` solo escribe el patch si el diff no está vacío. Si no hay cambios, `patch` queda en `null`.\n- **Fallo del diff:** si el diff o `git add` fallan en un worktree válido, no lo borra. Devuelve `error` y deja el worktree en disco para no perder cambios.\n- **Qué cuenta como worktree:** una carpeta cuenta como worktree git solo si su `--show-toplevel` coincide con ella. Así una carpeta suelta dentro de otro repo se borra con `rm` y no se trata como pa…"
        }
      }
    },
    {
      "id": "task_aa3f6317-9e6a-44e9-9010-b67642d38b27",
      "kind": "task",
      "status": "completed",
      "childKey": "board",
      "parentTaskId": "task_cb61fd1f-ca28-4297-8701-fe895627c3c5",
      "contract": {
        "goal": "En src/board.mjs añadir a board() result.unclosed (null si tasks es null): tareas con status blocked, ready o recovering cuya antigüedad (now - Date.parse(updatedAt ?? createdAt)) es al menos 1 día, respetando el filtro workspace igual que result.classification. Forma: { minDays: 1, total, byStatus: { blocked|ready|recovering: { count, maxDays } }, byProject: { nombre: count } ordenado desc, task…",
        "lane": "direct",
        "scope": [
          "src/board.mjs",
          "test/board.test.mjs"
        ],
        "checks": [
          {
            "name": "Tablero",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/board.test.mjs"
            ],
            "timeoutMs": 60000,
            "minPassedTests": 14,
            "minNewPassedTests": 3
          }
        ],
        "dependencies": [],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 1200000,
          "maxTurns": 30,
          "maxTools": 80,
          "maxRepairs": 1,
          "maxTokens": 150000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:24:54.409Z",
      "updatedAt": "2026-12-04T06:25:32.754Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_c0d36f03-63b1-4ff2-83dd-05a9ec2e9957",
        "status": "completed",
        "startedAt": "2026-12-04T06:24:58.093Z",
        "endedAt": "2026-12-04T06:25:32.753Z",
        "turns": 4,
        "tools": 7,
        "tokensSpent": 27589,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 574,
              "durationMs": 574,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 735,
              "endMs": 1080,
              "durationMs": 345,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 735,
              "endMs": 1854,
              "durationMs": 1119,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 1909,
              "endMs": 1909,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 1924,
              "endMs": 33738,
              "durationMs": 31813,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 33745,
              "endMs": 35067,
              "durationMs": 1322,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 35067,
              "endMs": 35068,
              "durationMs": 1,
              "status": "completed"
            }
          ],
          "totalMs": 35228
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "Tablero",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 788,
                "tests": {
                  "counts": {
                    "tests": 18,
                    "passed": 18,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 14,
                  "baselinePassedTests": 14,
                  "minNewPassedTests": 3
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "src/board.mjs",
            "test/board.test.mjs"
          ],
          "summary": "Añadí `result.unclosed` en `board()` y la sección `# Sin cerrar` en `renderBoard`, justo tras `Objetivos`. También escribí 4 tests nuevos. No ejecuté los tests (no tengo shell), así que no sé si pasan.\n\n- **`days`:** es entero, redondeado hacia abajo (`Math.floor`). Una tarea con 1,9 días de antigüedad cuenta como 1.\n- **`byStatus`:** incluye siempre los tres estados, con `count: 0` y `maxDays: 0` si no hay ninguna.\n- **Fechas inválidas:** una tarea cuya fecha no se puede interpretar queda fuera de `unclosed`.\n- **Nombre de proyecto:** con la regla pedida, un `commonDir` como `/x/beta.git` da `x`, no `beta`. La regla del `.git` solo da un nombre útil con rutas del tipo `/x/alpha/.git`.\n- **…"
        }
      }
    },
    {
      "id": "task_42e3d332-4fd6-4c54-9662-0ad1acad4264",
      "kind": "task",
      "status": "completed",
      "childKey": "wiring",
      "parentTaskId": "task_cb61fd1f-ca28-4297-8701-fe895627c3c5",
      "contract": {
        "goal": "Usar src/retention.mjs (ya entregado). (a) src/coordination.mjs: justo antes de cada store.finish de executeCoordinated (éxito y catch), llamar retireRunWorktrees(directory, mode) con mode 'all' en éxito y, en el catch, 'all' solo si la tarea ya es terminal (TERMINAL_TASK) y si no 'integration'; envolver en try/catch, emitir store.event(taskId, run.id, 'worktree.retired', {mode, removed, errors})…",
        "lane": "direct",
        "scope": [
          "src/coordination.mjs",
          "bin/phantom.mjs",
          "test/retention-wiring.test.mjs",
          "test/coordination.test.mjs",
          "COORDINATION.md"
        ],
        "checks": [
          {
            "name": "Cableado de retención",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/retention-wiring.test.mjs"
            ],
            "timeoutMs": 180000,
            "minPassedTests": 1,
            "minNewPassedTests": 2
          },
          {
            "name": "Coordinación sin regresión",
            "kind": "acceptance",
            "argv": [
              "node",
              "--test",
              "test/coordination.test.mjs"
            ],
            "timeoutMs": 300000,
            "minPassedTests": 63
          }
        ],
        "dependencies": [
          "task_06722b26-fa10-4c9a-8953-f949386e161d"
        ],
        "model": "claude-code/sonnet",
        "budget": {
          "timeoutMs": 2400000,
          "maxTurns": 50,
          "maxTools": 150,
          "maxRepairs": 1,
          "maxTokens": 300000
        }
      },
      "contractRevision": 1,
      "createdAt": "2026-12-04T06:24:54.439Z",
      "updatedAt": "2026-12-04T06:30:02.292Z",
      "reason": "Aceptación declarada comprobada sobre el artefacto final",
      "run": {
        "id": "run_d360e0d9-b19b-44a1-9148-e18b8a48885f",
        "status": "completed",
        "startedAt": "2026-12-04T06:25:36.349Z",
        "endedAt": "2026-12-04T06:30:02.291Z",
        "turns": 15,
        "tools": 34,
        "tokensSpent": 56514,
        "timings": {
          "phases": [
            {
              "name": "preparation",
              "startMs": 0,
              "endMs": 271,
              "durationMs": 271,
              "status": "completed"
            },
            {
              "name": "engine_startup",
              "startMs": 311,
              "endMs": 502,
              "durationMs": 191,
              "status": "completed"
            },
            {
              "name": "preflight",
              "startMs": 311,
              "endMs": 98549,
              "durationMs": 98238,
              "status": "completed"
            },
            {
              "name": "session_attach",
              "startMs": 98581,
              "endMs": 98582,
              "durationMs": 0,
              "status": "completed"
            },
            {
              "name": "agent_round_0",
              "startMs": 98595,
              "endMs": 175329,
              "durationMs": 76735,
              "status": "completed"
            },
            {
              "name": "verification_0",
              "startMs": 175336,
              "endMs": 266099,
              "durationMs": 90763,
              "status": "completed"
            },
            {
              "name": "engine_shutdown",
              "startMs": 266100,
              "endMs": 266102,
              "durationMs": 2,
              "status": "completed"
            }
          ],
          "totalMs": 266210
        },
        "evidence": [
          {
            "passed": true,
            "checks": [
              {
                "name": "Cableado de retención",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 3262,
                "tests": {
                  "counts": {
                    "tests": 2,
                    "passed": 2,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 1,
                  "baselinePassedTests": 0,
                  "minNewPassedTests": 2
                }
              },
              {
                "name": "Coordinación sin regresión",
                "passed": true,
                "exitCode": 0,
                "error": null,
                "durationMs": 87159,
                "tests": {
                  "counts": {
                    "tests": 63,
                    "passed": 63,
                    "failed": 0,
                    "cancelled": 0,
                    "skipped": 0,
                    "todo": 0
                  },
                  "minPassedTests": 63
                }
              }
            ]
          }
        ],
        "reason": "Aceptación declarada comprobada sobre el artefacto final",
        "result": {
          "changed": [
            "COORDINATION.md",
            "bin/phantom.mjs",
            "src/coordination.mjs",
            "test/coordination.test.mjs",
            "test/retention-wiring.test.mjs"
          ],
          "summary": "Dejé hechos los cinco puntos del contrato, pero no ejecuté nada: no tengo shell. Los tests están sin probar y quedan para los checks de Phantom.\n\n- **`src/coordination.mjs`:** añadí un helper `retire(mode)` que llama a `retireRunWorktrees` y emite `worktree.retired` o `worktree.retention_failed`. Va justo antes de cada `store.finish`. En éxito usa `'all'`. En el catch usa `'all'` si la tarea ya es terminal y `'integration'` si no. Nunca altera el estado ni la razón del finish.\n- **`bin/phantom.mjs`:** añadí `artifacts-prune [--dry-run] [--json]` y su línea de ayuda junto a `expire`. Abre el store en solo lectura y llama a `pruneArtifacts`. Un run o tarea desconocidos devuelven `null`, así q…"
        }
      }
    }
  ]
};

/** Tarea directa «Doctrina de delegación» (task_72d446dd): dos rondas con juez entre medias. */
export const directTask: TaskRecord = {
  "id": "task_72d446dd-9e2e-4971-8d48-a898f44fd17d",
  "kind": "task",
  "status": "completed",
  "contract": {
    "goal": "Enseñar la doctrina de delegación y los deberes del orquestador en dos skills del toolkit, coherente con RISK_LANES.md (léelo: C1-C13, Estado de implementación). Edita SOLO texto de skills, manifiesto, el test de versión y RISK_LANES.md.\n\n1) toolkit/phantom/SKILL.md, sección «Efficient orchestration» (en inglés, como el resto del archivo; breve, viñetas). Añadir:\n(a) Tres formas de delegar y cuándo usar cada una: subagente (Agent/Task del cliente: vive dentro del mismo proceso de la sesión, devuelve un resumen, sin contrato ni verificación, muere con la terminal; para investigación de solo lectura o volumen mecánico corto); tarea (phantom create + run lanzado por el host: proceso aparte que arranca en frío un ejecutor con contrato de objetivo, scope exacto, checks, presupuesto y judge opcional; sobrevive a la terminal; coste ~1 min por ronda y ~7 min por hijo de card, así que solo cuando hace falta verificación controlada, paralelismo real o sobrevivir a la sesión); encargo (agent handoff a otra terminal, normalmente de otro proyecto o rama: recibe un brief, no amplía permisos, la otra sesión decide cómo verificar).\n(b) Todo visible, no todo delegado: trabajar inline es el default y delegar requiere una razón (RISK_LANES.md C11). Lo inline se ve por los hooks de la sesión; lo delegado se sigue por sus eventos, colgado de la sesión que lo lanzó.\n(c) Deberes del orquestador: seguir cada tarea que abre hasta cerrarla (phantom events ID --follow; al terminar, verificar el resultado; si queda blocked, leer task.next en phantom show ID y aplicar amend, revise, recover/verify o cancel con razón); no dejar tareas ready sin correr (correrlas, o cancelarlas o phantom expire --older-than Nd si ya no aplican); apagar los procesos, contenedores y servicios que lanzó.\n(d) Clasificar por riesgo: declarar classification {mode: research|exploration|defined, risk: low|medium|high, reasons, docs} en el contrato y usar phantom live --risk low|medium|high --reason para cambios ya hecho…",
    "lane": "direct",
    "scope": [
      "toolkit/phantom/SKILL.md",
      "toolkit/phantom-card.md",
      "toolkit/phantom-card.json",
      "test/workflow-skills.test.mjs",
      "RISK_LANES.md"
    ],
    "checks": [
      {
        "name": "Skills de flujo",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/workflow-skills.test.mjs"
        ],
        "timeoutMs": 120000,
        "minPassedTests": 2
      },
      {
        "name": "Instalación del toolkit",
        "kind": "acceptance",
        "argv": [
          "node",
          "--test",
          "test/installation.test.mjs"
        ],
        "timeoutMs": 120000,
        "minPassedTests": 9
      }
    ],
    "dependencies": [],
    "model": "claude-code/sonnet",
    "budget": {
      "timeoutMs": 1500000,
      "maxTurns": 40,
      "maxTools": 120,
      "maxRepairs": 2,
      "maxTokens": 400000
    },
    "classification": {
      "mode": "defined",
      "risk": "medium",
      "reasons": [
        "Cambia instrucciones que cargan todos los agentes que usan el toolkit",
        "Solo texto de skills, manifiesto y un test de versión; sin código de src/"
      ],
      "docs": [
        "RISK_LANES.md",
        "toolkit/phantom-card.md",
        "toolkit/phantom/SKILL.md"
      ]
    },
    "judge": {
      "requirements": [
        "toolkit/phantom/SKILL.md distingue subagente, tarea y encargo: dónde vive cada uno, qué contrato o verificación tiene, si sobrevive a la terminal y cuándo usarlo.",
        "Ambas skills dicen que trabajar inline es el default y que delegar requiere una razón; lo delegado se sigue por eventos (phantom events ID --follow).",
        "Los deberes del orquestador aparecen: seguir hasta cerrar, aplicar task.next (amend, revise, recover/verify o cancel) a lo blocked, no dejar tareas ready sin correr y apagar procesos y servicios lanzados.",
        "card.prepare («Plan y ruteo») pide declarar classification (mode, risk, reasons, docs), menciona phantom live --risk y el piso alto de judgeRequired, sin contradecir RISK_LANES.md.",
        "phantom-card.json está en 1.4.0, el test espera 1.4.0, y no se usan comandos ni campos inexistentes en phantom --help o en el contrato."
      ],
      "budget": {
        "timeoutMs": 180000,
        "maxTurns": 12,
        "maxTokens": 60000
      },
      "model": "claude-code/haiku"
    }
  },
  "contractRevision": 1,
  "createdAt": "2026-12-04T00:54:43.950Z",
  "updatedAt": "2026-12-04T00:56:59.652Z",
  "admissionWarnings": [
    "long_goal: el goal tiene 3632 caracteres (más de 1500); el judge puede no verificar entero un objetivo largo: pasa el detalle a judge.requirements o referencia archivos"
  ],
  "reason": "Aceptación declarada comprobada sobre el artefacto final",
  "baseline": [
    {
      "name": "Skills de flujo",
      "passed": true,
      "exitCode": 0,
      "error": null,
      "durationMs": 485,
      "tests": {
        "counts": {
          "tests": 2,
          "passed": 2,
          "failed": 0,
          "cancelled": 0,
          "skipped": 0,
          "todo": 0
        },
        "minPassedTests": 2
      }
    },
    {
      "name": "Instalación del toolkit",
      "passed": true,
      "exitCode": 0,
      "error": null,
      "durationMs": 278,
      "tests": {
        "counts": {
          "tests": 9,
          "passed": 9,
          "failed": 0,
          "cancelled": 0,
          "skipped": 0,
          "todo": 0
        },
        "minPassedTests": 9
      }
    }
  ],
  "run": {
    "id": "run_1dc5c599-d729-43ad-8ec3-549cb5c3e1a6",
    "status": "completed",
    "startedAt": "2026-12-04T00:54:50.421Z",
    "endedAt": "2026-12-04T00:56:59.651Z",
    "turns": 6,
    "tools": 13,
    "tokensSpent": 59411,
    "timings": {
      "phases": [
        {
          "name": "preparation",
          "startMs": 0,
          "endMs": 119,
          "durationMs": 119,
          "status": "completed"
        },
        {
          "name": "engine_startup",
          "startMs": 145,
          "endMs": 264,
          "durationMs": 119,
          "status": "completed"
        },
        {
          "name": "preflight",
          "startMs": 146,
          "endMs": 981,
          "durationMs": 835,
          "status": "completed"
        },
        {
          "name": "session_attach",
          "startMs": 990,
          "endMs": 990,
          "durationMs": 0,
          "status": "completed"
        },
        {
          "name": "agent_round_0",
          "startMs": 994,
          "endMs": 19172,
          "durationMs": 18177,
          "status": "completed"
        },
        {
          "name": "verification_0",
          "startMs": 19177,
          "endMs": 20005,
          "durationMs": 828,
          "status": "completed"
        },
        {
          "name": "judge",
          "startMs": 20063,
          "endMs": 67134,
          "durationMs": 47071,
          "status": "completed"
        },
        {
          "name": "agent_round_1",
          "startMs": 67196,
          "endMs": 84450,
          "durationMs": 17255,
          "status": "completed"
        },
        {
          "name": "verification_1",
          "startMs": 84454,
          "endMs": 85278,
          "durationMs": 824,
          "status": "completed"
        },
        {
          "name": "judge",
          "startMs": 85336,
          "endMs": 129192,
          "durationMs": 43856,
          "status": "completed"
        },
        {
          "name": "engine_shutdown",
          "startMs": 129271,
          "endMs": 129271,
          "durationMs": 1,
          "status": "completed"
        }
      ],
      "totalMs": 129343
    },
    "evidence": [
      {
        "passed": true,
        "checks": [
          {
            "name": "Skills de flujo",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 397,
            "tests": {
              "counts": {
                "tests": 2,
                "passed": 2,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 2
            }
          },
          {
            "name": "Instalación del toolkit",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 292,
            "tests": {
              "counts": {
                "tests": 9,
                "passed": 9,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 9
            }
          }
        ]
      },
      {
        "passed": true,
        "checks": [
          {
            "name": "Skills de flujo",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 390,
            "tests": {
              "counts": {
                "tests": 2,
                "passed": 2,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 2
            }
          },
          {
            "name": "Instalación del toolkit",
            "passed": true,
            "exitCode": 0,
            "error": null,
            "durationMs": 296,
            "tests": {
              "counts": {
                "tests": 9,
                "passed": 9,
                "failed": 0,
                "cancelled": 0,
                "skipped": 0,
                "todo": 0
              },
              "minPassedTests": 9
            }
          }
        ]
      }
    ],
    "reason": "Aceptación declarada comprobada sobre el artefacto final",
    "judge": {
      "passed": true,
      "model": "claude-code/haiku",
      "items": [
        {
          "id": "goal",
          "text": "Enseñar la doctrina de delegación y los deberes del orquestador en dos skills del toolkit, coherente con RISK_LANES.md (léelo: C1-C13, Estado de implementación). Edita SOLO texto de skills, manifiesto, el test de versión y RISK_LANES.md.…"
        },
        {
          "id": "req:1",
          "text": "toolkit/phantom/SKILL.md distingue subagente, tarea y encargo: dónde vive cada uno, qué contrato o verificación tiene, si sobrevive a la terminal y cuándo usarlo."
        },
        {
          "id": "req:2",
          "text": "Ambas skills dicen que trabajar inline es el default y que delegar requiere una razón; lo delegado se sigue por eventos (phantom events ID --follow)."
        },
        {
          "id": "req:3",
          "text": "Los deberes del orquestador aparecen: seguir hasta cerrar, aplicar task.next (amend, revise, recover/verify o cancel) a lo blocked, no dejar tareas ready sin correr y apagar procesos y servicios lanzados."
        },
        {
          "id": "req:4",
          "text": "card.prepare («Plan y ruteo») pide declarar classification (mode, risk, reasons, docs), menciona phantom live --risk y el piso alto de judgeRequired, sin contradecir RISK_LANES.md."
        },
        {
          "id": "req:5",
          "text": "phantom-card.json está en 1.4.0, el test espera 1.4.0, y no se usan comandos ni campos inexistentes en phantom --help o en el contrato."
        },
        {
          "id": "tests",
          "text": "Calidad de los tests del parche: verifican comportamiento observable y no textos completos de mensajes ni estructura interna; no hay aserciones debilitadas ni tests eliminados sin motivo."
        }
      ],
      "verdicts": [
        {
          "id": "goal",
          "status": "met",
          "evidence": "Los cambios están en los archivos permitidos (git status: RISK_LANES.md, test/workflow-skills.test.mjs, toolkit/phantom-card.json, toolkit/phantom-card.md, toolkit/phantom/SKILL.md). SKILL.md:56-82 añade las tres formas de delegar (subagente, tarea, handoff), el default inline con hooks y eventos, los deberes del orquestador y la clasificación por riesgo; l…"
        },
        {
          "id": "req:1",
          "status": "met",
          "evidence": "toolkit/phantom/SKILL.md:56-67 describe tres formas. Subagente (:57-59): vive en el proceso de la sesión, devuelve un resumen, sin contrato ni verificación, muere con la terminal, uso para lectura o volumen mecánico corto. Tarea (:60-64): phantom create + run lanzado por el host, proceso aparte con contrato (objetivo, scope, checks, budget, judge opcional),…"
        },
        {
          "id": "req:2",
          "status": "met",
          "evidence": "toolkit/phantom/SKILL.md:68-71: «working inline is the default and delegating needs a reason»; lo inline se ve por hooks y lo delegado se sigue por sus eventos. toolkit/phantom-card.md:62-63 dice «Inline por defecto; delegar requiere una razón». El seguimiento por eventos aparece en SKILL.md:73 (phantom events ID --follow) y en phantom-card.md:67-68. Esto e…"
        },
        {
          "id": "req:3",
          "status": "met",
          "evidence": "toolkit/phantom/SKILL.md:72-78: seguir cada tarea con phantom events ID --follow y verificar al terminar; si queda blocked, leer task.next en phantom show ID y aplicar amend, revise, recover/verify o cancel con razón; no dejar tareas ready sin correr (correrlas, cancelarlas o phantom expire --older-than Nd); apagar procesos, contenedores y servicios lanzado…"
        },
        {
          "id": "req:4",
          "status": "met",
          "evidence": "toolkit/phantom-card.md:56-61 pide classification con mode (research, exploration, defined), risk, reasons y docs; el piso alto por judgeRequired (:58-59) coincide con RISK_LANES.md:68 y el campo existe en src/contract.mjs:34-37. Menciona phantom live --risk low --reason T con la política (:59-60) y el cierre de exploración con phantom live --risk medium|hi…"
        },
        {
          "id": "req:5",
          "status": "met",
          "evidence": "toolkit/phantom-card.json:3 y test/workflow-skills.test.mjs:14 están en 1.4.0, y el diff no cambia nada más en el test. Los comandos usados aparecen en la ayuda de bin/phantom.mjs:47-70: live --risk/--reason, events ID --follow, expire --older-than Nd, amend, revise, cancel, recover y verify. phantom show aparece en src/next-step.mjs:11. Los campos de class…"
        },
        {
          "id": "tests",
          "status": "met",
          "evidence": "El único cambio en test/workflow-skills.test.mjs es la versión esperada (:14). No se eliminó ni debilitó ninguna aserción ni test, y el patch no añade tests nuevos. Las aserciones existentes (por ejemplo :46-53 sobre frontmatter y :65 sobre body frente a manifest.body) son preexistentes y no se modificaron."
        }
      ],
      "summary": "Los cinco requisitos y el ítem goal tienen evidencia concreta en el artefacto, con ruta y línea. Los checks del controlador (workflow-skills 2/2, installation 9/9) confirman que pasan, pero no acreditan calidad semántica. Puntos a revisar que no bloquean: (1) SKILL.md:80-81 y phantom-card.md:59-61 omiten --check, --require y --model, que exige live con --risk medium|high (bin/phantom.mjs:48, :504); (2) phantom-card.md:30-32 suaviza la regla previa de autorización para delegar en Phantom; (3) en SKILL.md el encargo se llama «Handoff» y en phantom-card.md «encargo», así que el término varía entre skills."
    },
    "result": {
      "changed": [
        "RISK_LANES.md",
        "test/workflow-skills.test.mjs",
        "toolkit/phantom-card.json",
        "toolkit/phantom-card.md",
        "toolkit/phantom/SKILL.md"
      ],
      "summary": "Reparé los dos puntos que señaló el judge. No ejecuté ningún check; los corre el controlador.\n\n- **Contradicción en `toolkit/phantom-card.md`:** la frase «delegar en Phantom requiere `coordinated`…» ahora dice que una tarea (`phantom create` + `run`) exige una razón, remitiendo a «Elige cómo delegar». `coordinated` queda solo para el plan de hijos.\n- **`agent handoff`:** no figura en `bin/phantom.mjs`, así que quité el literal en `toolkit/phantom-card.md` y en `toolkit/phantom/SKILL.md`. Ahora se describe como handoff del cliente a otra sesión, sin nombrar un comando de `phantom`."
    }
  },
  "children": []
};

/** Un hijo de la card bloqueada por sí solo: «cadena», que pasó en la segunda ronda. */
export const repairedChild: TaskRecord = blockedCard.children!.find((child) => child.childKey === "cadena")!;

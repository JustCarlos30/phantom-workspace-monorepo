/**
 * Datos reales congelados para Examples/Límites (solo lectura, 2026-12-04 hacia las 22:20 UTC).
 *
 * - Eventos: el diario del host (`workspace-events.json`, últimos 1000 eventos, del
 *   2026-12-02T06:49 al 2026-12-04T22:21; 131 sesiones y cards).
 * - Lienzo: `state.json` y `terminals.json` del host (títulos, ramas, cajas y dueños).
 * - Card bloqueada: los artefactos de `run_66af0c0e` del harness (`contract.json`, `baseline-checks.json`,
 *   `integration-checks.json`, `timings.json`).
 * - Entrega de avisos: `event-delivery.json` y el ADR 0009 (incidente, punto 2).
 * - Vistas zombis: medición del 2026-12-03 (`docs/INVENTARIO.md` §10).
 *
 * Sin rutas de home ni secretos: las rutas de los títulos se recortan a `~/…`. Los títulos, ids y números
 * son los que el host guardó, tal cual.
 */
import type { HostEvent } from './limits';

/** Ventana del diario que se congeló. */
export const WINDOW = {
  "from": "2026-12-02T06:49:10.515Z",
  "to": "2026-12-04T22:21:32.584Z",
  "events": 1000,
  "entities": 131
} as const;

/** Eventos con un id por título en esa ventana (§13 lo midió en 39 % el 2026-12-03). */
export const ID_TITLED = {
  "events": 370,
  "terminal": 234,
  "card": 136
} as const;

/**
 * «Te esperan» en su pico: lo que esperaba a la vez al final de la ventana (2026-12-04T22:21), con 20 s de
 * asiento. `closed`: la terminal ya no está en el lienzo o la card ya se cerró en el registro del host.
 * `goal`: el objetivo que el registro sí tenía cuando el evento llegó con un id por título.
 */
export const TE_ESPERAN_PEAK: HostEvent[] = [
  {
    "kind": "terminal",
    "entityId": "755dfc91-fd09-448f-8272-a268e8a70f94",
    "title": "755dfc91-fd09-448f-8272-a268e8a70f94",
    "at": "2026-12-02T14:13:47.254Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_db9e3744-a09f-49ca-8811-979bb029d503",
    "title": "Phantom Mobile: operar proyectos desde el celular (encargo de handoff 87e417d0 desde phantom-wor",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "phantom-mobile"
  },
  {
    "kind": "card",
    "entityId": "task_b85c5e2b-73ef-43f6-8658-8fc005550e37",
    "title": "task_b85c5e2b-73ef-43f6-8658-8fc005550e37",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "taller-videos",
    "goal": "Abre el portal Remotion Studio de ESTE worktree y déjalo encendido par"
  },
  {
    "kind": "card",
    "entityId": "task_de7debc9-ffdb-4fc0-8063-d2eb14ed47bc",
    "title": "task_de7debc9-ffdb-4fc0-8063-d2eb14ed47bc",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "taller-videos",
    "goal": "Alinear la skill cuestionar-guion del taller con la dirección de Carlo"
  },
  {
    "kind": "card",
    "entityId": "task_17dce277-b1d5-4141-93ab-18376b1b7a55",
    "title": "Tarjeta de seguimiento para una tarea de otro proyecto. Hoy PhantomRunCard (src/components/chat/",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "phantom-workspace"
  },
  {
    "kind": "terminal",
    "entityId": "26544e78-3df1-46c2-8258-db653777c218",
    "title": "26544e78-3df1-46c2-8258-db653777c218",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "ed383aa6-c1bd-41b0-98d2-5689bf56a102",
    "title": "ed383aa6-c1bd-41b0-98d2-5689bf56a102",
    "at": "2026-12-02T14:18:01.665Z",
    "alert": "stalled",
    "project": "phantom-mobile",
    "goal": "Terminal"
  },
  {
    "kind": "card",
    "entityId": "task_a3679966-3671-4745-acfa-54bd34cd3adc",
    "title": "task_a3679966-3671-4745-acfa-54bd34cd3adc",
    "at": "2026-12-02T14:37:42.324Z",
    "status": "failed",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos del sistema de diseño Phantom (repo nuevo, base en 0fe9fc1"
  },
  {
    "kind": "card",
    "entityId": "task_c9d86b38-3fd3-4b2b-9c39-b48082547c53",
    "title": "task_c9d86b38-3fd3-4b2b-9c39-b48082547c53",
    "at": "2026-12-02T14:41:09.073Z",
    "status": "failed",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos del sistema de diseño Phantom (repo nuevo, base en 0fe9fc1"
  },
  {
    "kind": "card",
    "entityId": "task_c4b7bc40-9c54-4cbf-89e1-54e2ea2890c7",
    "title": "task_c4b7bc40-9c54-4cbf-89e1-54e2ea2890c7",
    "at": "2026-12-02T14:46:04.643Z",
    "status": "failed",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos del sistema de diseño Phantom (repo nuevo, base en 0fe9fc1"
  },
  {
    "kind": "card",
    "entityId": "task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae",
    "title": "task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae",
    "at": "2026-12-02T14:53:31.709Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Base del nuevo sistema de diseño de Phantom Workspace, lista en Docker"
  },
  {
    "kind": "card",
    "entityId": "task_37638c1f-2c17-49d0-a117-63ab7572397b",
    "title": "task_37638c1f-2c17-49d0-a117-63ab7572397b",
    "at": "2026-12-02T14:59:31.712Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos del sistema de diseño Phantom (repo nuevo, base en 0fe9fc1"
  },
  {
    "kind": "card",
    "entityId": "task_48ddfe98-0c52-4a97-9599-fb85061f4c1a",
    "title": "task_48ddfe98-0c52-4a97-9599-fb85061f4c1a",
    "at": "2026-12-02T15:02:31.715Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos de color y tipografía del nuevo sistema de diseño de Phant"
  },
  {
    "kind": "card",
    "entityId": "task_a074309b-e12c-4fff-9615-ef09db4942f3",
    "title": "task_a074309b-e12c-4fff-9615-ef09db4942f3",
    "at": "2026-12-02T15:02:31.715Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Corregir los especímenes de Fundamentos (observado en capturas del bui"
  },
  {
    "kind": "card",
    "entityId": "task_e2f1530e-e962-4a44-898c-b2fc85e8e868",
    "title": "task_e2f1530e-e962-4a44-898c-b2fc85e8e868",
    "at": "2026-12-02T15:22:01.729Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Rehacer el color del sistema de diseño de Phantom Workspace. Carlos vi"
  },
  {
    "kind": "card",
    "entityId": "task_0ed02220-3147-4a52-86a5-a4661b2b99f0",
    "title": "task_0ed02220-3147-4a52-86a5-a4661b2b99f0",
    "at": "2026-12-02T15:22:01.729Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Corregir cuatro defectos observados en capturas de Fundamentos/Color ("
  },
  {
    "kind": "card",
    "entityId": "task_cdf47fa8-9854-45d9-b682-ce0bb3ecb2ad",
    "title": "task_cdf47fa8-9854-45d9-b682-ce0bb3ecb2ad",
    "at": "2026-12-02T15:25:22.479Z",
    "status": "failed",
    "project": "phantom_workspace_refactor",
    "goal": "Estandarizar el Canvas en el sistema de diseño (todo en el mismo Story"
  },
  {
    "kind": "card",
    "entityId": "task_0193fa03-c020-41fb-9893-e90f89b6840a",
    "title": "task_0193fa03-c020-41fb-9893-e90f89b6840a",
    "at": "2026-12-02T15:33:01.737Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Reorganizar el color del sistema de diseño de Phantom Workspace al mod"
  },
  {
    "kind": "card",
    "entityId": "task_90b8cf31-db64-4045-9d3a-c23620b0db77",
    "title": "task_90b8cf31-db64-4045-9d3a-c23620b0db77",
    "at": "2026-12-02T15:36:31.739Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "NO tienes shell: no ejecutes comandos; escribe archivos y el harness v"
  },
  {
    "kind": "card",
    "entityId": "task_2439c177-8cca-4e42-ac90-aa0c9dab1f15",
    "title": "task_2439c177-8cca-4e42-ac90-aa0c9dab1f15",
    "at": "2026-12-02T15:41:01.742Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Nueva dirección de color y material para el sistema de diseño de Phant"
  },
  {
    "kind": "card",
    "entityId": "task_d01742b5-640c-4938-9c9f-63b36ab87a13",
    "title": "task_d01742b5-640c-4938-9c9f-63b36ab87a13",
    "at": "2026-12-02T16:00:01.752Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "NO tienes shell: no ejecutes comandos; escribe archivos y el harness v"
  },
  {
    "kind": "card",
    "entityId": "task_f486be31-6b1d-4b6a-81bf-e161d8e002d9",
    "title": "task_f486be31-6b1d-4b6a-81bf-e161d8e002d9",
    "at": "2026-12-02T16:10:01.761Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Ordenar y pulir los Fundamentos del sistema de diseño de Phantom Works"
  },
  {
    "kind": "card",
    "entityId": "task_52c981e9-5d25-49f2-8b67-f01d47de3120",
    "title": "task_52c981e9-5d25-49f2-8b67-f01d47de3120",
    "at": "2026-12-02T16:10:01.761Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Añadir el «Contrato de uso» del color al sistema de diseño de Phantom "
  },
  {
    "kind": "card",
    "entityId": "task_19cdad34-8464-4e37-b13b-a13a4abafe48",
    "title": "task_19cdad34-8464-4e37-b13b-a13a4abafe48",
    "at": "2026-12-02T16:10:01.761Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Corregir defectos vistos en captura (1440px, oscuro) de Foundations/Co"
  },
  {
    "kind": "card",
    "entityId": "task_f6ff0ce3-abc3-4010-a12d-a8791f4e0773",
    "title": "task_f6ff0ce3-abc3-4010-a12d-a8791f4e0773",
    "at": "2026-12-02T16:38:01.800Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Fundamentos nuevos del sistema de diseño Phantom, aprobados por Carlos"
  },
  {
    "kind": "card",
    "entityId": "task_cafa6435-5dc0-47ef-aa22-65f72caf73c9",
    "title": "task_cafa6435-5dc0-47ef-aa22-65f72caf73c9",
    "at": "2026-12-02T17:01:31.818Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Alinear los fundamentos nuevos con la sección Color, pedido por Carlos"
  },
  {
    "kind": "card",
    "entityId": "task_cea6b872-499c-4680-ab80-266daddb889b",
    "title": "task_cea6b872-499c-4680-ab80-266daddb889b",
    "at": "2026-12-02T17:20:31.832Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Tercera ronda de fundamentos con el feedback de Carlos del 2026-12-02:"
  },
  {
    "kind": "card",
    "entityId": "task_9b7b46f8-babe-4d23-b849-617f412e12cb",
    "title": "Crea el archivo RISK_LANES.md en la raíz del repo con EXACTAMENTE el contenido que sigue entre l",
    "at": "2026-12-03T16:40:06.559Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_3a61de1e-073c-4d5d-9638-e7fa947a223d",
    "title": "Implementa la fila \"C4, C5, C9 clasificación y registro\" de la tabla Empate de RISK_LANES.md (lé",
    "at": "2026-12-03T19:21:36.729Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_e3b98b9e-e396-4681-88b4-c0f914f95666",
    "title": "Implementa la fila \"C5 riesgo bajo sin ceremonia\" de la tabla Empate de RISK_LANES.md (léelo; le",
    "at": "2026-12-03T19:21:36.729Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_28740a98-abcd-4fa0-b5c6-6ee6b1194e3f",
    "title": "Implementa la fila \"C10 bloqueos que guían\" de la tabla Empate de RISK_LANES.md (léelo; lee stor",
    "at": "2026-12-03T19:21:36.729Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_9dc720c5-c6fc-481a-b29e-21a800d5ef40",
    "title": "Implementa la fila \"C5 riesgo bajo sin ceremonia\" de la tabla Empate de RISK_LANES.md (léelo pri",
    "at": "2026-12-03T19:21:36.729Z",
    "alert": "unattended",
    "autonomy": "orchestrator",
    "project": "harness_engineer"
  },
  {
    "kind": "card",
    "entityId": "task_319de199-cbd1-4f4f-92e1-d91a48e861e7",
    "title": "Implementa la fila \"C6, C7 judge de calidad de tests\" de la tabla Empate de RISK_LANES.md (léelo",
    "at": "2026-12-03T19:38:06.770Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_8b1762dd-e6a4-4b17-90a4-6153f2b582c3",
    "title": "En test/affected-tests.test.mjs añade tests (node:test) que prueben que, con un check affected: ",
    "at": "2026-12-03T19:38:06.770Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_1ec32eed-c1bd-435c-a925-36a2c378a81c",
    "title": "Implementa la parte \"tests afectados\" de la fila C8 de la tabla Empate de RISK_LANES.md (léelo; ",
    "at": "2026-12-03T19:38:06.770Z",
    "alert": "unattended",
    "autonomy": "orchestrator",
    "project": "harness_engineer"
  },
  {
    "kind": "card",
    "entityId": "task_6d4f2172-35e6-4398-aadb-52705aebdd9a",
    "title": "Implementa la parte \"conjunto del padre una sola vez\" de la fila C8 de la tabla Empate de RISK_L",
    "at": "2026-12-03T20:00:36.947Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_4b8663c5-6d7e-4533-874a-c94f91c4ec23",
    "title": "Implementa la fila \"C4 cierre de exploración\" de la tabla Empate de RISK_LANES.md (léelo; lee sr",
    "at": "2026-12-03T20:00:36.947Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_cd3f848d-ddc3-4c7e-8240-2bf3e970daa4",
    "title": "Implementa la fila \"C12 feedback en vivo\" de la tabla Empate de RISK_LANES.md (léelo; lee src/ga",
    "at": "2026-12-03T20:00:36.947Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_4f7f2d3e-6a3a-49b0-bc0a-44ed2e90dab8",
    "title": "En RISK_LANES.md haz exactamente dos cambios y nada más. (1) Sustituye la línea que empieza por ",
    "at": "2026-12-03T20:00:36.947Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "c73abae3-72dc-470c-b100-54f1b806e0ad",
    "title": "c73abae3-72dc-470c-b100-54f1b806e0ad",
    "at": "2026-12-03T22:20:24.369Z",
    "status": "review",
    "project": "taller-videos",
    "goal": "Terminal"
  },
  {
    "kind": "terminal",
    "entityId": "7db4e9a3-34f3-45a1-bf43-b81e45848b95",
    "title": "Encargo task_72d446dd-9e2e-4971-8d48-a898f44fd17d: en cola · engine · process_2c440cbe-baaf-4175",
    "at": "2026-12-04T00:54:55.921Z",
    "status": "review",
    "project": "harness_engineer"
  },
  {
    "kind": "terminal",
    "entityId": "5132ca7f-c87b-4be4-930e-46d8c4b2b1f4",
    "title": "Encargo task_a31a1c8e-86fb-4a20-886e-51800d62ce7f: en cola · check process_4f63b150-d45f-4a92-a5",
    "at": "2026-12-04T00:57:16.410Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_b07194b8-ca82-4bc1-a555-0bbd9fcdd19c",
    "title": "Actualiza la skill skills/phantom-entorno/SKILL.md (en español, mismo tono breve) y sube skills/",
    "at": "2026-12-04T00:57:30.315Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_8f18e0e1-ec58-4191-aa18-8cb2686227b9",
    "title": "En host/agent-policy.mjs añade a POLICY_HINTS (antes de communication) la clave duties con exact",
    "at": "2026-12-04T00:57:46.502Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_a3694808-ec6f-4362-82b0-0ba54a094075",
    "title": "Crea la skill nueva skills/phantom-organizar para Titi, la organizadora de Phantom Workspace (la",
    "at": "2026-12-04T00:57:56.327Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_72d446dd-9e2e-4971-8d48-a898f44fd17d",
    "title": "Enseñar la doctrina de delegación y los deberes del orquestador en dos skills del toolkit, coher",
    "at": "2026-12-04T01:01:01.320Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_74883de3-e368-4bad-baa7-e5267d109e9b",
    "title": "task_74883de3-e368-4bad-baa7-e5267d109e9b",
    "at": "2026-12-04T01:01:01.320Z",
    "alert": "stalled",
    "project": "phantom-workspace",
    "goal": "Propagar como skills lo aprendido sobre previews, organización y deber"
  },
  {
    "kind": "card",
    "entityId": "task_a31a1c8e-86fb-4a20-886e-51800d62ce7f",
    "title": "Propagar como skills lo aprendido sobre previews, organización y deberes (encargo de phantom_wor",
    "at": "2026-12-04T01:02:31.321Z",
    "alert": "unattended",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "c3be2fcf-fab2-4fdb-94f8-f6deb6365d7d",
    "title": "Leyendo encargo de previews e inventario",
    "at": "2026-12-04T06:08:19.259Z",
    "status": "blocked",
    "project": "phantom-workspace"
  },
  {
    "kind": "terminal",
    "entityId": "40ea988e-72f5-4f90-8817-6923de9f3693",
    "title": "Encargo task_044df147-9e67-4533-b2bc-5bdcb2257881: en cola · check process_ff2272b6-e0fd-4294-b7",
    "at": "2026-12-04T06:10:28.567Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_93b25072-46c9-4a2b-b1e3-d97c410ac184",
    "title": "El renderer crea paneles de tipo 'review' (Revisión de video: src/App.jsx:72 y src/components/To",
    "at": "2026-12-04T06:11:00.427Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_df3bdab7-1526-4dab-9054-ced795fbc376",
    "title": "Las cinco zonas del lienzo (iris, mint, amber, rose, slate; ver ZONE_COLORS en src/components/Ca",
    "at": "2026-12-04T06:11:05.579Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_7e5a00b5-2c26-425c-9d2e-d6221c3c35a7",
    "title": "canvas arrange --by (scripts/canvas.mjs: groupKey ~línea 62, planArrange ~71, validación ~400, U",
    "at": "2026-12-04T06:11:22.172Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_e440135f-4d5c-4818-997b-d5f200d56694",
    "title": "terminal.agent.process.stop (host/server.mjs ~líneas 883-901) no comprueba el dueño: cualquier t",
    "at": "2026-12-04T06:12:21.478Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_044df147-9e67-4533-b2bc-5bdcb2257881",
    "title": "task_044df147-9e67-4533-b2bc-5bdcb2257881",
    "at": "2026-12-04T06:16:57.155Z",
    "alert": "unattended",
    "project": "phantom-workspace",
    "goal": "Arreglos sueltos de la app (encargo de phantom_workspace_refactor, pla"
  },
  {
    "kind": "terminal",
    "entityId": "af27c792-85f1-4ae9-a590-29fae8e59295",
    "title": "Encargo task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6: en cola · check process_6e71307c-1c7d-4766-bd",
    "at": "2026-12-04T06:20:41.038Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_aa3f6317-9e6a-44e9-9010-b67642d38b27",
    "title": "En src/board.mjs añadir a board() result.unclosed (null si tasks es null): tareas con status blo",
    "at": "2026-12-04T06:25:32.754Z",
    "status": "review",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_06722b26-fa10-4c9a-8953-f949386e161d",
    "title": "Crear src/retention.mjs (ESM, solo node:*, mismo estilo que src/worktrees.mjs: git con hooksPath",
    "at": "2026-12-04T06:25:33.393Z",
    "status": "review",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "cc1ed18b-20cc-42e5-ab70-0bf3f417c5be",
    "title": "Encargo task_cb61fd1f-ca28-4297-8701-fe895627c3c5: en cola · esperando arranque · 2 min",
    "at": "2026-12-04T06:25:55.938Z",
    "status": "review",
    "project": "harness_engineer"
  },
  {
    "kind": "card",
    "entityId": "task_255b8760-fbb2-4c19-a455-dde38f02c6d0",
    "title": "Hooks de Claude en el shim. scripts/agent-shims/claude (y su copia idéntica scripts/agent-shims/",
    "at": "2026-12-04T06:26:46.812Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_230a1e25-b193-4071-ad2f-65f491ba7299",
    "title": "Los subagentes y procesos de una terminal deben verse en su propia tarjeta, no solo en el tabler",
    "at": "2026-12-04T06:27:02.697Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_aa7f6d7e-bbbd-41b5-98dd-dabdcf55db93",
    "title": "Estados de sesión que faltan. Hoy src/hooks/session-state.mjs (sessionState) y src/hooks/sidebar",
    "at": "2026-12-04T06:27:23.861Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_8b70e554-ca5b-4a9e-ac9f-67079d2579e2",
    "title": "Título legible en los eventos del workspace, nunca un id. Hoy caen a un id: host/workspace-event",
    "at": "2026-12-04T06:28:28.982Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_4046e010-d919-4cf5-b7d5-3c9ccd322a7a",
    "title": "Huecos de la cadena de eventos en el host. (1) host/server.mjs reconcileDelivery (~444-461): un ",
    "at": "2026-12-04T06:29:08.017Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_42e3d332-4fd6-4c54-9662-0ad1acad4264",
    "title": "Usar src/retention.mjs (ya entregado). (a) src/coordination.mjs: justo antes de cada store.finis",
    "at": "2026-12-04T06:30:02.292Z",
    "status": "review",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_8b414f5a-606d-46d1-b85b-04300a457118",
    "title": "Reglas de avisos sin spam (renderer). Hoy: src/hooks/sessionAlerts.mjs sessionAlert (:5) avisa e",
    "at": "2026-12-04T06:30:32.126Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "150922a8-3922-40c1-9986-da70f7751045",
    "title": "150922a8-3922-40c1-9986-da70f7751045",
    "at": "2026-12-04T06:31:34.959Z",
    "status": "review",
    "project": "harness_engineer",
    "goal": "Terminal"
  },
  {
    "kind": "terminal",
    "entityId": "dc32317b-e16a-49bf-9b2c-8097827eb0d4",
    "title": "Integrada en main (a0096f7)",
    "at": "2026-12-04T06:32:21.059Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "card",
    "entityId": "task_cb61fd1f-ca28-4297-8701-fe895627c3c5",
    "title": "Retención de worktrees de corridas (quitar worktrees al cerrar, conservar parches) y sección «Si",
    "at": "2026-12-04T06:36:58.415Z",
    "alert": "unattended",
    "project": "harness_engineer",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_acc4ee51-f6a7-44bc-8f9a-b99ab0ead5a6",
    "title": "Cadena de sesiones y avisos (encargo de phantom_workspace_refactor, plan del inventario aprobado",
    "at": "2026-12-04T06:41:28.451Z",
    "alert": "unattended",
    "autonomy": "human",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_ccd4c5ee-d174-45f3-81ac-57acfba9d3ca",
    "title": "task_ccd4c5ee-d174-45f3-81ac-57acfba9d3ca",
    "at": "2026-12-04T06:42:58.452Z",
    "alert": "unattended",
    "project": "phantom_workspace_refactor",
    "goal": "Añadir a compose.yaml un servicio `vista` entre `storybook` y `preview"
  },
  {
    "kind": "terminal",
    "entityId": "e7c782b4-9412-4962-a5cf-9c55e885022f",
    "title": "Rama lista para revisión: avisos por notice y tres arreglos",
    "at": "2026-12-04T14:46:11.297Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "9d5ee233-871f-42d6-bdd5-6243e6543db5",
    "title": "Encargo task_bfaec9f5-44dd-481e-9367-1910be408101: en cola · esperando arranque · 1 min",
    "at": "2026-12-04T14:56:36.058Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_af8beeb8-f33f-4870-800b-eeedcfb15c8b",
    "title": "Base compartida para adjuntar imágenes a sesiones. (a) host/attachments.mjs NUEVO: exporta handl",
    "at": "2026-12-04T15:02:58.952Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_3eb4497e-11b8-4859-a012-905f59bac4e2",
    "title": "Pegar imágenes en terminales usando src/hooks/attachments.mjs (ya creado por el hijo base: image",
    "at": "2026-12-04T15:05:00.009Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_b386a46c-bd86-4fbe-b529-09a0970dc5f9",
    "title": "Adjuntar imágenes en los campos de chat usando src/hooks/attachments.mjs (ya creado por el hijo ",
    "at": "2026-12-04T15:06:38.256Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_bfaec9f5-44dd-481e-9367-1910be408101",
    "title": "Pegar imágenes en el chat, la terminal y las sesiones (encargo de la organizadora, docs/INVENTAR",
    "at": "2026-12-04T15:16:12.324Z",
    "alert": "unattended",
    "autonomy": "human",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_f6086afd-44c3-41f8-809b-7103e5aca542",
    "title": "Hacer determinista, sin debilitarla, la prueba «concurrent panels serialize CLI calls and a fail",
    "at": "2026-12-04T17:06:12.787Z",
    "alert": "unattended",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "terminal",
    "entityId": "28b08531-0b79-4bce-aebc-912b45e448a5",
    "title": "Listo para revisión: 0/40 fallos, npm test 3/3 en verde, submit hecho",
    "at": "2026-12-04T17:15:43.474Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "terminal",
    "entityId": "4d1c94f3-8b7c-49de-b01f-d14df18202fc",
    "title": "Phantom Workspace 2: clon creado, fases 5 y 6 encargadas. Falta que Carlos agregue la carpeta co",
    "at": "2026-12-04T21:38:57.658Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "be20120e-ac0f-4d3b-ab68-1a3fd4f3524e",
    "title": "Encargo task_06c35eec-0b6a-4540-8f7b-a769b67bc220: en cola · check process_9734e680-b7b8-445f-86",
    "at": "2026-12-04T21:42:04.626Z",
    "status": "review",
    "project": "harness_engineer"
  },
  {
    "kind": "card",
    "entityId": "task_06c35eec-0b6a-4540-8f7b-a769b67bc220",
    "title": "Verificación: reintentar antes de bloquear (fase 5, plan Phantom Workspace 2). Hoy un check que ",
    "at": "2026-12-04T21:48:22.155Z",
    "alert": "unattended",
    "autonomy": "orchestrator",
    "project": "harness_engineer"
  },
  {
    "kind": "terminal",
    "entityId": "29a1f504-28b8-4115-a389-72fe04fa11c5",
    "title": "Encargo task_b68635e7-4f63-4f32-befc-9ffff0936110: en cola · check process_8651fc18-9f0d-4bcc-bb",
    "at": "2026-12-04T22:15:07.737Z",
    "status": "review",
    "project": "phantom-workspace"
  },
  {
    "kind": "card",
    "entityId": "task_e6f0328b-59ac-43f5-9b40-0d4aa28b86ca",
    "title": "Aislar npm test del entorno de la terminal y del home. Crea test/isolate-env.mjs (módulo ESM sin",
    "at": "2026-12-04T22:16:49.134Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_3cdb699a-c516-48d4-8c4f-56c94db9aabb",
    "title": "Quitar carreras bajo carga en test/handoff.test.mjs y el estado compartido de test/todos.test.mj",
    "at": "2026-12-04T22:17:44.206Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_2ca16224-f427-4fec-90b5-eb56d624a844",
    "title": "test/composer-ux.test.mjs es el polo largo de npm test: 37,5 s aislado, 55-70 s con la suite en ",
    "at": "2026-12-04T22:18:04.920Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_87f432d1-6e07-4047-952e-4d92eff65e1b",
    "title": "test/chats.test.mjs es el tercer polo largo: 43 pruebas, 42,7 s aislado, 45 s en suite (las lent",
    "at": "2026-12-04T22:18:13.533Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_a7a7d5e9-bbb7-4720-802b-1c9d82ce4d04",
    "title": "Recortar los polos largos de interfaz: test/orchestrator-hub-ui.test.mjs (40 pruebas, 29 s aisla",
    "at": "2026-12-04T22:18:53.108Z",
    "status": "review",
    "project": "phantom-workspace",
    "closed": true
  },
  {
    "kind": "card",
    "entityId": "task_b68635e7-4f63-4f32-befc-9ffff0936110",
    "title": "task_b68635e7-4f63-4f32-befc-9ffff0936110",
    "at": "2026-12-04T22:20:32.619Z",
    "status": "failed",
    "autonomy": "human",
    "project": "phantom-workspace",
    "goal": "`npm test` completo en ≤ 90 s con tres corridas seguidas en verde, sin"
  },
  {
    "kind": "terminal",
    "entityId": "b5326801-9efc-4e7d-bb7a-810b6d94d2b0",
    "title": "Cards: la base ya fallaba y el aviso quedó sin enviar; ADR 0009 y 5 encargos en marcha",
    "at": "2026-12-04T22:21:32.584Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  }
];

/** Una sesión de este repo en 7 min: cada fin de turno es un `review` y cada mensaje, un `working`. */
export const FLAPS: HostEvent[] = [
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:17:21.978Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:17:22.274Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:18:09.575Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:18:10.754Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:19:10.954Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:19:17.411Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:19:26.092Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:19:33.169Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:20:02.790Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:20:02.862Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:21:03.250Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "title": "8a588e2d-25a5-4166-b49f-13ccb3d15efa",
    "at": "2026-12-02T18:21:19.392Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  }
];

/** Todo lo que emitió una sesión de este repo entre las 14:17 y las 15:03 (tres bloqueos en 9 min). */
export const REPEAT: HostEvent[] = [
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:17:38.291Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:17:55.481Z",
    "status": "blocked",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:18:40.594Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:20:27.185Z",
    "status": "blocked",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:22:44.527Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:23:06.613Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:23:42.653Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:23:51.982Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "at": "2026-12-02T14:24:49.488Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae: en cola · esperando arranque · 1 min",
    "at": "2026-12-02T14:26:00.664Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae: reparación 1 · engine · process_3066e17b-0ccf",
    "at": "2026-12-02T14:26:22.239Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae: reparación 1 · engine · process_3066e17b-0ccf",
    "at": "2026-12-02T14:26:29.974Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae: reparación 1 · engine · process_3066e17b-0ccf",
    "at": "2026-12-02T14:26:30.072Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae: checks · check process_752d2adb-39b4-4687-b4d",
    "at": "2026-12-02T14:26:48.036Z",
    "status": "blocked",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:31:04.920Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:31:13.653Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:31:18.763Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:31:37.087Z",
    "status": "blocked",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:32:13.194Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:34:07.837Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_e7b9e31b-23e2-4cf1-98a7-5652562e21ae terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:35:31.113Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_a3679966-3671-4745-acfa-54bd34cd3adc sin completar: workspace_changed: la base o en",
    "at": "2026-12-02T14:37:44.733Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_a3679966-3671-4745-acfa-54bd34cd3adc sin completar: workspace_changed: la base o en",
    "at": "2026-12-02T14:37:46.334Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_a3679966-3671-4745-acfa-54bd34cd3adc sin completar: workspace_changed: la base o en",
    "at": "2026-12-02T14:38:12.248Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_a3679966-3671-4745-acfa-54bd34cd3adc sin completar: workspace_changed: la base o en",
    "at": "2026-12-02T14:40:35.008Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_c9d86b38-3fd3-4b2b-9c39-b48082547c53 en curso",
    "at": "2026-12-02T14:40:56.854Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_c9d86b38-3fd3-4b2b-9c39-b48082547c53 sin completar: Hijo platform: No hay un cambio",
    "at": "2026-12-02T14:41:10.539Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_c4b7bc40-9c54-4cbf-89e1-54e2ea2890c7: en cola · check process_69d29657-e679-42e9-8f",
    "at": "2026-12-02T14:42:34.180Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_c4b7bc40-9c54-4cbf-89e1-54e2ea2890c7 sin completar: Hijo platform: Verificación fal",
    "at": "2026-12-02T14:46:07.657Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_37638c1f-2c17-49d0-a117-63ab7572397b: en cola · esperando arranque · 1 min",
    "at": "2026-12-02T14:49:13.685Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_37638c1f-2c17-49d0-a117-63ab7572397b terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:54:17.886Z",
    "status": "working",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_37638c1f-2c17-49d0-a117-63ab7572397b terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T14:59:31.712Z",
    "alert": "stalled",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_37638c1f-2c17-49d0-a117-63ab7572397b terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T15:00:27.453Z",
    "status": "review",
    "project": "phantom_workspace_refactor"
  },
  {
    "kind": "terminal",
    "entityId": "7c137eab-38eb-470d-bc7c-d6421580d036",
    "title": "Encargo task_37638c1f-2c17-49d0-a117-63ab7572397b terminado: verifica que funciona de verdad y s",
    "at": "2026-12-02T15:03:25.952Z",
    "status": "idle",
    "project": "phantom_workspace_refactor"
  }
];

/** Las terminales del lienzo en los 15 proyectos: título, rama y estado del proceso. */
export const CANVAS_SESSIONS = [
  {
    "project": "phantom-workspace",
    "title": "Encargo: Skills: entorno, organizadora y deberes de las terminales",
    "branch": "phantom/terminal-5132ca7f-c87b-4be4-930e-46d8c4b2b1f4",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Cadena de sesiones y avisos",
    "branch": "phantom/terminal-af27c792-85f1-4ae9-a590-29fae8e59295",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Previews: un Docker por proyecto y una vista por sesión",
    "branch": "phantom/terminal-c3be2fcf-fab2-4fdb-94f8-f6deb6365d7d",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Arreglos sueltos: zonas, review, arrange y dueño de procesos",
    "branch": "phantom/terminal-40ea988e-72f5-4f90-8817-6923de9f3693",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Pegar imágenes en el chat, la terminal y las sesiones",
    "branch": "phantom/terminal-9d5ee233-871f-42d6-bdd5-6243e6543db5",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Prueba inestable: revisión de video",
    "branch": "phantom/terminal-28b08531-0b79-4bce-aebc-912b45e448a5",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: npm test en 90 s, sin debilitar pruebas",
    "branch": "phantom/terminal-29a1f504-28b8-4115-a389-72fe04fa11c5",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Proceso: bash -c 'cd ~/…",
    "branch": "",
    "process": "running"
  },
  {
    "project": "phantom-workspace",
    "title": "Encargo: Avisos que no despiertan a la sesión",
    "branch": "phantom/terminal-584644cd-0ea8-4152-966b-64a3e04b42ae",
    "process": "running"
  },
  {
    "project": "harness_engineer",
    "title": "Encargo: Corregir fallos del ledger del harness",
    "branch": "phantom/terminal-bdbd2bd8-fd72-4742-b815-ddc38f635566",
    "process": "lost"
  },
  {
    "project": "harness_engineer",
    "title": "Encargo: Cerrar fallos harness sin Claude",
    "branch": "phantom/terminal-c2ddc7d9-2850-491d-b7f7-c706c4af0dbf",
    "process": "lost"
  },
  {
    "project": "harness_engineer",
    "title": "Encargo: Skill: doctrina de delegación y deberes del orquestador",
    "branch": "phantom/terminal-7db4e9a3-34f3-45a1-bf43-b81e45848b95",
    "process": "running"
  },
  {
    "project": "harness_engineer",
    "title": "Encargo: Retención de worktrees de corridas y «Sin cerrar» en el tablero",
    "branch": "phantom/terminal-cc1ed18b-20cc-42e5-ab70-0bf3f417c5be",
    "process": "running"
  },
  {
    "project": "harness_engineer",
    "title": "Terminal",
    "branch": "phantom/terminal-150922a8-3922-40c1-9986-da70f7751045",
    "process": "running"
  },
  {
    "project": "harness_engineer",
    "title": "Encargo: Verificación: reintentar antes de bloquear",
    "branch": "phantom/terminal-be20120e-ac0f-4d3b-ab68-1a3fd4f3524e",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: Phantom run homologación identidad",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: Phantom run homologación identidad",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: Phantom run motion v0.2",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: Phantom run gestos",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: Studio formato-gestos",
    "branch": "",
    "process": "lost"
  },
  {
    "project": "taller-videos",
    "title": "Terminal",
    "branch": "phantom/terminal-e987a50e-13a7-4105-867e-ce458574248e",
    "process": "lost"
  },
  {
    "project": "taller-videos",
    "title": "Terminal",
    "branch": "phantom/terminal-c73abae3-72dc-470c-b100-54f1b806e0ad",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "taller-videos",
    "title": "Proceso: cd ~/… && npm run video",
    "branch": "",
    "process": "running"
  },
  {
    "project": "phantom-mobile",
    "title": "Encargo: Paridad móvil y vínculo seguro",
    "branch": "phantom/terminal-d18ca4bc-a5e9-48ee-8ebd-8be595a893b3",
    "process": "lost"
  },
  {
    "project": "phantom-mobile",
    "title": "Encargo: Selector de proyectos y permisos",
    "branch": "phantom/terminal-373a4965-9db9-45f6-b69c-d1929b98a124",
    "process": "lost"
  },
  {
    "project": "phantom-mobile",
    "title": "Encargo: Astra · cierre integral Mobile",
    "branch": "phantom/terminal-5f6de83e-4162-4e05-ac89-0ce75a3b2bc0",
    "process": "lost"
  },
  {
    "project": "phantom-mobile",
    "title": "Terminal",
    "branch": "phantom/terminal-eff76bba-30f3-4c1a-bbe4-95d0429c5ad3",
    "process": "lost"
  },
  {
    "project": "phantom-mobile",
    "title": "Terminal",
    "branch": "phantom/terminal-ed383aa6-c1bd-41b0-98d2-5689bf56a102",
    "process": "lost"
  },
  {
    "project": "finanzas",
    "title": "Crear una app web local (sin dependencias npm, Node >= 24, ESM) para llevar el…",
    "branch": "",
    "process": "lost"
  },
  {
    "project": "career-plan",
    "title": "Base de conocimiento y plan personal de carrera sostenible para Carlos, revisió…",
    "branch": "",
    "process": "lost"
  },
  {
    "project": "Ya_Cayo",
    "title": "Terminal",
    "branch": "phantom/terminal-57d8b91e-ad93-4609-bb42-13ab8ead355e",
    "process": "exited"
  },
  {
    "project": "Lg-WebOS-REA",
    "title": "Terminal",
    "branch": "",
    "process": "lost"
  },
  {
    "project": "artx",
    "title": "Terminal",
    "branch": "phantom/terminal-3bcadd1a-6f5e-4eee-bb80-97cbc695cceb",
    "process": "lost"
  },
  {
    "project": "artx",
    "title": "Proceso: docker compose up -d --build",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Proceso: Storybook revisión visor (6066)",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Organizadora · plan del inventario",
    "branch": "phantom/terminal-4d1c94f3-8b7c-49de-b01f-d14df18202fc",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Proceso: Prueba: proxy *.localhost (6100)",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Proceso: Prueba: proxy *.localhost (6100)",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Proceso: Prueba: proxy *.localhost (6100)",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Proceso: Prueba: Storybook de esta rama (6046)",
    "branch": "",
    "process": "exited"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Titi organiza: ADR, estados y autonomía",
    "branch": "phantom/terminal-dc32317b-e16a-49bf-9b2c-8097827eb0d4",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Titi organiza: avisos por notice y tres arreglos",
    "branch": "phantom/terminal-e7c782b4-9412-4962-a5cf-9c55e885022f",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Terminal",
    "branch": "phantom/terminal-b5326801-9efc-4e7d-bb7a-810b6d94d2b0",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Límites con datos reales",
    "branch": "phantom/terminal-f59cda15-5c55-463f-9230-be48264d938e",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Ficha de tarea",
    "branch": "phantom/terminal-d23e914e-00ed-467c-a5af-61deabb6ab15",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Contexto: memoria y skills por proyecto",
    "branch": "phantom/terminal-fe49ab3b-7748-43f5-b35f-729b444e40e4",
    "process": "running"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Encargo: Contexto de la sesión y Preguntar",
    "branch": "phantom/terminal-be8e7020-9594-4c17-bffe-0cc169b368e9",
    "process": "running"
  }
] as const;

/** Las zonas de `taller-videos`, con sus cajas reales en el plano. */
export const TALLER_ZONES = [
  {
    "id": "cfb416d6-706c-4e52-b36f-5bc0fcf74afc",
    "title": "01 · Challenge actual · Mesa",
    "x": 0,
    "y": 26,
    "width": 2370,
    "height": 1028,
    "tone": "mint"
  },
  {
    "id": "a06aff59-b769-4b37-97aa-f1a97a9c7526",
    "title": "02 · Identidad · Color, tipografía e iconos",
    "x": 2600,
    "y": 26,
    "width": 2370,
    "height": 1001,
    "tone": "mint"
  },
  {
    "id": "46268d57-ebe7-494c-ae83-dde759ecc656",
    "title": "03 · Formato vertical · Composición y lectura",
    "x": 0,
    "y": 1325,
    "width": 2370,
    "height": 1445,
    "tone": "iris"
  },
  {
    "id": "f4a8fab7-b852-4731-abb3-a09fefec7311",
    "title": "04 · Framework · Componentes y primeras pruebas",
    "x": 2600,
    "y": 1325,
    "width": 2370,
    "height": 1449,
    "tone": "iris"
  },
  {
    "id": "4e2b8381-3855-44cb-8d64-0a145d44ffd7",
    "title": "05 · Referencias y estudios · Datos y jerarquía",
    "x": 0,
    "y": 3045,
    "width": 2370,
    "height": 3054,
    "tone": "amber"
  },
  {
    "id": "49c1f750-7a58-4193-af90-25eecba238d4",
    "title": "06 · Referencias y estudios · Objetos, materia y espacio",
    "x": 2600,
    "y": 3045,
    "width": 2370,
    "height": 2049,
    "tone": "amber"
  },
  {
    "id": "57722533-db84-4caa-899a-fa42f55485d4",
    "title": "07 · Referencias y estudios · Cámara y narrativa",
    "x": 0,
    "y": 6370,
    "width": 2370,
    "height": 2049,
    "tone": "amber"
  },
  {
    "id": "43de665e-d82a-433e-9bd4-91f570af3cd6",
    "title": "09 · Archivo · Exploraciones y versiones previas",
    "x": 0,
    "y": 9779,
    "width": 2370,
    "height": 2736,
    "tone": "slate"
  },
  {
    "id": "1681e624-dbf4-4c7b-84a7-71eeb50422c8",
    "title": "10 · Producción · Vista general y herramientas",
    "x": 2600,
    "y": 9779,
    "width": 2370,
    "height": 1422,
    "tone": "slate"
  },
  {
    "id": "20b6c109-eb73-4acc-bd83-95ceea1db4ad",
    "title": "08 A · Research · Criterio y técnicas",
    "x": 0,
    "y": 0,
    "width": 2370,
    "height": 3138,
    "tone": "slate"
  },
  {
    "id": "41db4c60-cecc-4c73-9a05-68c611648018",
    "title": "08 B · Research · Repos de animación",
    "x": 2600,
    "y": 6370,
    "width": 1190,
    "height": 492,
    "tone": "slate"
  },
  {
    "id": "bb3b5610-df81-494a-9063-fe4fb2d6308e",
    "title": "11 · Transiciones · Entrar, conectar, transformar",
    "x": 5200,
    "y": 26,
    "width": 2890,
    "height": 1914,
    "tone": "mint"
  },
  {
    "id": "ed732e01-5775-4cfa-a6cd-527c641faf54",
    "title": "11 v2 · Transiciones revisadas (2026-11-18)",
    "x": 8500,
    "y": 26,
    "width": 2890,
    "height": 1914,
    "tone": "mint"
  },
  {
    "id": "2138e52b-568b-4432-abe0-d084ada49283",
    "title": "12 · Formato · Gestos y transiciones",
    "x": 5450,
    "y": 9750,
    "width": 2880,
    "height": 1520,
    "tone": "amber"
  },
  {
    "id": "aba18db7-b073-4503-95d1-6025e3160eda",
    "title": "13 · Prueba de acabado v0.3 · Antes | Después",
    "x": 9800,
    "y": 9750,
    "width": 2320,
    "height": 1520,
    "tone": "rose"
  },
  {
    "id": "580efcc5-899f-4a21-97e3-f6ee6fa87784",
    "title": "12 · Formato v0.3 · Gestos y transiciones",
    "x": 5450,
    "y": 9750,
    "width": 2880,
    "height": 1520,
    "tone": "amber"
  },
  {
    "id": "7eec9d45-b6c1-43a6-b010-6b6a08186783",
    "title": "Refs A · Sala oscura: datos con luz y neón",
    "x": 5450,
    "y": 11436,
    "width": 1160,
    "height": 1314,
    "tone": "slate"
  },
  {
    "id": "86587a7d-2b30-4c55-b187-a2a918948f39",
    "title": "Refs B · Papel claro: tarjetas y profundidad",
    "x": 6710,
    "y": 11436,
    "width": 1160,
    "height": 866,
    "tone": "amber"
  },
  {
    "id": "a55c1ce2-28f7-44d8-88fb-0997054dc18c",
    "title": "Refs C · Personajes y mundo",
    "x": 7970,
    "y": 11436,
    "width": 2280,
    "height": 1044,
    "tone": "rose"
  },
  {
    "id": "54b85b23-11d5-4f25-81e4-682727dc8453",
    "title": "14 · Playground faceless · Tres salas",
    "x": 9800,
    "y": 9750,
    "width": 2400,
    "height": 1602,
    "tone": "mint"
  }
] as const;

/** Navegadores cuyo `agentTerminal` ya no existe en el lienzo. */
export const ORPHAN_BROWSERS = [
  {
    "project": "phantom-workspace",
    "title": "Entorno: hierarchy-proposal",
    "url": "http://127.0.0.1:32768/",
    "hidden": true,
    "owner": "23275898-7d22-49ce-a6fa-ab2296107d56"
  },
  {
    "project": "taller-videos",
    "title": "Preview · prueba-identidad-01",
    "url": "http://127.0.0.1:3100/PruebaIdentidad01",
    "hidden": true,
    "owner": "9a544a48-12c5-440d-a82f-562c23cf2474"
  },
  {
    "project": "taller-videos",
    "title": "Preview · estudio-referencias-01",
    "url": "http://127.0.0.1:3101/MesaChallenge",
    "hidden": true,
    "owner": "9a544a48-12c5-440d-a82f-562c23cf2474"
  },
  {
    "project": "taller-videos",
    "title": "Preview · playground-studio",
    "url": "http://127.0.0.1:3119/Playground",
    "hidden": true,
    "owner": "ba46a3e6-ff79-45b7-bebd-2a1437745151"
  },
  {
    "project": "career-plan",
    "title": "Entorno: mapa30",
    "url": "http://127.0.0.1:4173/#simulador",
    "hidden": false,
    "owner": "5e21bdea-6b21-46bc-869b-463de687590e"
  },
  {
    "project": "career-plan",
    "title": "Preview · mapa30",
    "url": "http://127.0.0.1:4173/?v=story1#presentacion",
    "hidden": false,
    "owner": "ca5df718-6e57-457c-a396-e97d32dabc89"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Vista · 5864b937 (visor, ya integrada)",
    "url": "http://visor.refactor.localhost:6100/",
    "hidden": true,
    "owner": "94f5ecbd-80c1-4f7b-a634-dd8f5c0f2442"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Vista · 8a588e2d (cerrada: su worktree ya no tenía archivos)",
    "url": "http://localhost:6006/?path=/story/examples-mesa--default",
    "hidden": true,
    "owner": "94f5ecbd-80c1-4f7b-a634-dd8f5c0f2442"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Preview · prueba-subdominio",
    "url": "http://rama.refactor.localhost:6100/iframe.html?id=components-badge--matrix&viewMode=story",
    "hidden": true,
    "owner": "94f5ecbd-80c1-4f7b-a634-dd8f5c0f2442"
  },
  {
    "project": "phantom_workspace_refactor",
    "title": "Entorno: vista",
    "url": "http://127.0.0.1:32781/",
    "hidden": false,
    "owner": "f9e83835-b770-48a3-bcec-9ac0c4fee1ea"
  }
] as const;

/** Navegadores sin dueño y referencias (enlaces y notas): ninguna referencia guarda dueño. */
export const UNOWNED = { browsers: 11, references: 150, hiddenReferences: 149 } as const;


/**
 * «Cadena de sesiones y avisos» (`task_acc4ee51`, corrida `run_66af0c0e`). La base y la verificación
 * conjunta fallan igual: `npm test` no termina en 300 s. Los seis hijos pasaron.
 */
export const CADENA_RUN = {
  taskId: 'task_acc4ee51',
  goal: 'Cadena de sesiones y avisos (encargo de phantom_workspace_refactor)',
  lane: 'coordinated',
  checks: [
    { name: 'suite', argv: 'npm test', timeoutMs: 300_000 },
    { name: 'build', argv: 'npm run build', timeoutMs: 300_000 },
  ],
  baseline: [
    { name: 'suite', passed: false, error: 'timeout', durationMs: 300_189 },
    { name: 'build', passed: true, durationMs: 14_805 },
  ],
  integration: [
    { name: 'suite', passed: false, error: 'timeout', durationMs: 300_206 },
    { name: 'build', passed: true, durationMs: 12_807 },
  ],
  children: ['hooks', 'estados', 'cadena', 'subagentes', 'avisos', 'titulos'],
  /** `timings.json`, en segundos. */
  phases: { preflight: 315, children: 284, integration: 14, integrationVerification: 313, total: 930 },
} as const;

/** El host contó estos avisos como entregados (`event-delivery.json`, suscriptor del proyecto de la app). */
export const DELIVERY = {
  /** Todo el host: entregados, juntados, escalados y descartados. */
  host: { delivered: 377, coalesced: 243, escalated: 20, dropped: 1, unrouted: 44 },
  /** Este proyecto: el chat principal recibió 3 y escaló 14 (nadie los atendió). */
  thisProject: { delivered: 3, escalated: 14 },
  /**
   * ADR 0009, incidente, punto 2: las dos terminales dueñas tenían el aviso de bloqueo escrito en el campo,
   * sin enviar, porque el host escribe el texto y el Enter en un solo `write`.
   */
  stuck: [
    { taskId: 'task_acc4ee51', title: 'Encargo: Cadena de sesiones y avisos', text: 'La card task_acc4ee51 se bloqueó: la verificación conjunta falló; las entregas permanecen aisladas.' },
    { taskId: 'task_bfaec9f5', title: 'Encargo: Pegar imágenes en el chat, la terminal y las sesiones', text: 'La card task_bfaec9f5 se bloqueó: la verificación conjunta falló; las entregas permanecen aisladas.' },
  ],
} as const;

/**
 * Los Storybooks de este proyecto el 2026-12-03 (§10): el `healthcheck` (`wget --spider /`) respondía en los
 * cinco y ninguno servía una historia. Los cuatro de puertos inventados gastaban unos 715 MB de RAM entre
 * todos. Se cerraron con el sí de Carlos.
 */
export const PREVIEWS = [
  { port: 6006, title: 'storybook · rama base', health: true, story: false, why: 'Su worktree perdió .storybook/: /.storybook/preview.ts da 404' },
  { port: 6066, title: 'Storybook revisión visor', health: true, story: false, why: 'docker run a mano desde un worktree cuya rama ya se integró (8807358): 0 historias' },
  { port: 6056, title: 'Storybook de un worktree integrado', health: true, story: false, why: '0 historias' },
  { port: 6036, title: 'Storybook de un worktree integrado', health: true, story: false, why: '0 historias' },
  { port: 6016, title: 'Storybook de un worktree integrado', health: true, story: false, why: '0 historias' },
] as const;

/** RAM de los cuatro zombis de puertos inventados, juntos (§10). */
export const ZOMBIE_MEMORY_MB = 715;

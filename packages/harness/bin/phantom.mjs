#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import { Store } from '../src/store.mjs';
import { contract, lintContract, relativeFile } from '../src/contract.mjs';
import { judgePolicy, judgeRequiredFiles } from '../src/policy.mjs';
import { execute, converse, drainQuota } from '../src/runtime.mjs';
import { quotaStatus } from '../src/quota-controller.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { projectIdentity } from '../src/workspace.mjs';
import { defaultVariant, renderOutcome } from '../src/communication.mjs';
import { assignModels, loadModelPlan, resolveRole } from '../src/model-routing.mjs';
import { packageInfo } from '../src/package-info.mjs';
import { classifierRunner, profileEvent, profileFields, resolveProfile, PROFILE_LANES } from '../src/task-profile.mjs';
import { normalizeRecord, phantomRecords, aggregate, alerts, loadPriceTable } from '../src/ledger.mjs';
import { openCodeRecords, codexRecords, codexQuota, claudeRecords, claudeLimitHits } from '../src/ledger-sources.mjs';
import { board, renderBoard } from '../src/board.mjs';

const metadata = await packageInfo();
const help = `Phantom ${metadata.version} · toolkit portable y ejecución controlada sobre OpenCode o Claude Code

  install --target CLIENTE             Instalar MCP + bootstrap nativo
  install --user --transport http      Registrar el servidor MCP compartido (claude, opencode) en lugar de uno stdio por sesión
       [--user | --project]             Usuario o proyecto actual (default)
       [--workspace RUTA] [--dry-run]   Previsualizar o elegir raíz del proyecto
  uninstall --target CLIENTE           Retirar solamente componentes propios
  install-status --target CLIENTE      Comprobar registro y archivos instalados
  mcp [--workspace RUTA]               Servidor stdio del toolkit portable
  mcp --http [--port N] [--host H]    Un solo servidor MCP HTTP para todas las sesiones (loopback, token en <data>/mcp-http.token)
  mcp-service install|uninstall|status  Servicio systemd de usuario para el servidor MCP compartido
  version                             Versión del paquete

  create CONTRATO.json                 Registrar tarea o card según su carril
       [--validate]                    Correr los checks base; no registra si un run no lo admitiría
       [--supersedes ID]               Sustituir una tarea blocked/cancelled del mismo proyecto;
                                       al completar la nueva, la anterior pasa a superseded
  do "objetivo" --workspace RUTA        Crear un encargo acotado y ejecutarlo
       --scope archivo --check '["node","test.mjs"]' --model proveedor/modelo
                                       (--model opcional si phantom.models.json resuelve el carril)
  inspect "consulta" --workspace RUTA   Inspeccionar con herramientas de lectura
  card "objetivo" --workspace RUTA      Registrar card (--scope requerido)
       --plan PLAN.json --check JSON    Plan de hijos y aceptación del conjunto
       [--judge] [--require TEXTO] [--judge-model ID] [--judge-variant V]
  do|card|create|route ... --profile abstract|spec
                                       Declarar el perfil de la tarea (gana a señales y clasificador de
                                       profiles.abstract en phantom.models.json)
  run ID --model proveedor/modelo       Ejecutar y verificar una tarea (--model opcional con contrato
                                       que declara model o con phantom.models.json)
  quota status                          Consultar esperas y bloqueos de cuota durables
  quota drain --quota-limits ARCHIVO    Continuar la cola de cuota del --data indicado
  route "petición" --workspace RUTA     Planificar (inspect) y proponer un contrato; claude-code/* u openrouter/*
       --model ID --max-tokens N        N = planificación + ejecución (el judge va aparte)
       --scope archivo --check JSON      Único scope y checks que el plan puede usar (repetibles)
       [--planner-model ID]             Planificador (default: el de phantom.models.json; si no, claude-code/haiku
                                        con Claude Code o el propio --model con OpenCode)
       [--planner-variant V] [--judge-model ID] [--judge-variant V]
       [--execute]                      Crear y ejecutar el contrato; sin él solo se propone
  lane ARCHIVO... --workspace RUTA     Carril (live/direct) y judge que la política asigna a esos archivos
  live "objetivo" --workspace RUTA [--risk low --reason T... [--mode M] [--doc T...]]   Registrar el cambio ya hecho (HEAD vs worktree) en rutas live, sin modelo
  live "objetivo" --risk medium|high --reason T... --check JSON... --require T... --model P/M [--mode M] [--doc T...]   Registrar el diff hecho: checks y judge sin ejecutor
  ask "consulta" --workspace RUTA       Conversar sin crear tarea (requiere --model)
  list [--cards] [--workspace RUTA]     Ver tareas globales o del proyecto
       [--scope project|worktree]       Proyecto por defecto al indicar workspace
  migrate-projects [--dry-run]          Asignar proyecto a tareas antiguas
  show ID                              Contrato, estado y último intento
  events ID [--follow]                 Registro durable de eventos (--follow: línea por evento nuevo, con hijos, hasta estado terminal)
  ledger [--source LISTA] [--by CAMPO] [--models RUTA]  Consumo local (default: all, day, últimos 30 días)
       [--since YYYY-MM-DD] [--workspace RUTA] [--alerts] [--json]
       [--opencode-db ARCHIVO] [--codex-dir RUTA] [--claude-dir RUTA]
  board [--since YYYY-MM-DD] [--workspace RUTA] [--json]  Tablero de solo lectura: presupuesto, bloqueos,
       [--codex-dir RUTA] [--claude-dir RUTA]                fases, objetivos y avisos de límite
  waiting [--workspace RUTA] [--json]  Tareas bloqueadas por límite del proveedor y cuándo se libera
                                       (solo lectura; no relanza nada)
  expire --older-than Nd [--workspace RUTA] [--dry-run]
                                       Pasar a expired (terminal) tareas ready/blocked sin cambios hace más de N días
                                       (N >= 1); nunca con intento activo o lease, ni hijos de una card vigente
  artifacts-prune [--dry-run] [--json] Quitar worktrees de intentos terminales (conserva .patch y evidencia)
  cancel ID                            Cancelar una tarea/card pendiente o bloqueada
  amend ID [--max-tokens N] [--max-turns N] [--max-tools N] --reason T [--contract-revision R]
                                       Ampliar (solo crecer, atómico) límites de una tarea ready/blocked
       [--revision N]                   (solo sube; revision = límite vigente esperado)
  revise ID --from CONTRATO.json       Revisar scope/checks/dependencies/model/variant de una tarea direct inactiva
         --revision N --reason T        Revisión vigente obligatoria y motivo auditado
  recovery-status [ID]                 Inspeccionar controladores y procesos registrados
  recover ID [--abandon]               Reconciliar un controlador muerto sin repetir efectos
  processes-sweep [--dry-run] [--json] Terminar procesos y scopes huérfanos de esta instancia (marca PHANTOM_OWNER)
  verify ID [--judge] [--model P/M]    Verificar artefacto recuperado, sin llamar al modelo;
                                       --judge invoca solo al judge si el contrato lo exige
  index --workspace RUTA               Reconciliar índice textual local
  index-status --workspace RUTA        Ver cobertura y última comprobación
  index-gc [--dry-run] [--vacuum]       Quitar índices de worktrees borrados y fragmentos sin uso
  docs-check [--workspace RUTA] [--json]  Documentos con sources: viejos porque su código cambió
  claude-hooks install|uninstall|status [--port N] [--dry-run]  Hook SessionStart de Claude Code → servidor MCP (normas al abrir sesión)
  opencode-hooks install|uninstall|status [--port N] [--dry-run]  Plugin de usuario de OpenCode con los mismos hooks
                                       (memoria, guardia de git, compuerta de consolidación); install --user --transport http lo incluye
  usage [--since 7d] [--workspace RUTA] [--json]  Ledger de uso: ¿se consulta memoria, se usa el índice, se consolida?
  search "consulta" --workspace RUTA   Buscar fragmentos con fuente y hash
  source CITA --workspace RUTA         Leer una cita si sigue vigente
  memory-add NOTA.json --workspace RUTA Registrar una memoria explícita
  memory-edit ID --from NOTA.json      Corregir con --workspace y --revision
  memory-retire ID --revision N        Retirar de recuperación (con --workspace)
  memory-list --workspace RUTA         Ver recuerdos y su vigencia
  memory-history ID --workspace RUTA   Consultar revisiones completas
  recall "consulta" --workspace RUTA   Recuperar memoria selectiva
  skill-publish PAQUETE.json           Publicar versión inmutable y activarla
       --global | --workspace RUTA      Ámbito general o del proyecto Git
  skill-list [--all-versions]          Listar metadatos (--global o --workspace)
  skill-resolve ACCION --workspace R   Resolver skills del proyecto + generales
       [--query TEXTO] [--limit N]      Buscar también por metadatos
  skill-show ID [--version V]          Leer paquete (--global o --workspace)
  skill-activate ID --version V        Seleccionar una versión publicada
  skill-retire ID --version V          Retirar una versión; bloquea su uso

Opciones:
  --abandon            Abandonar recuperación solo si los workspaces activos ya no existen
  --data RUTA           Estado y evidencia (por defecto ~/.local/state/phantom)
  --model ID            Modelo si el contrato no declara model; usa las credenciales de OpenCode; claude-code/<modelo> usa Claude Code
  --variant NOMBRE      Variante si el contrato no declara variant; low por defecto en do/run direct con Claude Code
                       (OpenCode: la del modelo; una variante que el modelo no tiene falla al arrancar)
  --provider-config F   JSON con provider/providers para endpoints personalizados
  --quota-limits F      JSON explícito de límites y rutas verificadas (run, do, quota drain)
   --workspace RUTA     Repositorio para tareas, consultas y list
   --scope VALOR        Archivo editable (do/card) o project|worktree (list)
  --check JSON         Comando de aceptación como array argv (repetible)
  --shell-command CMD  Autorizar comando Bash exacto en do (repetible; solo confiables)
  --protect ARCHIVO    Archivo de comprobación protegido (repetible)
  --from ARCHIVO       Contenido completo de la nueva revisión de memoria
  --revision N         Revisión esperada para corregir/retirar, sin pisar cambios
  --reason TEXTO       Motivo de corrección o retirada
  --limit N            Máximo de resultados de búsqueda (1–20)
  --within RUTA        Limitar búsqueda a archivo/directorio relativo
  --rebuild            Reconstruir índices derivados conservando memorias
  --action ACCION      Capacidad requerida en do/inspect/card (repetible)
  --require-skill JSON Referencia exacta {scope,id,version,sha256} (repetible)
  --plan ARCHIVO       coordination con children y maxConcurrency para card
  --judge              Activar el judge de requisitos de la card
  --require TEXTO      Requisito explícito que el judge debe acreditar (repetible; activa el judge)
  --judge-model ID     Modelo del judge; por defecto el del run o el de phantom.models.json
  --judge-variant V    Variante (esfuerzo) del judge; en Claude Code el judge solo usa la declarada
  --no-judge           do/route: omitir en esta ejecución el judge ligero automático de phantom.models.json
  --models ARCHIVO     Política de modelos por carril (default <workspace>/phantom.models.json si existe);
                       en ledger solo aporta la tabla de precios y añade listCost
  --skill-bytes N      Presupuesto de cuerpos/recursos por intento (1024–48000)
  --global             Operar sobre skills generales
  --version V          Versión exacta de una skill
  --all-versions       Incluir versiones históricas y retiradas en skill-list
  --query TEXTO        Consulta de metadatos en skill-resolve
  --detail             Pedir explicación ampliada y mostrar datos del intento
  --context-format F   compact (predeterminado) o pretty, para diagnóstico
  --startup MODO       overlap (predeterminado) o serial, para diagnóstico
  --target CLIENTE     claude, codex, opencode o all (default all)
  --user               Instalación para el usuario
  --project            Instalación para un proyecto (default)
  --dry-run            Previsualizar instalación o migrate-projects sin escribir
  --client CLIENTE     Identificar el cliente del MCP (uso del instalador)
  --json               Salida estructurada
  --source LISTA       ledger: phantom,opencode,codex,claude o all (default all)
  --by CAMPO           ledger: day|source|model|project|session|status|kind|risk|mode|lane|finalModel|escalated|judge|profile (default day)
  --since YYYY-MM-DD   ledger, board: fecha inicial inclusiva (default hace 30 días)
  --alerts             ledger: listar alertas en lugar de agregados
  --opencode-db RUTA   ledger: default ~/.local/share/opencode/opencode.db
  --codex-dir RUTA     ledger: default ~/.codex/sessions
  --claude-dir RUTA    ledger: default ~/.claude/projects

La aceptación de un cambio requiere checks declarados. Ctrl+C cancela el intento.
Las cards con plan explícito ejecutan hijos aislados y verifican el conjunto.
`;

let store, knowledge, skills;
try {
  const args = process.argv.slice(2);
  if (args.some(a => a === '--version' || a === '-V') && args.every(a => ['--version', '-V', '--json'].includes(a))) args.splice(0, args.length, 'version', ...(args.includes('--json') ? ['--json'] : []));
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    data: { type: 'string' }, model: { type: 'string' }, variant: { type: 'string' }, 'provider-config': { type: 'string' }, 'quota-limits': { type: 'string' }, workspace: { type: 'string' },
    scope: { type: 'string', multiple: true }, check: { type: 'string', multiple: true }, protect: { type: 'string', multiple: true },
    'shell-command': { type: 'string', multiple: true },
    from: { type: 'string' }, revision: { type: 'string' }, reason: { type: 'string', multiple: true }, risk: { type: 'string' }, mode: { type: 'string' }, doc: { type: 'string', multiple: true }, 'max-tokens': { type: 'string' }, 'max-turns': { type: 'string' }, 'max-tools': { type: 'string' }, 'contract-revision': { type: 'string' }, limit: { type: 'string' }, within: { type: 'string' },
    action: { type: 'string', multiple: true }, 'require-skill': { type: 'string', multiple: true }, 'skill-bytes': { type: 'string' },
    global: { type: 'boolean' }, version: { type: 'string' }, 'all-versions': { type: 'boolean' }, query: { type: 'string' },
    target: { type: 'string' }, user: { type: 'boolean' }, project: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, vacuum: { type: 'boolean' }, client: { type: 'string' }, plan: { type: 'string' },
    judge: { type: 'boolean' }, require: { type: 'string', multiple: true }, 'judge-model': { type: 'string' },
    abandon: { type: 'boolean' }, follow: { type: 'boolean' }, json: { type: 'boolean' }, cards: { type: 'boolean' }, rebuild: { type: 'boolean' }, detail: { type: 'boolean' }, 'context-format': { type: 'string' }, startup: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    source: { type: 'string' }, by: { type: 'string' }, since: { type: 'string' }, alerts: { type: 'boolean' },
    'opencode-db': { type: 'string' }, 'codex-dir': { type: 'string' }, 'claude-dir': { type: 'string' },
    validate: { type: 'boolean' }, supersedes: { type: 'string' }, 'older-than': { type: 'string' },
    execute: { type: 'boolean' }, 'planner-model': { type: 'string' }, 'planner-variant': { type: 'string' }, 'judge-variant': { type: 'string' }, models: { type: 'string' }, 'no-judge': { type: 'boolean' }, profile: { type: 'string' },
    http: { type: 'boolean' }, port: { type: 'string' }, host: { type: 'string' }, transport: { type: 'string' },
  } });
  const [command, argument] = positionals;
  const reasons = values.reason;
  if (reasons) values.reason = reasons.at(-1);
  if ((values.risk !== undefined || values.mode !== undefined || values.doc !== undefined) && !['live', 'lane'].includes(command)) throw new Error('--risk, --mode y --doc se utilizan con live (y --risk con lane)');
  if (values.risk !== undefined && !(values.risk === 'low' || command === 'live' && ['medium', 'high'].includes(values.risk))) throw new Error('--risk admite low (live y lane) o medium/high (solo live, con --check, --require y --model)');
  if (values.risk === undefined && (values.mode !== undefined || values.doc !== undefined)) throw new Error('--mode y --doc requieren --risk');
  if (!command || values.help) { console.log(help); }
  else {
    if (positionals.length > 2 && command !== 'lane') throw new Error('Demasiados argumentos; usa comillas para el texto');
    if (values.plan && command !== 'card') throw new Error('--plan se utiliza con card; create recibe el contrato completo');
    const hasJudge = values.judge !== undefined || values.require !== undefined || values['judge-model'] !== undefined || values['judge-variant'] !== undefined;
    const pinnedJudge = values['judge-model'] !== undefined || values['judge-variant'] !== undefined;
    if (hasJudge && command !== 'card' && !(command === 'route' && values.judge === undefined && values.require === undefined) && !(command === 'live' && values.judge === undefined && !pinnedJudge) && !(command === 'verify' && values.require === undefined && !pinnedJudge)) throw new Error('--judge, --require y --judge-model se utilizan con card; create recibe el contrato completo (route admite --judge-model y --judge-variant)');
    if ((values.execute !== undefined || values['planner-model'] !== undefined || values['planner-variant'] !== undefined) && command !== 'route') throw new Error('--execute, --planner-model y --planner-variant solo se utilizan con route');
    if (values['no-judge'] !== undefined && !['do', 'route'].includes(command)) throw new Error('--no-judge solo se utiliza con do y route');
    if (values['no-judge'] !== undefined && hasJudge) throw new Error('--no-judge no se combina con --judge, --require, --judge-model ni --judge-variant');
    if (values.profile !== undefined && !['do', 'card', 'create', 'route'].includes(command)) throw new Error('--profile se utiliza con do, card, create y route');
    if (values.profile !== undefined && !['abstract', 'spec'].includes(values.profile)) throw new Error('--profile debe ser abstract o spec');
    if (values.models !== undefined && !['do', 'inspect', 'card', 'route', 'run', 'create', 'ledger'].includes(command)) throw new Error('--models se utiliza con do, inspect, card, route, run, create o ledger');
    // phantom.models.json del workspace (o --models): null sin archivo, y entonces nada cambia.
    const modelPlan = root => loadModelPlan(root, values.models === undefined ? {} : { path: path.resolve(values.models) });
    if (values['shell-command'] && command !== 'do') throw new Error('--shell-command solo se utiliza con do; inspect/card no admiten shell y create/run conservan el contrato JSON');
    if (values['quota-limits'] !== undefined && !['run', 'do'].includes(command) && !(command === 'quota' && argument === 'drain')) throw new Error('--quota-limits se utiliza con run, do o quota drain');
    const data = path.resolve(values.data ?? process.env.PHANTOM_HOME ?? path.join(process.env.XDG_STATE_HOME ?? path.join(homedir(), '.local/state'), 'phantom'));
    const output = value => console.log(JSON.stringify(value, null, 2));
    const provider = values['provider-config'] ? JSON.parse(await readFile(values['provider-config'], 'utf8')) : undefined;
    const communication = { responseMode: values.detail ? 'detail' : 'brief', contextFormat: values['context-format'] ?? 'compact', startupMode: values.startup ?? 'overlap' };
    const quotaFile = values['quota-limits'] === undefined ? null : path.resolve(values['quota-limits']);
    const quota = quotaFile && { readLimits: async () => JSON.parse(await readFile(quotaFile, 'utf8')) };
    const abort = new AbortController();
    const cancel = () => abort.abort(new Error('Cancelado por el usuario'));
    process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
    try {
      if (command === 'version') {
        if (argument) throw new Error('version no recibe argumentos');
        if (values.json) output(metadata); else console.log(metadata.version);
      } else if (['install', 'uninstall', 'install-status'].includes(command)) {
        if (argument) throw new Error('Usa --target claude|codex|opencode|all');
        if (values.user && values.project) throw new Error('Elige --user o --project, no ambos');
        const installation = await import('../src/installation.mjs');
        const method = { install: 'installToolkit', uninstall: 'uninstallToolkit', 'install-status': 'installationStatus' }[command];
        if (values.transport !== undefined && command === 'install-status') throw new Error('--transport solo aplica a install y uninstall');
        const port = values.port === undefined ? undefined : Number(values.port);
        const result = await installation[method]({ data, target: values.target ?? 'all', scope: values.user ? 'user' : 'project',
          ...(values.transport ? { transport: values.transport } : {}), ...(port !== undefined ? { port } : {}),
          workspace: path.resolve(values.workspace ?? process.cwd()), dryRun: values['dry-run'] ?? false });
        // OpenCode: el plugin de hooks (memoria, guardia de git, compuerta de consolidación) acompaña al servidor HTTP
        // compartido en ámbito user, igual que `phantom claude-hooks` en Claude Code. Simétrico en uninstall y status.
        const targets = (values.target ?? 'all') === 'all' ? ['opencode'] : String(values.target).split(',').map(item => item.trim());
        if (values.user && targets.includes('opencode')) {
          const { opencodeHooks } = await import('../src/opencode-hooks.mjs');
          const dryRun = values['dry-run'] ?? false;
          if (command === 'install' && values.transport === 'http') result.hooks = { opencode: await opencodeHooks('install', { data, ...(port !== undefined ? { port } : {}), dryRun }) };
          else if (command === 'uninstall') {
            const status = await opencodeHooks('status', { data });
            result.hooks = { opencode: status.installed ? await opencodeHooks('uninstall', { data, dryRun }) : { file: status.file, changed: false } };
          } else if (command === 'install-status') result.hooks = { opencode: await opencodeHooks('status', { data }) };
        }
        output(result);
      } else if (command === 'mcp-service') {
        if (!['install', 'uninstall', 'status'].includes(argument)) throw new Error('Usa: phantom mcp-service install|uninstall|status [--port N] [--dry-run]');
        const port = values.port === undefined ? undefined : Number(values.port);
        const { mcpService } = await import('../src/mcp-service.mjs');
        output(await mcpService(argument, { data, ...(port !== undefined ? { port } : {}), dryRun: values['dry-run'] ?? false }));
      } else if (command === 'mcp') {
        if (argument) throw new Error('mcp no recibe argumentos posicionales');
        const bound = values.workspace ? { workspace: path.resolve(values.workspace) } : {};
        if (values.http) {
          const port = values.port === undefined ? undefined : Number(values.port);
          if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) throw new Error('--port debe ser un entero entre 0 y 65535');
          const { runToolkitHttp } = await import('../src/toolkit-http.mjs');
          await runToolkitHttp({ data, ...bound, client: values.client ?? 'generic', ...(port !== undefined ? { port } : {}), ...(values.host ? { host: values.host } : {}) });
        } else {
          if (values.port !== undefined || values.host !== undefined) throw new Error('--port y --host requieren --http');
          const { serveToolkit } = await import('../src/toolkit-mcp.mjs');
          await serveToolkit({ data, ...bound, client: values.client ?? 'generic' });
        }
      } else if (['skill-publish', 'skill-list', 'skill-resolve', 'skill-show', 'skill-activate', 'skill-retire'].includes(command)) {
        if (values.global && values.workspace) throw new Error('Elige --global o --workspace, no ambos');
        if (!values.global && !values.workspace) throw new Error('Se requiere --global o --workspace');
        skills = new Skills(path.join(data, 'skills.sqlite'));
        const workspace = values.global ? null : path.resolve(values.workspace);
        if (command === 'skill-publish') {
          if (!argument) throw new Error('Falta el paquete JSON');
          output(await skills.publish(workspace, await readSkillPackage(argument)));
        } else if (command === 'skill-list') output(await skills.list(workspace, values['all-versions'] ?? false));
        else if (command === 'skill-resolve') {
          if (!workspace) throw new Error('skill-resolve requiere el contexto de --workspace');
          const identity = await projectIdentity(workspace);
          const session = new SkillSession(skills, identity.id, { tools: ['read', 'glob', 'grep', 'list', 'edit', 'write', 'apply_patch', 'phantom_context', 'phantom_source', 'phantom_skills_resolve', 'phantom_skills_load', 'phantom_skills_resource'] });
          output(session.resolve({ ...(argument ? { action: argument } : {}), ...(values.query ? { query: values.query } : {}), limit: Number(values.limit ?? 8) }));
        } else {
          if (!argument) throw new Error('Falta el ID de la skill');
          if (command === 'skill-show') output(await skills.select(workspace, argument, values.version));
          else {
            if (!values.version) throw new Error('Se requiere --version');
            output(await skills[command === 'skill-activate' ? 'activate' : 'retire'](workspace, argument, values.version));
          }
        }
      } else if (command === 'docs-check') {
        const { docsStatus } = await import('../src/docs-drift.mjs');
        const result = await docsStatus(path.resolve(values.workspace ?? process.cwd()));
        if (values.json) output(result);
        else {
          console.log(`${result.total} documentos con sources · ${result.stale} desactualizados`);
          for (const d of result.docs) console.log(`  ${d.status === 'current' ? '✓' : '✖'} ${d.path}${d.commits ? `  ← ${d.commitCount} commit(s): ${d.commits.slice(0, 3).map(c => `${c.hash} ${c.subject.slice(0, 50)}`).join(' | ')}` : ''}${d.uncommitted ? `  ← sin commit: ${d.uncommitted.join(', ')}` : ''}${d.missing ? `  ← sources borrados: ${d.missing.join(', ')}` : ''}${d.editing ? '  (en edición)' : ''}`);
          if (result.stale) process.exitCode = 1;
        }
      } else if (command === 'opencode-hooks') {
        const { opencodeHooks } = await import('../src/opencode-hooks.mjs');
        output(await opencodeHooks(argument ?? 'status', { data, ...(values.port === undefined ? {} : { port: Number(values.port) }), dryRun: values['dry-run'] ?? false }));
      } else if (command === 'claude-hooks') {
        const { claudeHooks } = await import('../src/claude-hooks.mjs');
        output(await claudeHooks(argument ?? 'status', { data, port: values.port === undefined ? undefined : Number(values.port), dryRun: values['dry-run'] ?? false }));
      } else if (command === 'usage') {
        const { UsageLedger, usageSummary } = await import('../src/usage-ledger.mjs');
        const ledger = new UsageLedger(path.join(data, 'usage.sqlite'));
        try {
          const summary = usageSummary(ledger, { since: values.since, workspace: values.workspace ? path.resolve(values.workspace) : undefined });
          if (values.json) output(summary);
          else {
            const s = summary.sessions, pct = n => s.total ? `${n}/${s.total} (${Math.round(100 * n / s.total)}%)` : '0/0';
            console.log(`Uso de Phantom desde ${summary.since.slice(0, 16)}: ${summary.calls} llamadas en ${s.total} sesiones ${JSON.stringify(s.byClient)}`);
            console.log(`  sin usar Phantom      ${pct(s.noPhantomUse)}`);
            console.log(`  consultó memoria      ${pct(s.memoryQueried)}  (como primera llamada: ${s.memoryFirst})`);
            console.log(`  usó el índice         ${pct(s.indexUsed)}  · context ${summary.index.contextCalls} (vacíos ${summary.index.emptyResults}, stale ${summary.index.staleSources}) · source ${summary.index.citationsRead}`);
            console.log(`  escribió memoria      ${pct(s.memoryWritten)}  · add ${summary.memory.added} · edit ${summary.memory.edited} · retire ${summary.memory.retired}`);
            for (const [tool, t] of Object.entries(summary.tools).sort((a, b) => b[1].calls - a[1].calls)) console.log(`  ${tool.padEnd(22)} ${String(t.calls).padStart(5)} llamadas  ${t.errors} errores  ${t.avgMs} ms`);
            for (const e of summary.errors) console.log(`  ✖ ${e.at.slice(11, 19)} ${e.tool}: ${e.error}`);
          }
        } finally { ledger.close(); }
      } else if (command === 'index-gc') {
        const { collectIndexGarbage } = await import('../src/source-index.mjs');
        knowledge = new Knowledge(path.join(data, 'knowledge.sqlite'));
        output(collectIndexGarbage(knowledge, { dryRun: values['dry-run'] ?? false, vacuum: values.vacuum ?? false }));
      } else if (['index', 'index-status', 'search', 'source', 'memory-add', 'memory-edit', 'memory-retire', 'memory-list', 'memory-history', 'recall'].includes(command)) {
        if (!values.workspace) throw new Error('Se requiere --workspace');
        knowledge = new Knowledge(path.join(data, 'knowledge.sqlite'));
        const root = path.resolve(values.workspace);
        if (command === 'index') output(await knowledge.index(root, undefined, { force: values.rebuild ?? false, signal: abort.signal }));
        else if (command === 'index-status') output(await knowledge.indexStatus(root));
        else if (command === 'search') output(await knowledge.search(root, argument ?? '', { limit: Number(values.limit ?? 6), within: values.within ?? '.', signal: abort.signal }));
        else if (command === 'source') output(await knowledge.source(root, argument));
        else if (command === 'memory-list') output(await knowledge.list(root, { signal: abort.signal }));
        else if (command === 'memory-history') output(await knowledge.history(root, argument));
        else if (command === 'recall') output(await knowledge.recall(root, { query: argument ?? '', scopes: values.scope ?? [], signal: abort.signal }));
        else if (command === 'memory-add') {
          if (!argument) throw new Error('Falta la nota JSON');
          output(await knowledge.add(root, JSON.parse(await readFile(argument, 'utf8'))));
        } else {
          const revision = Number(values.revision);
          if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Se requiere --revision con la versión leída');
          if (command === 'memory-retire') output(await knowledge.retire(root, argument, revision, values.reason));
          else {
            if (!values.from) throw new Error('Se requiere --from NOTA.json');
            output(await knowledge.edit(root, argument, revision, JSON.parse(await readFile(values.from, 'utf8')), values.reason));
          }
        }
      } else if (command === 'ledger') {
        if (argument) throw new Error('ledger no recibe argumentos posicionales');
        const names = ['phantom', 'opencode', 'codex', 'claude'];
        const requested = (values.source ?? 'all').split(',').map(name => name.trim());
        if (requested.some(name => ![...names, 'all'].includes(name))) throw new Error('--source debe ser phantom,opencode,codex,claude o all');
        const selected = requested.includes('all') ? names : [...new Set(requested)];
        const by = values.by ?? 'day';
        const start = new Date();
        start.setDate(start.getDate() - 30);
        const since = values.since ?? `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
        // Validate options even if all selected sources are absent.
        aggregate([], { by, since });
        const files = {
          phantom: path.join(data, 'phantom.sqlite'),
          opencode: path.resolve(values['opencode-db'] ?? path.join(homedir(), '.local/share/opencode/opencode.db')),
          codex: path.resolve(values['codex-dir'] ?? path.join(homedir(), '.codex/sessions')),
          claude: path.resolve(values['claude-dir'] ?? path.join(homedir(), '.claude/projects')),
        };
        const available = async name => {
          try { await stat(files[name]); return true; }
          catch (error) {
            if (error.code !== 'ENOENT') throw error;
            console.error(`Phantom: aviso: fuente ${name} ausente: ${files[name]}`);
            return false;
          }
        };
        const excludeSessionIds = new Set();
        const excludeClaudeSessionIds = new Set();
        if ((selected.includes('phantom') || selected.includes('opencode') || selected.includes('claude')) && await available('phantom')) {
          store = new Store(files.phantom, { readOnly: true });
          // Include historical runs and runs outside the date/workspace filter.
          for (const row of store.db.prepare('SELECT document FROM runs').all()) {
            const run = JSON.parse(row.document);
            // run.sessionId solo identifica una sesión de Claude cuando el run la pidió explícitamente;
            // el resto de identidades nativas llega acreditado en usage.nativeSessionIds.
            const claude = run.requestedModel?.startsWith('claude-code/');
            if (run.sessionId) {
              if (!claude) excludeSessionIds.add(run.sessionId);
              else if (selected.includes('phantom')) excludeClaudeSessionIds.add(run.sessionId);
            }
            // Todos los veredictos del run (judges), no solo el último, para no contar dos veces sesiones de judge.
            const verdicts = [run.judge, ...(Array.isArray(run.judges) ? run.judges : [])].filter(Boolean);
            for (const verdict of verdicts) if (selected.includes('phantom') && verdict.sessionId) {
              const ids = verdict.model?.startsWith('claude-code/') ? excludeClaudeSessionIds : excludeSessionIds;
              ids.add(verdict.sessionId);
            }
            for (const usage of [run.usage, ...verdicts.map(verdict => verdict.usage)]) {
              if (usage?.source !== 'claude_code_stream_usage' || !Array.isArray(usage.nativeSessionIds)) continue;
              for (const id of usage.nativeSessionIds) if (typeof id === 'string' && id.trim()) excludeClaudeSessionIds.add(id);
            }
          }
        }
        // Precios solo con --models o <workspace>/phantom.models.json existente; sin tabla la salida no cambia.
        const prices = values.models !== undefined ? await loadPriceTable(path.resolve(values.models))
          : values.workspace ? await loadPriceTable(path.join(path.resolve(values.workspace), 'phantom.models.json'), { optional: true }) : null;
        const sources = [], records = [];
        let quota = null;
        for (const name of selected) {
          if (name === 'phantom' ? !store : !await available(name)) continue;
          let items;
          if (name === 'phantom') items = phantomRecords(store, { exclusiveSessions: selected.length > 1, ...(prices ? { prices } : {}) });
          else if (name === 'opencode') items = await openCodeRecords(files.opencode, { since, excludeSessionIds });
          else if (name === 'codex') {
            items = await codexRecords(files.codex, { since });
            quota = await codexQuota(files.codex);
          } else items = await claudeRecords(files.claude, { since, excludeSessionIds: excludeClaudeSessionIds });
          // Solo Phantom registra modelo por petición con precio: las demás fuentes no se tarifan (listCost null).
          records.push(...items.map(item => normalizeRecord(prices && name !== 'phantom' ? { ...item, listCost: null } : item)));
          sources.push(name);
        }
        const workspace = values.workspace ? path.resolve(values.workspace) : null;
        const filtered = records.filter(record => {
          if (record.day < since) return false;
          if (!workspace) return true;
          if (record.project === null) return false;
          const relative = path.relative(workspace, path.resolve(record.project));
          return relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
        });
        const rows = values.alerts ? [] : aggregate(filtered, { by, since });
        const notices = values.alerts ? alerts(filtered) : undefined;
        if (values.json) output({ rows, ...(notices ? { alerts: notices } : {}), quota, sources });
        else {
          const short = value => value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M` : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}k` : String(value);
          const table = notices
            ? [['type', 'source', 'session', 'tokens', 'detail'], ...notices.map(item => [item.type, item.source, item.sessionId, short(item.tokens), item.detail])]
            : [['key', 'records', 'calls', 'completed', 'failed', 'input', 'cacheRead', 'cacheWrite', 'output', 'reasoning', 'unknown', 'wasted', 'maxContext', ...(prices ? ['listCost'] : [])],
              ...rows.map(row => [row.key ?? '(desconocido)', row.records, row.calls, row.completed, row.failed,
                ...['input', 'cacheRead', 'cacheWrite', 'output', 'reasoning'].map(key => short(row.tokens[key])),
                row.unknownOutcomes, row.knownOutcomes ? short(row.wastedTokens) : 'n/d', short(row.maxContext),
                ...(prices ? [typeof row.listCost === 'number' ? `$${row.listCost.toFixed(4)}` : 'n/d'] : [])])];
          const widths = table[0].map((_, index) => table.reduce((width, row) => Math.max(width, String(row[index]).length), 0));
          for (const row of table) console.log(row.map((cell, index) => String(cell).padEnd(widths[index])).join('  ').trimEnd());
          if (!notices && rows.some(row => row.unknownOutcomes > 0)) {
            console.log('Aviso: cobertura parcial de desenlaces: "wasted" solo cuenta registros con desenlace conocido (n/d = ninguno conocido); "unknown" son registros sin desenlace, no éxitos ni fallos.');
          }
          if (quota) console.log(`Cuota semanal Codex/OpenAI: ${quota.usedPercent}% usado; ventana reportada: ${quota.windowMinutes} min; reinicio: ${quota.resetsAt ?? 'desconocido'}. La cuota la comparten Codex, OpenCode y Phantom cuando usan la misma cuenta OpenAI.`);
        }
      } else if (command === 'waiting') {
        if (argument) throw new Error('waiting no recibe argumentos posicionales');
        const dbFile = path.join(data, 'phantom.sqlite');
        let tasks = [];
        try { await stat(dbFile); store = new Store(dbFile, { readOnly: true }); tasks = store.list(); }
        catch (error) { if (error.code !== 'ENOENT') throw error; console.error(`Phantom: aviso: fuente phantom ausente: ${dbFile}`); }
        if (store && values.workspace) { const inScope = await store.taskScope(path.resolve(values.workspace)); tasks = tasks.filter(inScope); }
        const { waitingTasks } = await import('../src/waiting.mjs');
        const rows = waitingTasks(tasks);
        if (values.json) output(rows);
        else if (!rows.length) console.log('Sin tareas en espera por límite.');
        else {
          const table = [['id', 'kind', 'resetsAt', 'due', 'goal'], ...rows.map(row => [row.id, row.kind, row.resetsAt ?? 'n/d', row.due === null ? 'n/d' : row.due ? 'sí' : 'no', row.goal])];
          const widths = table[0].map((_, index) => table.reduce((width, row) => Math.max(width, String(row[index]).length), 0));
          for (const row of table) console.log(row.map((cell, index) => String(cell).padEnd(widths[index])).join('  ').trimEnd());
        }
      } else if (command === 'board') {
        if (argument) throw new Error('board no recibe argumentos posicionales');
        const start = new Date();
        start.setDate(start.getDate() - 30);
        const since = values.since ?? `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('--since debe ser YYYY-MM-DD');
        const exists = async (name, file) => {
          try { await stat(file); return true; }
          catch (error) {
            if (error.code !== 'ENOENT') throw error;
            console.error(`Phantom: aviso: fuente ${name} ausente: ${file}`);
            return false;
          }
        };
        const dbFile = path.join(data, 'phantom.sqlite');
        const codexDir = path.resolve(values['codex-dir'] ?? path.join(homedir(), '.codex/sessions'));
        const claudeDir = path.resolve(values['claude-dir'] ?? path.join(homedir(), '.claude/projects'));
        let tasks = null, runs = null;
        if (await exists('phantom', dbFile)) {
          store = new Store(dbFile, { readOnly: true });
          tasks = store.list();
          runs = store.db.prepare('SELECT document FROM runs ORDER BY rowid').all().map(row => JSON.parse(row.document));
        }
        const quota = await exists('codex', codexDir) ? await codexQuota(codexDir) : null;
        const claudeHits = await exists('claude', claudeDir) ? await claudeLimitHits(claudeDir, { since }) : null;
        const result = board({ tasks, runs, since, workspace: values.workspace, claudeHits, codexQuota: quota });
        if (values.json) output(result); else console.log(renderBoard(result));
      } else if (command === 'artifacts-prune') {
        if (argument) throw new Error('artifacts-prune no recibe argumentos posicionales');
        const { pruneArtifacts } = await import('../src/retention.mjs');
        const dbFile = path.join(data, 'phantom.sqlite');
        store = new Store(dbFile, { readOnly: true });
        const found = (table, id) => { const row = store.db.prepare(`SELECT document FROM ${table} WHERE id=?`).get(id); return row ? JSON.parse(row.document) : null; };
        const result = await pruneArtifacts({ artifacts: path.join(data, 'artifacts'), runOf: id => found('runs', id), taskOf: id => found('tasks', id), dryRun: values['dry-run'] === true });
        if (values.json) output(result);
        else console.log(`${result.dryRun ? 'quitaría' : 'quitados'} ${result.removed.length}; conservados ${result.kept.length}; errores ${result.errors.length}`);
      } else if (command === 'lane') {
        if (!values.workspace || positionals.length < 2) throw new Error('lane requiere ARCHIVO... y --workspace');
        const { judgePolicy, laneFor } = await import('../src/policy.mjs');
        const { workspaceRoot } = await import('../src/workspace.mjs');
        const { relativeFile } = await import('../src/contract.mjs');
        output(laneFor(await judgePolicy(await workspaceRoot(path.resolve(values.workspace))), positionals.slice(1).map(relativeFile), { risk: values.risk }));
      } else if (command === 'ask') {
        if (!argument || !values.workspace) throw new Error('ask requiere texto y --workspace');
        const result = await converse({ workspace: values.workspace, text: argument, model: values.model, variant: values.variant, provider, signal: abort.signal, knowledgeFile: path.join(data, 'knowledge.sqlite'), ...communication });
        if (values.json) output(result); else console.log(result.text);
      } else {
        store = new Store(path.join(data, 'phantom.sqlite'), { readOnly: command === 'migrate-projects' && values['dry-run'] === true });
        if (values.supersedes !== undefined && command !== 'create') throw new Error('--supersedes solo se utiliza con create');
        if (values['older-than'] !== undefined && command !== 'expire') throw new Error('--older-than solo se utiliza con expire');
        if (values.validate !== undefined && command !== 'create') throw new Error('--validate solo se utiliza con create');
        // Antes de lanzar trabajo largo se barren los huérfanos de esta instancia (controlador muerto); nunca bloquea el comando.
        if (['run', 'verify', 'live'].includes(command) && process.env.PHANTOM_SWEEP !== '0') {
          try {
            const { sweepOrphans } = await import('../src/process-sweep.mjs');
            const swept = await sweepOrphans(store, { dataDir: data });
            if (swept.terminated.length || swept.survivors.length) console.error(`Phantom: barrido de huérfanos: ${swept.terminated.length} terminados, ${swept.survivors.length} sobreviven`);
          } catch (error) { console.error(`Phantom: aviso: barrido de huérfanos: ${error.message}`); }
        }
        const admit = async (input, options, lint) => {
          const normalized = contract(input);
          const { errors, warnings } = await lintContract(input, normalized, lint);
          for (const warning of warnings) console.error(`Phantom: aviso: ${warning}`);
          if (errors.length) throw new Error(`Admisión de contrato:\n${errors.join('\n')}`);
          if (values.validate) {
            const { validateContract } = await import('../src/preflight.mjs');
            const result = await validateContract(normalized, { signal: abort.signal, store });
            if (!result.ok) {
              const lines = result.baseline.map(r => `- ${r.name}: ${r.passed ? 'aprobado' : 'falla'}${r.error ? ` (${r.error})` : ''}${r.tests === null ? '' : `, ${r.tests} tests`}`);
              throw new Error(`Validación de contrato: ${result.error}\n${lines.join('\n')}`);
            }
          }
          const task = store.create(normalized, options);
          if (warnings.length) {
            task.admissionWarnings = warnings;
            store.saveTask(task);
          }
          return task;
        };
        // Perfil decidido: evento profile.decided en la tarea y aviso visible. do no tiene planificador: con perfil abstract
        // no lanza el modelo capaz en silencio; el ejecutor arranca donde diga profiles.abstract.start y se recomienda route.
        const announceProfile = (task, decided, plan, origin) => {
          const spec = task.contract, first = spec.lane === 'coordinated' ? spec.coordination?.children?.[0] ?? spec : spec;
          const executor = first.model !== undefined ? first : { model: values.model, variant: values.variant };
          const planner = decided.profile === 'abstract' && plan?.profiles?.abstract?.planner ? plan.models[plan.profiles.abstract.planner.model].id : null;
          const rung = decided.profile === 'abstract' ? plan?.profiles?.abstract?.start?.[spec.lane] ?? 0 : 0;
          const recommend = decided.profile === 'abstract' && origin !== 'route' ? 'route' : null;
          store.event(task.id, null, 'profile.decided', profileEvent(decided, { command: origin, executor: { model: executor.model ?? null, variant: executor.variant ?? null, rung }, planner: null,
            ...(recommend ? { recommendation: recommend } : {}) }));
          if (decided.profile !== 'abstract') return;
          console.error(`Phantom: perfil abstract (${decided.decision.via}: ${decided.decision.reasons.join('; ')}).`);
          console.error(`Phantom: ${origin} no tiene planificador: el ejecutor arranca en ${executor.model ?? 'el modelo de run --model'}${executor.variant ? `:${executor.variant}` : ''} (peldaño ${rung} de profiles.abstract.start). ` +
            `Para que ${planner ?? 'un modelo capaz'} decida antes la especificación cerrada, usa phantom route${planner ? '' : ' con profiles.abstract.planner'}.`);
        };
        if (['do', 'inspect', 'card'].includes(command)) {
          if (!values.workspace || !argument) throw new Error('Se requiere objetivo y --workspace');
          const plan = await modelPlan(path.resolve(values.workspace));
          // La política judgeRequired exige un judge completo: entonces no se añade el ligero y la admisión decide como hoy.
          const judgeByPolicy = async (root, scope) => {
            if (!plan) return false;
            try { return judgeRequiredFiles(await judgePolicy(root), scope.map(relativeFile)).length > 0; } catch { return true; }
          };
          if (command !== 'card' && !values.model && !plan) throw new Error('Se requiere --model para ejecutar');
          const checks = (values.check ?? []).map((value, i) => ({ name: `check-${i + 1}`, argv: JSON.parse(value), protect: values.protect ?? [] }));
          const coordination = values.plan ? JSON.parse(await readFile(values.plan, 'utf8')) : undefined;
          // Perfil (do/card): declarado > señales > clasificador > omisión; sin profiles ni --profile no se escribe nada.
          const decided = command === 'inspect' ? null : await resolveProfile({ plan, declared: values.profile,
            target: { goal: argument, scope: values.scope ?? [], checks: [...checks, ...(coordination?.children ?? []).flatMap(child => child.checks ?? [])],
              workspace: path.resolve(values.workspace), requirements: values.require ?? [], texts: (coordination?.children ?? []).map(child => child.goal) },
            classify: classifierRunner(store, { workspace: path.resolve(values.workspace), executor: execute, run: { provider, quota, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication } }) });
          // Con archivo, model/variant/escalation y judge se resuelven ahora y quedan escritos en el contrato.
          const spec = assignModels({
            goal: argument, workspace: path.resolve(values.workspace), lane: { do: 'direct', inspect: 'inspect', card: 'coordinated' }[command],
            scope: values.scope ?? [], checks,
            ...(coordination ? { coordination } : {}),
            ...(hasJudge ? { judge: { requirements: values.require ?? [], ...(values['judge-model'] !== undefined ? { model: values['judge-model'] } : {}), ...(values['judge-variant'] !== undefined ? { variant: values['judge-variant'] } : {}) } } : {}),
            ...(values['shell-command'] ? { shell: { commands: values['shell-command'] } } : {}),
            ...(values.action || values['require-skill'] || values['skill-bytes'] ? { skills: { actions: values.action ?? [], required: (values['require-skill'] ?? []).map(value => JSON.parse(value)), ...(values['skill-bytes'] ? { maxBytes: Number(values['skill-bytes']) } : {}) } } : {}),
            ...profileFields(decided),
          }, { plan, cli: command === 'card' ? {} : { model: values.model, variant: values.variant }, autoJudge: command === 'do' && !values['no-judge'] && !await judgeByPolicy(path.resolve(values.workspace), values.scope ?? []) });
          if (command !== 'card' && !values.model && spec.model === undefined) throw new Error('Se requiere --model para ejecutar');
          const task = await (command === 'inspect' ? input => store.create(input) : (input => admit(input, undefined, { models: plan })))(spec);
          if (decided) announceProfile(task, decided, plan, command);
          if (command === 'card') output(task);
          else {
             const result = await execute(store, task.id, { model: values.model, variant: defaultVariant(task.contract.lane, values.variant, values.model ?? task.contract.model), provider, quota, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication });
            const run = result.latestRun && !result.admission ? store.run(result.latestRun) : null;
            if (values.json) output({ task: result, run });
            else console.log(renderOutcome(result, run, { detail: values.detail }));
            if (result.status !== 'completed') process.exitCode = 1;
          }
        } else if (command === 'route') {
          if (!argument || !values.workspace) throw new Error('route requiere la petición y --workspace');
          if (values.plan || values.protect || values.action || values['require-skill'] || values['skill-bytes']) throw new Error('route no admite --plan, --protect, --action, --require-skill ni --skill-bytes');
          const int = values['max-tokens'] === undefined ? undefined : /^\d+$/.test(values['max-tokens']) ? Number(values['max-tokens']) : NaN;
          const { route } = await import('../src/routing.mjs');
          const result = await route(store, { request: argument, workspace: path.resolve(values.workspace), model: values.model, variant: values.variant, plannerModel: values['planner-model'],
            plannerVariant: values['planner-variant'], judgeModel: values['judge-model'], judgeVariant: values['judge-variant'], ...(values.models !== undefined ? { models: path.resolve(values.models) } : {}),
            scope: values.scope ?? [], checks: (values.check ?? []).map(value => JSON.parse(value)), maxTokens: int, execute: values.execute === true, ...(values['no-judge'] ? { autoJudge: false } : {}),
            ...(values.profile !== undefined ? { profile: values.profile } : {}) },
          { run: { variant: values.variant, provider, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication } });
          output(result);
          if (!result.ok) process.exitCode = 1;
        } else if (command === 'create') {
          if (!argument) throw new Error('Falta el archivo del contrato');
          const raw = JSON.parse(await readFile(argument, 'utf8'));
          // Con phantom.models.json (raíz del workspace o --models) y sin `model` en el contrato, create escribe lo mismo que
          // do/card: model, variant, escalation (ejecutor o cada hijo sin model propio) y judge del carril, incluido el ligero
          // en direct salvo que la política exija judge. Lo declarado se respeta; sin archivo el contrato no cambia.
          const plan = typeof raw?.workspace === 'string' || values.models !== undefined ? await modelPlan(typeof raw?.workspace === 'string' ? path.resolve(raw.workspace) : undefined) : null;
          let input = raw;
          // Perfil: --profile o `profile` del contrato (declarado) > señales > clasificador; un contrato que ya trae
          // profileDecision se respeta tal cual. Sin profiles ni declaración el contrato no cambia.
          if (values.profile !== undefined && raw?.profile !== undefined && raw.profile !== values.profile) throw new Error(`--profile ${values.profile} contradice profile ${raw.profile} del contrato`);
          let decided = null;
          if (PROFILE_LANES.includes(raw?.lane) && raw.profileDecision === undefined && typeof raw.workspace === 'string') {
            decided = await resolveProfile({ plan, declared: values.profile ?? raw.profile,
              target: { goal: raw.goal, scope: raw.scope ?? [], checks: [...(raw.checks ?? []), ...(raw.coordination?.children ?? []).flatMap(child => child.checks ?? [])],
                workspace: path.resolve(raw.workspace), requirements: raw.judge?.requirements ?? [], texts: (raw.coordination?.children ?? []).map(child => child.goal) },
              classify: classifierRunner(store, { workspace: path.resolve(raw.workspace), executor: execute, run: { provider, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication } }) });
            if (decided) input = { ...raw, ...profileFields(decided) };
          }
          if (plan && raw?.model === undefined) {
            let required = true;
            try { required = judgeRequiredFiles(await judgePolicy(path.resolve(raw.workspace)), (raw.scope ?? []).map(relativeFile)).length > 0; } catch { /* sin política legible no se añade el ligero */ }
            input = assignModels(input, { plan, autoJudge: !required });
          }
          const lint = plan ? { models: plan } : undefined;
          const task = await admit(input, values.supersedes === undefined ? undefined : { supersedes: values.supersedes }, lint);
          if (decided) announceProfile(task, decided, plan, command);
          output(task);
        } else if (command === 'expire') {
          const days = /^[1-9]\d*d$/.test(values['older-than'] ?? '') ? Number(values['older-than'].slice(0, -1)) : NaN;
          if (!Number.isSafeInteger(days)) throw new Error('expire requiere --older-than Nd con N entero >= 1');
          const dryRun = values['dry-run'] === true;
          const filter = values.workspace ? await store.taskScope(path.resolve(values.workspace)) : undefined;
          output(store.expire({ olderThanDays: days, dryRun, filter }));
        } else if (command === 'list') {
          if (values.scope && (values.scope.length !== 1 || !['project', 'worktree'].includes(values.scope[0]))) throw new Error('list --scope debe ser project o worktree');
          const inScope = values.workspace ? await store.taskScope(path.resolve(values.workspace), values.scope?.[0]) : () => true;
          const tasks = store.list().filter(t => (!values.cards || t.kind === 'card') && inScope(t));
          if (values.json) output(tasks);
          else if (!tasks.length) console.log('Sin tareas registradas.');
          else for (const task of tasks) console.log(`${task.id}  ${task.kind}  ${task.status}  ${task.contract.goal}`);
        } else if (command === 'migrate-projects') {
          if (argument) throw new Error('migrate-projects no recibe argumentos posicionales');
          output(store.migrateProjects({ dryRun: values['dry-run'] ?? false }));
         } else if (command === 'quota') {
           if (argument === 'status') output(quotaStatus(store));
           else if (argument === 'drain' && quota) {
             const results = await drainQuota(store, { provider, quota, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication });
             output(results.map(task => ({ task, run: task.latestRun && !task.admission ? store.run(task.latestRun) : null })));
             if (abort.signal.aborted || results.some(task => task.status !== 'completed')) process.exitCode = 1;
           } else throw new Error('Usa quota status o quota drain --quota-limits ARCHIVO');
         } else if (command === 'show') {
          const task = store.task(argument); output({ ...task, run: task.latestRun ? store.run(task.latestRun) : null });
        } else if (command === 'events' && values.follow) {
          store.task(argument);
          const seen = new Set();
          for (;;) {
            const tree = new Set([argument]);
            for (let grew = true; grew;) { grew = false; for (const t of store.list()) if (t.parentTaskId && tree.has(t.parentTaskId) && !tree.has(t.id)) { tree.add(t.id); grew = true; } }
            const fresh = [...tree].flatMap(id => store.events(id)).filter(e => !seen.has(e.seq)).sort((x, y) => x.seq - y.seq);
            for (const e of fresh) {
              seen.add(e.seq);
              const detail = ['tool', 'lastTool', 'tools', 'turns', 'repetitions', 'idleMs', 'reason', 'name', 'passed'].filter(k => e.data?.[k] !== undefined).map(k => `${k}=${e.data[k]}`).join(' ');
              console.log(`${e.at} ${e.task_id} ${e.type}${detail ? ` ${detail}` : ''}`.trim());
            }
            if (['completed', 'blocked', 'cancelled'].includes(store.task(argument).status)) break;
            if (abort.signal.aborted) break;
            await new Promise(r => setTimeout(r, 500));
          }
        } else if (command === 'events') output(store.events(argument));
        else if (command === 'recovery-status') {
          const { recoveryStatus } = await import('../src/recovery.mjs');
          const tasks = argument ? [store.task(argument)] : store.list().filter(t => !t.parentRunId && ['running', 'verifying', 'recovering'].includes(t.status));
          const statuses = []; for (const task of tasks) statuses.push(await recoveryStatus(store, task.id));
          output(argument ? statuses[0] : statuses);
        } else if (command === 'processes-sweep') {
          if (argument) throw new Error('processes-sweep no recibe argumentos');
          const { sweepOrphans } = await import('../src/process-sweep.mjs');
          const result = await sweepOrphans(store, { dataDir: data, dryRun: values['dry-run'] ?? false });
          if (values.json) output(result);
          else {
            const line = r => `${r.type === 'unit' ? r.unit : `pid ${r.pid} ${r.command}`} (${r.runId ?? '-'}): ${r.reason}`;
            console.log(`${result.dryRun ? 'Huérfanos (sin terminar)' : 'Huérfanos'}: ${result.orphans.length}. Scopes: ${result.scopes}.`);
            for (const r of result.orphans) console.log(`- ${line(r)}`);
            if (!result.dryRun) console.log(`Terminados: ${result.terminated.length}. Sobreviven: ${result.survivors.length}.`);
          }
          if (result.survivors.length) process.exitCode = 1;
        } else if (command === 'recover') {
          if (!argument) throw new Error('recover requiere el ID de tarea');
          const { recover } = await import('../src/recovery.mjs');
          const result = await recover(store, argument, { signal: abort.signal, abandon: values.abandon });
          if (values.json) output(result);
          else console.log(`${result.status === 'recovered' ? 'Recuperado' : result.status}: ${result.task.id}. Estado: ${result.task.status}.${result.evidence ? `\nEvidencia: ${result.evidence}\n${result.next}` : ''}`);
        } else if (command === 'verify') {
          if (!argument) throw new Error('verify requiere el ID de tarea recuperada');
          const { verifyRecovered } = await import('../src/recovery.mjs');
          const task = await verifyRecovered(store, argument, { artifacts: path.join(data, 'artifacts'), signal: abort.signal,
            ...(values.judge ? { judge: { model: values.model, variant: values.variant, provider } } : {}) });
          const run = store.run(task.latestRun);
          if (values.json) output({ task, run }); else console.log(renderOutcome(task, run, { detail: values.detail }));
          if (task.status !== 'completed') process.exitCode = 1;
        }
        else if (command === 'live') {
          if (!argument || !values.workspace) throw new Error('live requiere objetivo y --workspace');
          const { registerLive } = await import('../src/live.mjs');
          if (values.risk && !reasons?.length) throw new Error(`--risk ${values.risk} requiere al menos un --reason con la razón del riesgo`);
          const judged = values.risk === 'medium' || values.risk === 'high';
          if (judged && (!values.check?.length || !values.require?.length || !values.model)) throw new Error(`--risk ${values.risk} requiere al menos un --check, un --require y --model`);
          if (!judged && (values.check || values.require || values.model)) throw new Error('--check, --require y --model en live requieren --risk medium o high');
          const classification = values.risk ? { mode: values.mode ?? 'defined', risk: values.risk, reasons, ...(values.doc ? { docs: values.doc } : {}) } : undefined;
          const judge = judged ? { model: values.model, variant: values.variant, provider, requirements: values.require,
            checks: values.check.map((value, i) => ({ name: `check-${i + 1}`, argv: JSON.parse(value) })) } : undefined;
          const task = await registerLive(store, { goal: argument, workspace: path.resolve(values.workspace), artifacts: path.join(data, 'artifacts'), signal: abort.signal, classification, judge });
          const run = store.run(task.latestRun);
          if (values.json) output({ task, run }); else console.log(renderOutcome(task, run, { detail: values.detail }));
          if (task.status !== 'completed') process.exitCode = 1;
        }
        else if (command === 'cancel') output(store.cancel(argument));
        else if (command === 'revise') {
          if (!argument || !values.from) throw new Error('revise requiere ID y --from con el contrato completo');
          const expectedRevision = /^\d+$/.test(values.revision ?? '') ? Number(values.revision) : NaN;
          const revised = await store.revise(argument, JSON.parse(await readFile(values.from, 'utf8')), { expectedRevision, reason: values.reason });
          for (const warning of revised.admissionWarnings) console.error(`Phantom: aviso: ${warning}`);
          output(revised);
        }
        else if (command === 'amend') {
          if (!argument) throw new Error('amend requiere el ID de tarea');
          const int = v => v === undefined ? undefined : (/^\d+$/.test(v) ? Number(v) : NaN);
          output(store.amendBudget(argument, { maxTokens: int(values['max-tokens']), maxTurns: int(values['max-turns']), maxTools: int(values['max-tools']),
            reason: values.reason, expected: int(values.revision), expectedRevision: int(values['contract-revision']) }));
        }
        else if (command === 'run') {
          const declared = store.task(argument).contract;
          let model = values.model, variant = values.variant;
          // Contrato sin model y sin --model: el ejecutor del carril sale de phantom.models.json (sin escribir el contrato ya registrado).
          if (model === undefined && declared.model === undefined) {
            const plan = await modelPlan(declared.workspace);
            const resolved = resolveRole({ plan, lane: declared.lane, role: declared.lane === 'coordinated' ? 'children' : 'executor', risk: declared.classification?.risk, profile: declared.profile, cli: { variant } });
            if (resolved.model) { model = resolved.model; variant ??= resolved.variant ?? undefined; }
            // No se completa la escalera de un contrato ya registrado (cambiaría su comportamiento sin revisión ni admisión): solo se avisa.
            const missing = declared.lane === 'coordinated' ? (declared.coordination?.children ?? []).some(child => child.model === undefined && !child.escalation) : !declared.escalation;
            if (resolved.ladder.length > 1 && missing) console.error('Phantom: aviso: el contrato no lleva escalation y phantom.models.json declara una escalera para este carril; este run usa solo el primer peldaño. Incorpórala con phantom revise ID --from CONTRATO.json (o vuelve a crearlo con create/do/card).');
          }
          const task = await execute(store, argument, { model, variant: defaultVariant(declared.lane, variant, model ?? declared.model), provider, quota, artifacts: path.join(data, 'artifacts'), signal: abort.signal, ...communication });
          const run = task.latestRun && !task.admission ? store.run(task.latestRun) : null;
          if (values.json) output({ task, run });
          else console.log(renderOutcome(task, run, { detail: values.detail }));
          if (task.status !== 'completed') process.exitCode = 1;
        } else throw new Error(`Comando desconocido: ${command}`);
      }
    } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  }
} catch (error) { console.error(`Phantom: ${error.message}`); process.exitCode = 1; }
finally { skills?.close(); knowledge?.close(); store?.close(); }

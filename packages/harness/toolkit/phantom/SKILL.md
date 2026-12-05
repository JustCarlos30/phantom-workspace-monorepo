---
name: phantom
description: Use when the user wants Phantom tasks/cards, project decisions, on-demand procedures, or a bounded change verified by Phantom. Retrieve only the context needed for the current action. Invoke as /phantom in Claude Code, $phantom in Codex, or by skill name in OpenCode.
---

# Phantom toolkit

Use the MCP server named `phantom`. Client prefixes vary. Read tools:
`context`, `source`, `skills_resolve`, `skills_load`, `skills_resource`, `tasks`,
`memory_query`. Explicit operator writes, only when authorized:
`memory_add`/`memory_edit`/`memory_retire` (Knowledge, with expected revision) and
`conventions_register`/`conventions_integrate`; read conventions with
`conventions_query` (only `adopted` decisions are effective).

## Context when needed

- Identify the absolute Git root. Pass it as `workspace`; a project-bound
  installation can supply it by default. Keep projects and worktrees distinct.
- When project knowledge is missing, call `context` with a concrete query and
  the relevant `path`. Rules are declarations; observations are not new rules.
- Use `source` to read a returned citation while its hash remains valid.
- When a procedure or convention is missing, use `skills_resolve` by `action`
  or query, then load the exact references needed. Retrieve resources separately.
- Reuse content still in context. Preserve the returned versions/hashes. Resolve
  material conflicts instead of silently overriding the mandate.
- A skill's canonical `phantom_context`/`phantom_source` names refer to this
  server's `context`/`source` tools. Use the actual names your client exposes.
  Native file/shell tools remain subject to your client's permissions.

## Work controlled by Phantom

Before preparing a change, resolve `action: "card.prepare"` with `skills_resolve`
and load the relevant exact refs with `skills_load`. When exploring a new area or
resolving relevant uncertainty/contradiction, selectively resolve
`action: "memory.recall"`. At closure, use `action: "memory.consolidate"` for durable
findings. Load only what the current need requires, not both skills every time;
reuse instructions still in context.
If the catalog is empty or the action has no matches, explicitly report the missing
procedure: use the current mandate to record observed before/expected after,
scope, checks and approval, and return sourced memory proposals to the parent.
Do not claim a skill was loaded or memory persisted. A required contract action
with no match remains blocked; this fallback cannot bypass admission.

1. Call `tasks` with `operation: "runtime"` to obtain the installed CLI argv and
   its managed engines. Controlled execution uses **Claude Code** for `claude-code/<model>` models and **OpenCode** otherwise.
2. Use the CLI's `--help` and `references/usage.md` as needed. Define the goal,
   exact writable scope, relevant checks and model before creating/executing
   a task. Ask only for missing decisions that materially change the contract.
3. The CLI's `do`/`run` owns effects, budgets and verification. Read task state
   through `tasks` or the CLI. Report `completed` only when Phantom records it.

## Efficient orchestration

- Group related changes and conflict resolutions into one task rather than several.
- Use focused checks per task; reserve the full suite for final regression/review.
- Bundle repairs into a single task instead of successive repair rounds.
- Do not create tasks for read-only checks.
- Phantom reuses check results for identical content and does not repeat checks
  after a commit whose content is identical to the verified artifact.
- Three ways to delegate, each with a different cost:
  - **Subagent** (the client's Agent/Task): lives inside the session process,
    returns a summary, has no contract or verification and dies with the
    terminal. Use it for read-only research or short mechanical volume.
  - **Task** (`phantom create` + `run` launched by the host): a separate process
    that cold-starts an executor with a contract (goal, exact scope, checks,
    budget, optional judge). It survives the terminal. It costs ~1 min per round
    and ~7 min per card child, so use it only for controlled verification, real
    parallelism or surviving the session.
  - **Handoff** (the client's agent handoff to another terminal, usually another project or
    branch): the other session receives a brief, permissions are not widened, and
    that session decides how to verify.
- Everything visible, not everything delegated: working inline is the default and
  delegating needs a reason. Inline work is visible through the session hooks;
  delegated work is followed through its events, hanging from the session that
  launched it.
- Orchestrator duties:
  - Follow every task you open until it closes (`phantom events ID --follow`);
    when it ends, verify the result. If it is `blocked`, read `task.next` in
    `phantom show ID` and apply amend, revise, recover/verify or cancel with a reason.
  - Do not leave tasks `ready` unrun: run them, or cancel them or use
    `phantom expire --older-than Nd` if they no longer apply.
  - Shut down the processes, containers and services you launched.
- Classify by risk: declare `classification {mode: research|exploration|defined,
  risk: low|medium|high, reasons, docs}` in the contract, and use
  `phantom live --risk low|medium|high --reason T` for changes already made.
  Touching `judgeRequired` is always high risk.

For native Claude Code/Codex/OpenCode edits, use the host's normal tools and
permissions. Consulting this MCP supplies knowledge; it does not turn those
edits into a Phantom-managed run or certify their result.

These skills instruct the agent; they do not enforce approval or semantic review.
The controller enforces declared scope, budgets, checks and run state. A controlled
child reuses its existing contract: do not create tasks/runs or delegate from it.
Portable memory writes, when exposed and authorized, are distinct from controlled
executors' read-only memory access; those executors return proposals to the parent.

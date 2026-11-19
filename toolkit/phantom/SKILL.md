---
name: phantom
description: Use when the user wants Phantom tasks/cards, project decisions, on-demand procedures, or a bounded change verified by Phantom. Retrieve only the context needed for the current action. Invoke as /phantom in Claude Code, $phantom in Codex, or by skill name in OpenCode.
---

# Phantom toolkit

Use the MCP server named `phantom`. Client prefixes vary; its tools are
`context`, `source`, `skills_resolve`, `skills_load`, `skills_resource`, `tasks`.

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

For native Claude Code/Codex/OpenCode edits, use the host's normal tools and
permissions. Consulting this MCP supplies knowledge; it does not turn those
edits into a Phantom-managed run or certify their result.

These skills instruct the agent; they do not enforce approval or semantic review.
The controller enforces declared scope, budgets, checks and run state. A controlled
child reuses its existing contract: do not create tasks/runs or delegate from it.
Portable memory writes, when exposed and authorized, are distinct from controlled
executors' read-only memory access; those executors return proposals to the parent.

# Using the installed Phantom CLI

Obtain the CLI prefix with `tasks(operation: "runtime")`. It is an argv array
such as `["/path/to/node", "/path/to/phantom.mjs", "--data", "/state/phantom"]`.
Append the arguments below; quote paths and JSON if using a shell tool. The
`phantom` executable can be used directly when it is on PATH with the same data
directory.

```text
--help
inspect "question" --workspace /repo --model provider/model
do "goal" --workspace /repo --scope src/file.mjs --check '["node","--test","test/file.test.mjs"]' --protect test/file.test.mjs --model provider/model
create /path/to/contract.json
run task_ID --model provider/model
show task_ID
events task_ID
revise task_ID --from /path/to/contract.json --revision N --reason "Correct scope, checks, dependencies or model/variant"
```

`do`, `inspect` and `card` accept `--action commit.prepare` or another required
action. The controller resolves those procedures before execution. Ordinary
lookups can use the MCP skills tools without creating a task.

Use native CLI commands for explicit publication or correction:

```text
skill-publish /path/to/skill.json --global
skill-publish /path/to/convention.json --workspace /repo
memory-add /path/to/note.json --workspace /repo
memory-edit mem_ID --from /path/to/correction.json --revision N --workspace /repo
```

Publishing general/project rules is an explicit operator action. Retrieval does
not promote an inference into policy. An MCP lookup is not an acceptance check.
Controlled execution requires OpenCode (or the `claude` binary for `claude-code/<model>`) and a configured model; the toolkit's
context, skill and task-reading tools work independently of that executable.

## Revising an inactive direct task

Read `show task_ID` and copy its `contract` object to a JSON file. Change only
`scope`, `checks`, `dependencies`, `model` and/or `variant`. Pass the observed `contractRevision`
as `--revision` (legacy tasks without that field start at 1), together with a
non-empty reason. `revise` validates the complete contract, lint, judge policy
and dependency graph before an atomic compare-and-swap. A stale revision must
be re-read and reconciled; do not blindly retry with an incremented number.

Only `ready` or `blocked` direct tasks without parent/children are eligible;
active runs/leases in the workspace, recovery and terminal tasks are rejected. IDs and previous runs,
events and evidence remain intact. `contractHistory` and `task.contract_revised`
record full before/after contracts, revisions, reason and the previous run ID.
`amend` only raises limits (`--max-tokens`, `--max-turns`, `--max-tools`), requires
`--reason` and also advances `contractRevision`; `--contract-revision R` makes it
fail if the current contract revision is not R.

After revision, use `run task_ID` for a new attempt and fresh acceptance; `verify`
cannot reuse a recovered attempt from an older contract revision. All other
contract fields, including workspace, goal, budget and judge, must stay
identical. The `--revision` argument of `amend` remains the expected token limit
(it requires `--max-tokens`), whereas `revise --revision` is the contract revision.

### Authorizing model revisions

The authority is `phantom.policy.json` in the task's workspace. Alongside the
required `judgeRequired` array, it accepts an optional `engines` array of unique,
non-empty provider prefixes (letters/numbers, then letters/numbers, `.`, `_` or
`-`), for example:

```json
{"judgeRequired": ["src"], "engines": ["openai", "claude-code"]}
```

After integrating this change, the operator must add `engines` to the real policy
with the authorized providers, preserving its existing `judgeRequired` and other
authorized providers. The policy is protected: executors must not edit it.
Policies containing only `judgeRequired` keep their existing judge behavior.
The only other accepted key is `live` (`paths`, `checks`, `lowRisk`), which
assigns files to the live lane; its paths cannot overlap `judgeRequired`.

Any change to `model` or `variant` requires an explicit resulting `model` whose
provider (before the first `/`) appears exactly in `engines`. A missing policy,
missing `engines`, invalid policy or unlisted provider denies the revision.
Changing only `variant` also requires authorization; removing `model` cannot
fall back to an unspecified provider. Removing `variant` is allowed when the
explicit model's provider is authorized and restores normal variant defaults.
Provider binaries, credentials and model catalogs do not authorize revisions.
This allowlist only authorizes revisions; ordinary run engine selection retains
its existing behavior. A new `run task_ID` uses the revised model/variant.

Scope entries are exact files, including new files with missing parents.
Registration and revision never create directories. When a write is authorized,
the gate bootstraps only that file's missing ancestors, rejecting symlinks,
hardlinks, escapes and protected paths, and logs `workspace.parents_created`.
Creating missing parents securely currently requires Linux and `/proc/self/fd`;
other platforms reject missing-parent bootstrap. Existing parents still work.
The gate controls cooperative tools, not hostile external filesystem writers.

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

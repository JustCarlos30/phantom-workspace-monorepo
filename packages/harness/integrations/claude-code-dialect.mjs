export const claudeCodeDialect = {
  name: 'claude-code',
  classify(tool, args) {
    if (['Read', 'Glob', 'Grep'].includes(tool)) return { kind: 'read', path: args.file_path ?? args.path ?? '.' };
    if (tool === 'Edit' || tool === 'Write') return { kind: 'write', create: tool === 'Write', paths: () => [args.file_path] };
    if (tool === 'Bash') return args.run_in_background ? null : { kind: 'shell', command: args.command, workdir: undefined };
    if (['mcp__phantom__context', 'mcp__phantom__source'].includes(tool)) return { kind: 'knowledge' };
    for (const method of ['resolve', 'load', 'resource']) if (tool === 'mcp__phantom__skills_' + method) return { kind: 'skill', method };
    return null;
  },
};

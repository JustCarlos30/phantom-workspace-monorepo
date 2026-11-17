export const claudeCodeDialect = {
  name: 'claude-code',
  classify(tool, args) {
    if (['Read', 'Glob', 'Grep'].includes(tool)) return { kind: 'read', path: args.file_path ?? args.path ?? '.' };
    return null;
  },
};

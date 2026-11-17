import { skillToolNames, skillToolMethod } from '../../src/skills-mcp.mjs';

const readers = new Set(['read', 'glob', 'grep', 'list']);
const knowledgeTools = new Set(['phantom_context', 'phantom_source']);

export const opencodeDialect = {
  name: 'opencode',
  classify(tool, args) {
    if (tool === 'bash') return { kind: 'shell', command: args.command, workdir: args.workdir };
    if (knowledgeTools.has(tool)) return { kind: 'knowledge' };
    if (skillToolNames.has(tool)) return { kind: 'skill', method: skillToolMethod(tool) };
    if (readers.has(tool)) return { kind: 'read', path: args.filePath ?? args.path ?? '.' };
    if (tool === 'edit' || tool === 'write') return { kind: 'write', create: tool === 'write', paths: () => [args.filePath] };
    if (tool === 'apply_patch') return { kind: 'write', create: false, paths() {
      if (typeof args.patchText !== 'string' || !args.patchText.startsWith('*** Begin Patch')) throw new Error('Parche inválido');
      const paths = [...args.patchText.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(m => m[1]);
      if (!paths.length) throw new Error('Parche sin rutas identificables');
      return paths;
    } };
    return null;
  },
};

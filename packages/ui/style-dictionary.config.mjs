const isPrimitive = (token) => token.path[0] === 'prim';
const valueOf = (token) => token.$value ?? token.value;

export default {
  source: ['tokens/*.tokens.json'],
  usesDtcg: true,
  log: { verbosity: 'default' },
  hooks: {
    transforms: {
      'ph/native-number': {
        type: 'value',
        filter: (token) => token.$type === 'dimension' || token.$type === 'duration',
        transform: (token) => Number.parseFloat(String(valueOf(token))),
      },
    },
    formats: {
      'ph/native-ts': ({ dictionary }) => {
        const lines = dictionary.allTokens
          .filter((token) => !isPrimitive(token))
          .map((token) => `  ${JSON.stringify(token.name)}: ${JSON.stringify(valueOf(token))},`);
        return [
          '// Generado por style-dictionary. No editar.',
          'export const theme = {',
          ...lines,
          '} as const satisfies Readonly<Record<string, string | number>>;',
          '',
          'export type Theme = typeof theme;',
          '',
        ].join('\n');
      },
    },
  },
  platforms: {
    css: {
      prefix: 'ph',
      transforms: ['name/kebab'],
      buildPath: 'src/tokens/',
      files: [
        {
          destination: 'tokens.css',
          format: 'css/variables',
          options: {
            selector: ':root, [data-theme="dark"]',
            outputReferences: true,
          },
        },
      ],
    },
    native: {
      transforms: ['name/camel', 'ph/native-number'],
      buildPath: 'src/tokens/',
      files: [
        {
          destination: 'theme.native.ts',
          format: 'ph/native-ts',
        },
      ],
    },
  },
};

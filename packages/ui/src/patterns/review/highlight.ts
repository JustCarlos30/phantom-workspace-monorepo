/**
 * Resaltado por línea, suficiente para el prototipo: CSS, TS/TSX, JSON y MDX. Los roles son los de
 * `--ph-syntax-*`; lo que no encaja va en tinta. La app real usará el resaltador del editor.
 */
import type { CodeLanguage } from './model';

export type SyntaxRole = 'keyword' | 'string' | 'number' | 'function' | 'type' | 'comment';

export interface SyntaxToken {
  text: string;
  role?: SyntaxRole;
}

type Rule = [RegExp, SyntaxRole | ((match: string, line: string, index: number) => SyntaxRole | undefined)];

const TS_KEYWORDS =
  'import|from|export|default|const|let|var|function|return|type|interface|extends|implements|if|else|for|of|in|while|new|as|satisfies|async|await|true|false|null|undefined|class|switch|case|break|typeof|keyof|readonly';

const RULES: Record<Exclude<CodeLanguage, 'text'>, Rule[]> = {
  css: [
    [/\/\*.*?(?:\*\/|$)|^\s*\*.*$/y, 'comment'],
    [/"[^"]*"|'[^']*'/y, 'string'],
    [/@[\w-]+|!important/y, 'keyword'],
    [/--[\w-]+/y, 'type'],
    [/[\w-]+(?=\()/y, 'function'],
    [/-?(?:\d+\.?\d*|\.\d+)(?:%|[a-z]+)?/y, 'number'],
  ],
  ts: [
    [/\/\/.*$|\/\*.*?(?:\*\/|$)|^\s*\*.*$/y, 'comment'],
    [/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/y, 'string'],
    [new RegExp(`\\b(?:${TS_KEYWORDS})\\b`, 'y'), 'keyword'],
    [/(?<=<\/?)[A-Za-z][\w.]*/y, 'type'],
    [/\b\d+(?:\.\d+)?\b/y, 'number'],
    [/[A-Za-z_$][\w$]*(?=\()/y, 'function'],
    [/\b[A-Z][\w$]*\b/y, 'type'],
  ],
  json: [
    [/"(?:[^"\\]|\\.)*"(?=\s*:)/y, 'type'],
    [/"(?:[^"\\]|\\.)*"/y, 'string'],
    [/\b(?:true|false|null)\b/y, 'keyword'],
    [/-?\d+(?:\.\d+)?/y, 'number'],
  ],
  mdx: [
    [/^#{1,6} .*$/y, 'keyword'],
    [/`[^`]*`/y, 'string'],
    [/(?<=<\/?)[A-Z][\w.]*/y, 'type'],
    [/\b(?:import|from|export)\b/y, 'keyword'],
    [/'[^']*'/y, 'string'],
  ],
};

/** Parte una línea en tramos con su rol. Lo que no encaja queda sin rol (tinta). */
export function highlight(text: string, language: CodeLanguage): SyntaxToken[] {
  if (language === 'text' || !text) return [{ text }];
  const rules = RULES[language];
  const tokens: SyntaxToken[] = [];
  let plain = '';
  let index = 0;
  outer: while (index < text.length) {
    for (const [pattern, role] of rules) {
      pattern.lastIndex = index;
      const match = pattern.exec(text);
      if (match && match[0].length > 0) {
        if (plain) {
          tokens.push({ text: plain });
          plain = '';
        }
        tokens.push({ text: match[0], role: typeof role === 'function' ? role(match[0], text, index) : role });
        index += match[0].length;
        continue outer;
      }
    }
    /* Avanza una palabra entera para que «item» no empiece una regla a mitad («tem(»). */
    const word = /[\w$-]+|./y;
    word.lastIndex = index;
    const chunk = word.exec(text)![0];
    plain += chunk;
    index += chunk.length;
  }
  if (plain) tokens.push({ text: plain });
  return tokens;
}

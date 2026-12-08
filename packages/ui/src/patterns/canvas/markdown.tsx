import { Fragment, type ReactNode } from 'react';
import { Icon } from '../../components/Icon/Icon';

/**
 * Markdown de las notas, sin HTML crudo: títulos, párrafos, listas, tareas, citas, código, negrita,
 * cursiva, código en línea y enlaces. Lo que no reconoce se queda como texto. En la app irá el mismo
 * renderizador que el hilo de la sesión; aquí basta para que la nota se lea como se escribió.
 */

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const at = match.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const token = match[0];
    const id = `${key}-${at}`;
    if (match[1]) out.push(<code key={id}>{token.slice(1, -1)}</code>);
    else if (match[2]) out.push(<strong key={id}>{token.slice(2, -2)}</strong>);
    else if (match[3]) out.push(<em key={id}>{token.slice(1, -1)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token) ?? [];
      out.push(
        <a key={id} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      );
    }
    last = at + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: { text: string; task?: boolean; done?: boolean }[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
const isRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (line.startsWith('```')) {
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? '').startsWith('```')) body.push(lines[index++] ?? '');
      index += 1;
      blocks.push({ type: 'code', text: body.join('\n') });
      continue;
    }
    if (line.includes('|') && isRule(lines[index + 1] ?? '')) {
      const head = cells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && (lines[index] ?? '').includes('|') && (lines[index] ?? '').trim()) rows.push(cells(lines[index++] ?? ''));
      blocks.push({ type: 'table', head, rows });
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1]?.length ?? 1, text: heading[2] ?? '' });
      index += 1;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: { text: string; task?: boolean; done?: boolean }[] = [];
      while (index < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[index] ?? '')) {
        const raw = (lines[index] ?? '').replace(/^\s*([-*]|\d+\.)\s+/, '');
        const task = /^\[([ x])\]\s+(.*)$/.exec(raw);
        items.push(task ? { text: task[2] ?? '', task: true, done: task[1] === 'x' } : { text: raw });
        index += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      while (index < lines.length && (lines[index] ?? '').startsWith('>')) body.push((lines[index++] ?? '').replace(/^>\s?/, ''));
      blocks.push({ type: 'quote', text: body.join(' ') });
      continue;
    }
    const body: string[] = [];
    while (index < lines.length && (lines[index] ?? '').trim() && !/^(#{1,3}\s|```|>|\s*([-*]|\d+\.)\s)/.test(lines[index] ?? '')) body.push(lines[index++] ?? '');
    blocks.push({ type: 'paragraph', text: body.join(' ') });
  }
  return blocks;
}

/** Solo el formato en línea (negrita, cursiva, código, enlaces): para una línea de la interfaz que no admite bloques. */
export function InlineMarkdown({ source }: { source: string }) {
  return <>{inline(source, 'i')}</>;
}

/** Pinta el Markdown con elementos React. `limit` corta en N bloques (banda media). */
export function Markdown({ source, limit, className }: { source: string; limit?: number; className?: string }) {
  const blocks = parseMarkdown(source).slice(0, limit);
  return (
    <div className={className}>
      {blocks.map((block, i) => {
        const key = `b${i}`;
        switch (block.type) {
          case 'heading': {
            const Tag = block.level === 1 ? 'h4' : block.level === 2 ? 'h5' : 'h6';
            return <Tag key={key}>{inline(block.text, key)}</Tag>;
          }
          case 'paragraph':
            return <p key={key}>{inline(block.text, key)}</p>;
          case 'quote':
            return <blockquote key={key}>{inline(block.text, key)}</blockquote>;
          case 'code':
            return <pre key={key}>{block.text}</pre>;
          case 'table':
            return (
              <div key={key} data-table="">
                <table>
                  <thead>
                    <tr>
                      {block.head.map((cell, j) => (
                        <th key={`${key}-h${j}`}>{inline(cell, `${key}-h${j}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={`${key}-r${r}`}>
                        {row.map((cell, j) => (
                          <td key={`${key}-r${r}c${j}`}>{inline(cell, `${key}-r${r}c${j}`)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={key} data-tasks={block.items.some((item) => item.task) || undefined}>
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`} data-done={item.done || undefined}>
                    {item.task ? (
                      <Fragment>
                        <span role="img" aria-label={item.done ? 'Hecha' : 'Pendiente'} data-done={item.done || undefined}>
                          {item.done ? <Icon name="check" size="sm" /> : null}
                        </span>{' '}
                      </Fragment>
                    ) : null}
                    {inline(item.text, `${key}-${j}`)}
                  </li>
                ))}
              </Tag>
            );
          }
        }
      })}
    </div>
  );
}

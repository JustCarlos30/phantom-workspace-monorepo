/// <reference types="vite/client" />
import { useState } from 'react';
import type { CSSProperties } from 'react';
import primitive from '../../tokens/primitive.tokens.json';
import semantic from '../../tokens/semantic.tokens.json';
import styles from './TokenTable.module.css';

interface RawToken {
  path: string[];
  value: string | number;
  type: string;
  description: string;
}

const flatten = (node: unknown, path: string[], out: RawToken[]): RawToken[] => {
  if (typeof node !== 'object' || node === null) return out;
  const record = node as Record<string, unknown>;
  if ('$value' in record) {
    out.push({
      path,
      value: record['$value'] as string | number,
      type: String(record['$type'] ?? ''),
      description: String(record['$description'] ?? ''),
    });
    return out;
  }
  for (const [key, child] of Object.entries(record)) {
    if (!key.startsWith('$')) flatten(child, [...path, key], out);
  }
  return out;
};

const primitives = flatten(primitive, [], []);
const semantics = flatten(semantic, [], []);
const byPath = new Map(
  [...primitives, ...semantics].map((token) => [token.path.join('.'), token] as const),
);

const ALIAS = /\{([^}]+)\}/g;

const resolve = (value: string | number): string => {
  if (typeof value === 'number') return String(value);
  return value.replace(ALIAS, (_, ref: string) => {
    const target = byPath.get(ref);
    return target ? resolve(target.value) : ref;
  });
};

const kebab = (segment: string) => segment.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const cssName = (path: string[]) => `--ph-${path.map(kebab).join('-')}`;

const matches = (token: RawToken, prefixes: string[]) => {
  const dotted = token.path.join('.');
  return prefixes.some((prefix) => dotted === prefix || dotted.startsWith(`${prefix}.`));
};

const Swatch = ({ token, name }: { token: RawToken; name: string }) => {
  const ref = `var(${name})`;
  const [root, , leaf] = token.path;
  if (token.type === 'color') {
    return <span className={styles['swatch-color']} style={{ background: ref }} />;
  }
  if (root === 'radius') {
    return <span className={styles['swatch-radius']} style={{ borderRadius: ref }} />;
  }
  if (root === 'shadow') {
    return <span className={styles['swatch-shadow']} style={{ boxShadow: ref }} />;
  }
  if (token.type === 'dimension' && root === 'type') {
    if (leaf === 'size') {
      return (
        <span className={styles['swatch-text']} style={{ fontSize: ref }}>
          Aa
        </span>
      );
    }
    return <span className={styles['swatch-none']}>—</span>;
  }
  if (token.type === 'dimension') {
    return <span className={styles['swatch-bar']} style={{ width: ref }} />;
  }
  if (token.type === 'fontFamily') {
    return (
      <span className={styles['swatch-text']} style={{ fontFamily: ref }}>
        Aa
      </span>
    );
  }
  if (token.type === 'fontWeight') {
    return (
      <span className={styles['swatch-text']} style={{ fontWeight: ref } as CSSProperties}>
        Aa
      </span>
    );
  }
  return <span className={styles['swatch-none']}>—</span>;
};

const CopyName = ({ name }: { name: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(name).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <button type="button" className={styles.copy} onClick={copy} title="Copiar variable CSS">
      <code>{name}</code>
      <span className={styles['copy-state']}>{copied ? 'Copiado' : 'Copiar'}</span>
    </button>
  );
};

export interface TokenTableProps {
  /** Rutas de grupo (p. ej. "color.text") a mostrar. */
  groups: string[];
}

export const TokenTable = ({ groups }: TokenTableProps) => {
  const tokens = semantics.filter((token) => matches(token, groups));
  const available = [...new Set(tokens.map((token) => token.path.slice(0, -1).join('.')))];
  const [active, setActive] = useState<string | null>(null);
  const visible = active ? tokens.filter((token) => token.path.slice(0, -1).join('.') === active) : tokens;

  return (
    <div className={styles.root}>
      {available.length > 1 && (
        <div className={styles.filters} role="group" aria-label="Filtrar por grupo">
          <button
            type="button"
            className={styles.chip}
            aria-pressed={active === null}
            onClick={() => setActive(null)}
          >
            Todos
          </button>
          {available.map((group) => (
            <button
              key={group}
              type="button"
              className={styles.chip}
              aria-pressed={active === group}
              onClick={() => setActive(group)}
            >
              {group}
            </button>
          ))}
        </div>
      )}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Muestra</th>
            <th scope="col">Variable CSS</th>
            <th scope="col">Valor resuelto</th>
            <th scope="col">Alias</th>
            <th scope="col">Descripción</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((token) => {
            const name = cssName(token.path);
            const alias = typeof token.value === 'string' ? token.value.match(ALIAS) : null;
            return (
              <tr key={name}>
                <td>
                  <Swatch token={token} name={name} />
                </td>
                <td>
                  <CopyName name={name} />
                </td>
                <td>
                  <code>{resolve(token.value)}</code>
                </td>
                <td>{alias ? <code>{alias.map((a) => a.slice(1, -1)).join(', ')}</code> : '—'}</td>
                <td>{token.description}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const channel = (hex: string, start: number) => {
  const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const grade = (value: number) => {
  if (value >= 7) return 'AAA';
  if (value >= 4.5) return 'AA';
  if (value >= 3) return 'Solo texto grande / UI';
  return 'No cumple';
};

const hexOf = (dotted: string) => {
  const token = byPath.get(dotted);
  return token ? resolve(token.value) : '#000000';
};

export interface ContrastTableProps {
  /** Token semántico de fondo (por defecto la superficie base). */
  background?: string;
  /** Tokens semánticos de texto a evaluar. */
  foregrounds: string[];
}

export const ContrastTable = ({ background = 'color.surface.default', foregrounds }: ContrastTableProps) => {
  const bg = hexOf(background);
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">Muestra</th>
          <th scope="col">Token</th>
          <th scope="col">Valor</th>
          <th scope="col">Contraste</th>
          <th scope="col">WCAG</th>
        </tr>
      </thead>
      <tbody>
        {foregrounds.map((dotted) => {
          const fg = hexOf(dotted);
          const value = ratio(fg, bg);
          return (
            <tr key={dotted}>
              <td>
                <span
                  className={styles['contrast-sample']}
                  style={{ color: `var(${cssName(dotted.split('.'))})`, background: `var(${cssName(background.split('.'))})` }}
                >
                  Aa Texto
                </span>
              </td>
              <td>
                <code>{cssName(dotted.split('.'))}</code>
              </td>
              <td>
                <code>{fg}</code> sobre <code>{bg}</code>
              </td>
              <td>{value.toFixed(2)}:1</td>
              <td>{grade(value)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

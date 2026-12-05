import type { ReactNode } from 'react';

interface Props {
  value: unknown;
  /** Keys whose line gets a highlight (e.g. alg, kid). */
  highlight?: string[];
  /** Keys whose value is a value that changed after tampering. */
  changed?: string[];
  /** Readable note shown after a key's value, e.g. iat as a date. */
  notes?: Record<string, string>;
}

/** Small dependency-free pretty printer with syntax colors for decoded JWT parts. */
export function JsonView({ value, highlight = [], changed = [], notes = {} }: Props) {
  return (
    <pre className="json" tabIndex={0}>
      <code>{render(value, 0, { highlight, changed, notes })}</code>
    </pre>
  );
}

interface Ctx {
  highlight: string[];
  changed: string[];
  notes: Record<string, string>;
}

const pad = (depth: number) => '  '.repeat(depth);

function scalar(v: unknown): ReactNode {
  if (typeof v === 'string') return <span className="j-str">{JSON.stringify(v)}</span>;
  if (typeof v === 'number') return <span className="j-num">{v}</span>;
  if (typeof v === 'boolean' || v === null) return <span className="j-lit">{String(v)}</span>;
  return String(v);
}

function render(v: unknown, depth: number, ctx: Ctx): ReactNode {
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]';
    return (
      <>
        {'[\n'}
        {v.map((item, i) => (
          <span key={i}>
            {pad(depth + 1)}
            {render(item, depth + 1, ctx)}
            {i < v.length - 1 ? ',' : ''}
            {'\n'}
          </span>
        ))}
        {pad(depth)}]
      </>
    );
  }
  if (v && typeof v === 'object') {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return (
      <>
        {'{\n'}
        {entries.map(([k, val], i) => {
          const cls = ctx.changed.includes(k) ? 'j-line changed' : ctx.highlight.includes(k) ? 'j-line hl' : 'j-line';
          return (
            <span key={k}>
              {pad(depth + 1)}
              <span className={cls}>
                <span className="j-key">{JSON.stringify(k)}</span>: {render(val, depth + 1, ctx)}
              </span>
              {i < entries.length - 1 ? ',' : ''}
              {ctx.notes[k] && <span className="j-note">{`  // ${ctx.notes[k]}`}</span>}
              {'\n'}
            </span>
          );
        })}
        {pad(depth)}
        {'}'}
      </>
    );
  }
  return scalar(v);
}

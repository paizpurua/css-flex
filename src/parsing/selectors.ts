const MAX_COMBINATIONS = 8;

/** Splits a selector list on top-level commas (ignores commas inside (), [], {} and strings). */
export function splitSelectorList(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let current = '';
  for (const ch of selector) {
    if (quote) {
      if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Resolves a nested selector against its parent, the way Sass/Less do (`&`, descendant, lists).
 * Used for display only: it never influences which text gets edited.
 */
export function resolveSelector(parent: string | undefined, child: string): string {
  const c = child.trim().replace(/\s+/g, ' ');
  if (!parent) return c;
  // Interpolation cannot be resolved statically: show it as written.
  if (c.includes('#{') || c.includes('@{')) return `${parent} ${c}`;
  const parents = splitSelectorList(parent);
  const children = splitSelectorList(c);
  if (parents.length * children.length > MAX_COMBINATIONS) return `${parent} ${c}`;
  const out: string[] = [];
  for (const p of parents) {
    for (const ch of children) out.push(ch.includes('&') ? ch.replace(/&/g, p) : `${p} ${ch}`);
  }
  return out.join(', ');
}

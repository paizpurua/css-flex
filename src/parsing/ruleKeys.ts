import { ParsedRule } from './types';

/**
 * Stable identity of a selector rule: its resolved selector plus how many earlier rules in the document
 * have the same one. Unlike offsets it survives edits to declarations, so it can be stored in the webview.
 */
export function ruleKey(rules: readonly ParsedRule[], rule: ParsedRule): string | undefined {
  let occurrence = 0;
  for (const r of rules) {
    if (r.kind !== 'rule' || r.fullSelector !== rule.fullSelector) continue;
    if (r === rule) return JSON.stringify([rule.fullSelector, occurrence]);
    occurrence++;
  }
  return undefined;
}

/** Parses a key produced by ruleKey; keys come from the webview, so anything malformed yields undefined. */
export function findRuleByKey(rules: readonly ParsedRule[], key: string): ParsedRule | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(key);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed) || typeof parsed[0] !== 'string' || typeof parsed[1] !== 'number') return undefined;
  const [selector, wanted] = parsed as [string, number];
  let occurrence = 0;
  for (const r of rules) {
    if (r.kind !== 'rule' || r.fullSelector !== selector) continue;
    if (occurrence === wanted) return r;
    occurrence++;
  }
  return undefined;
}

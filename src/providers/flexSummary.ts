import { ParsedRule } from '../parsing/types';

/** Short description of a flex container for CodeLens, e.g. "row · space-between · gap 8px". */
export function summarizeFlexRule(rule: ParsedRule): string {
  const last = (prop: string): string | undefined =>
    rule.declarations.filter((d) => d.prop === prop).pop()?.value.trim();
  const parts = [last('flex-direction') ?? 'row'];
  const justify = last('justify-content');
  if (justify) parts.push(justify);
  const gap = last('gap');
  if (gap) parts.push(`gap ${gap}`);
  return parts.join(' · ');
}

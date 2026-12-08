export interface DocChange {
  readonly rangeOffset: number;
  readonly rangeLength: number;
  readonly text: string;
}

/**
 * Moves a rule anchor (the offset right after its '{') through a set of document changes.
 * Returns undefined when a change straddles the anchor and its position can no longer be trusted.
 */
export function mapAnchor(anchor: number, changes: readonly DocChange[]): number | undefined {
  let delta = 0;
  for (const c of changes) {
    const start = c.rangeOffset;
    const end = c.rangeOffset + c.rangeLength;
    if (start < anchor && end > anchor) return undefined;
    // Text typed exactly at the anchor lands inside the rule body, so the anchor stays put.
    if (end < anchor || (end === anchor && start < anchor)) delta += c.text.length - c.rangeLength;
  }
  return anchor + delta;
}

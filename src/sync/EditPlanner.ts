import { ParsedRule } from '../parsing/types';
import { splitSelectorList } from '../parsing/selectors';

/** A single text replacement expressed in offsets of the ORIGINAL text. */
export interface PlannedEdit {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

/**
 * Pure functions that turn "set / remove property" intents into minimal text edits.
 * They never reserialize the AST: only the exact ranges involved are touched, so
 * comments, formatting and every other rule stay byte-for-byte identical.
 */

export function planSetProperty(text: string, rule: ParsedRule, prop: string, value: string): PlannedEdit[] {
  const matches = rule.declarations.filter((d) => d.prop === prop);
  const effective = matches[matches.length - 1]; // the last declaration wins in CSS
  if (effective) {
    if (effective.value === value) return [];
    return [{ start: effective.valueRange.start, end: effective.valueRange.end, newText: value }];
  }
  return planInsert(text, rule, prop, value);
}

export function planRemoveProperty(text: string, rule: ParsedRule, prop: string): PlannedEdit[] {
  const edits: PlannedEdit[] = [];
  for (const decl of rule.declarations) {
    if (decl.prop !== prop) continue;
    const ls = lineStartOf(text, decl.range.start);
    const le = lineEndOf(text, decl.range.end);
    const before = text.slice(ls, decl.range.start);
    const after = text.slice(decl.range.end, le);
    if (before.trim() === '' && after.trim() === '') {
      // The declaration owns its line: remove the whole line, including its line break.
      edits.push({ start: ls, end: Math.min(le + 1, text.length), newText: '' });
    } else {
      const extraSpace = text[decl.range.end] === ' ' ? 1 : 0;
      edits.push({ start: decl.range.start, end: decl.range.end + extraSpace, newText: '' });
    }
  }
  return edits;
}

/**
 * Creates an empty rule `<container selector> > :nth-child(n) { }` right after the container, at its level,
 * so that relative selectors (`&__body`) keep resolving the same way as the container's.
 * Returns the edit and the offset of the new rule's body, which identifies it once the edit is applied.
 */
export function planCreateChildRule(
  text: string,
  container: ParsedRule,
  index: number
): { edit: PlannedEdit; bodyStart: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const ruleIndent = leadingWhitespace(text, container.range.start);
  const selector = splitSelectorList(container.selector)
    .map((part) => `${part} > :nth-child(${index})`)
    .join(', ');
  const head = `${eol}${ruleIndent}${selector} {`;
  const at = container.range.end;
  return {
    edit: { start: at, end: at, newText: `${head}${eol}${ruleIndent}}` },
    bodyStart: at + head.length,
  };
}

function planInsert(text: string, rule: ParsedRule, prop: string, value: string): PlannedEdit[] {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  // Declarations go before any nested block (Sass warns about declarations that follow nested rules).
  const nestedStart = rule.nestedStart ?? Infinity;
  const leading = rule.declarations.filter((d) => d.range.start < nestedStart);
  const last = leading[leading.length - 1];
  const body = text.slice(rule.bodyRange.start, rule.bodyRange.end);
  const singleLine = !/[\r\n]/.test(body);
  const ruleIndent = leadingWhitespace(text, rule.range.start);

  if (last) {
    const decl = `${prop}${last.between}${value}`;
    const terminator = last.hasSemicolon ? ';' : ''; // keep the file's "no final semicolon" style
    let insertAt = last.range.end;
    let newText: string;
    if (singleLine) {
      newText = ` ${decl}${terminator}`;
    } else {
      newText = `${eol}${leadingWhitespace(text, last.range.start)}${decl}${terminator}`;
      insertAt = afterTrailingComment(text, insertAt); // keep a same-line comment with its declaration
    }
    if (last.hasSemicolon) return [{ start: insertAt, end: insertAt, newText }];
    // The previous last declaration lacked its ';': it needs one now that it is no longer last.
    if (insertAt === last.contentEnd) return [{ start: insertAt, end: insertAt, newText: `;${newText}` }];
    return [
      { start: last.contentEnd, end: last.contentEnd, newText: ';' },
      { start: insertAt, end: insertAt, newText },
    ];
  }

  const decl = `${prop}${rule.declarations[0]?.between ?? ': '}${value};`;
  const indent = firstChildIndent(body) ?? ruleIndent + detectIndentUnit(text);
  if (body.trim() === '') {
    return [
      {
        start: rule.bodyRange.start,
        end: rule.bodyRange.end,
        newText: `${eol}${indent}${decl}${eol}${ruleIndent}`,
      },
    ];
  }
  const insertAt = singleLine ? rule.bodyRange.start : afterTrailingComment(text, rule.bodyRange.start);
  return [{ start: insertAt, end: insertAt, newText: singleLine ? ` ${decl}` : `${eol}${indent}${decl}` }];
}

const COMMENT_TAIL = /^\s*(\/\*[^]*?\*\/|\/\/.*)\s*$/;

/** If the rest of the line is only a comment, returns the end of that line; otherwise `pos`. */
function afterTrailingComment(text: string, pos: number): number {
  const lineEnd = trimCarriageReturn(text, lineEndOf(text, pos));
  return lineEnd >= pos && COMMENT_TAIL.test(text.slice(pos, lineEnd)) ? lineEnd : pos;
}

/** Indentation of the first non-blank line after the one holding '{'. */
function firstChildIndent(body: string): string | undefined {
  const lines = body.split(/\r?\n/).slice(1);
  const first = lines.find((l) => l.trim() !== '');
  return first === undefined ? undefined : /^[ \t]*/.exec(first)![0];
}

function lineStartOf(text: string, offset: number): number {
  return offset === 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1;
}

function lineEndOf(text: string, offset: number): number {
  const i = text.indexOf('\n', offset);
  return i === -1 ? text.length : i;
}

function trimCarriageReturn(text: string, lineEnd: number): number {
  return lineEnd > 0 && text[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd;
}

function leadingWhitespace(text: string, offset: number): string {
  const line = text.slice(lineStartOf(text, offset), offset);
  return /^[ \t]*/.exec(line)![0];
}

/** Infers one indentation level from the document itself (tab, or the smallest space indent). */
export function detectIndentUnit(text: string): string {
  let min = Infinity;
  for (const line of text.split(/\r?\n/, 500)) {
    const m = /^([ \t]+)[^\s*]/.exec(line);
    if (!m) continue;
    if (m[1].startsWith('\t')) return '\t';
    min = Math.min(min, m[1].length);
  }
  return Number.isFinite(min) ? ' '.repeat(min) : '  ';
}

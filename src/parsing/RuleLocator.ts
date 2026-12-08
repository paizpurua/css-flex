import { AtRule, ChildNode, Container, Declaration, Root, Rule } from 'postcss';
import { FLEX_RELATED_PROPS } from '../model/FlexContainerConfig';
import { parseStyles } from './parsers';
import { resolveSelector } from './selectors';
import { IRuleLocator, ParsedDeclaration, ParsedRule, StyleSyntax } from './types';

/** Files above this size are not analysed: parsing them on every cursor move would hurt the editor. */
export const MAX_PARSE_LENGTH = 2_000_000;

/** At-rules that never hold the declarations of the enclosing selector. */
const NON_SCOPE_AT_RULES = new Set(['keyframes', '-webkit-keyframes', 'font-face', 'page', 'counter-style', 'property']);

interface Scope {
  /** Resolved selector of the closest enclosing rule. */
  readonly selector: string | undefined;
  readonly insideRule: boolean;
}

type BlockNode = Rule | AtRule;

export class RuleLocator implements IRuleLocator {
  private cache: { text: string; syntax: StyleSyntax; root: Root | undefined } | undefined;

  locateFlexRule(text: string, offset: number, syntax: StyleSyntax): ParsedRule | undefined {
    return this.locate(text, offset, syntax, isFlexRule);
  }

  locateRuleAt(text: string, offset: number, syntax: StyleSyntax): ParsedRule | undefined {
    return this.locate(text, offset, syntax, () => true);
  }

  listRules(text: string, syntax: StyleSyntax): readonly ParsedRule[] {
    const root = this.parse(text, syntax);
    if (!root) return [];
    const out: ParsedRule[] = [];
    this.collect(root, text, 0, { selector: undefined, insideRule: false }, out);
    return out;
  }

  private collect(container: Container, text: string, depth: number, scope: Scope, out: ParsedRule[]): void {
    container.each((node: ChildNode) => {
      if (node.type === 'rule') {
        if (isPropertyGroup(node.selector)) return undefined;
        const full = resolveSelector(scope.selector, node.selector);
        out.push(toParsedRule(node, text, depth, node.selector, full, 'rule'));
        this.collect(node, text, depth + 1, { selector: full, insideRule: true }, out);
      } else if (node.type === 'atrule' && node.nodes) {
        if (NON_SCOPE_AT_RULES.has(node.name.toLowerCase())) return undefined; // keyframe steps are not selectors
        let nextDepth = depth;
        if (isDeclarationScope(node, scope)) {
          const label = `@${node.name} ${node.params}`.trim();
          const full = scope.selector ? `${scope.selector} ${label}` : label;
          out.push(toParsedRule(node, text, depth, label, full, 'at-rule'));
          nextDepth = depth + 1;
        }
        this.collect(node, text, nextDepth, scope, out);
      }
      return undefined;
    });
  }

  private locate(
    text: string,
    offset: number,
    syntax: StyleSyntax,
    accept: (rule: ParsedRule) => boolean
  ): ParsedRule | undefined {
    const root = this.parse(text, syntax);
    if (!root) return undefined;
    let best: ParsedRule | undefined;
    this.walk(root, text, offset, 0, { selector: undefined, insideRule: false }, (rule) => {
      // Visited outside-in, so the last accepted rule is the innermost one.
      if (accept(rule)) best = rule;
    });
    return best;
  }

  /** Single-entry cache: selection changes and refreshes re-query the same text many times. */
  private parse(text: string, syntax: StyleSyntax): Root | undefined {
    if (this.cache && this.cache.syntax === syntax && this.cache.text === text) return this.cache.root;
    let root: Root | undefined;
    if (text.length <= MAX_PARSE_LENGTH) {
      try {
        root = parseStyles(text, syntax);
      } catch {
        root = undefined; // the user may be typing incomplete code: that is not an error
      }
    }
    this.cache = { text, syntax, root };
    return root;
  }

  private walk(
    container: Container,
    text: string,
    offset: number,
    depth: number,
    scope: Scope,
    onRule: (rule: ParsedRule) => void
  ): void {
    container.each((node: ChildNode) => {
      if (node.type === 'rule') {
        if (isPropertyGroup(node.selector)) return undefined; // SCSS `font: { family: x }`
        const range = nodeRange(node);
        if (range && offset >= range.start && offset <= range.end) {
          const full = resolveSelector(scope.selector, node.selector);
          onRule(toParsedRule(node, text, depth, node.selector, full, 'rule'));
          this.walk(node, text, offset, depth + 1, { selector: full, insideRule: true }, onRule);
        }
      } else if (node.type === 'atrule' && node.nodes) {
        const range = nodeRange(node);
        if (range && offset >= range.start && offset <= range.end) {
          let nextDepth = depth;
          if (isDeclarationScope(node, scope)) {
            const label = `@${node.name} ${node.params}`.trim();
            const full = scope.selector ? `${scope.selector} ${label}` : label;
            onRule(toParsedRule(node, text, depth, label, full, 'at-rule'));
            nextDepth = depth + 1;
          }
          this.walk(node, text, offset, nextDepth, scope, onRule);
        }
      }
      return undefined;
    });
  }
}

export function isFlexRule(rule: ParsedRule): boolean {
  return rule.declarations.some(
    (d) =>
      (d.prop === 'display' && /^(inline-)?flex$/i.test(d.value.trim())) || FLEX_RELATED_PROPS.has(d.prop)
  );
}

/** SCSS nested properties look like rules ("font:" or "font: bold") but are not selectors. */
function isPropertyGroup(selector: string): boolean {
  return /^[a-z-]+:(\s.*)?$/i.test(selector.trim());
}

/**
 * A nested @media / @include x { } / @if / LESS detached ruleset holds the declarations of the enclosing
 * selector, and a SCSS @mixin body holds declarations of its own: both behave like a rule for editing.
 */
function isDeclarationScope(node: AtRule, scope: Scope): boolean {
  const name = node.name.toLowerCase();
  if (NON_SCOPE_AT_RULES.has(name)) return false;
  if (!scope.insideRule && name !== 'mixin') return false;
  const children = node.nodes ?? [];
  return children.length === 0 || children.some((c) => c.type === 'decl');
}

function nodeRange(node: Rule | AtRule | Declaration): { start: number; end: number } | undefined {
  const s = node.source?.start?.offset;
  const e = node.source?.end?.offset;
  if (s === undefined || e === undefined) return undefined;
  // postcss >= 8.5: end.offset is exclusive (it points just past the last character).
  return { start: s, end: e };
}

/**
 * Offset of the '{' that opens the block. The selector itself may contain braces (`#{$x}-a {`),
 * so we first compute it from postcss raws and fall back to an interpolation-aware scan.
 */
function findOpeningBrace(node: BlockNode, text: string, start: number): number {
  let guess: number;
  if (node.type === 'rule') {
    guess = start + (node.raws.selector?.raw ?? node.selector).length + (node.raws.between ?? '').length;
  } else {
    guess =
      start +
      1 +
      node.name.length +
      (node.raws.afterName ?? '').length +
      (node.raws.params?.raw ?? node.params).length +
      (node.raws.between ?? '').length;
  }
  if (text[guess] === '{') return guess;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') {
      if (text[i - 1] === '#' || text[i - 1] === '@') {
        const close = text.indexOf('}', i);
        if (close < 0) break;
        i = close;
        continue;
      }
      return i;
    }
  }
  return start;
}

function toParsedRule(
  node: BlockNode,
  text: string,
  depth: number,
  selector: string,
  fullSelector: string,
  kind: 'rule' | 'at-rule'
): ParsedRule {
  const range = nodeRange(node)!;
  const open = findOpeningBrace(node, text, range.start);
  const bodyStart = open + 1;
  const bodyEnd = Math.max(bodyStart, range.end - 1);
  const declarations: ParsedDeclaration[] = [];
  let nestedStart: number | undefined;
  let usesMixins = false;
  node.each((child) => {
    if (child.type === 'decl') {
      const d = toDeclaration(child, text);
      if (d) declarations.push(d);
    } else if (child.type === 'atrule') {
      if (child.name === 'include' || (child as unknown as { mixin?: boolean }).mixin === true) usesMixins = true;
      if (child.nodes && nestedStart === undefined) nestedStart = child.source?.start?.offset;
    } else if (child.type === 'rule' && !isPropertyGroup(child.selector) && nestedStart === undefined) {
      nestedStart = child.source?.start?.offset;
    }
    return undefined;
  });
  return {
    kind,
    selector,
    fullSelector,
    usesMixins,
    nestedStart,
    range,
    bodyRange: { start: bodyStart, end: bodyEnd },
    declarations,
    depth,
  };
}

function toDeclaration(decl: Declaration, text: string): ParsedDeclaration | undefined {
  const r = nodeRange(decl);
  if (!r) return undefined;
  const between = decl.raws.between ?? ':';
  const valueStart = r.start + decl.prop.length + between.length;
  const rawValue = decl.raws.value?.raw ?? decl.value;
  const valueEnd = valueStart + rawValue.length;
  const importantLength = decl.important ? (decl.raws.important ?? ' !important').length : 0;
  return {
    prop: decl.prop.toLowerCase(),
    value: decl.value,
    important: Boolean(decl.important),
    between,
    range: { start: r.start, end: r.end },
    valueRange: { start: valueStart, end: valueEnd },
    contentEnd: valueEnd + importantLength,
    hasSemicolon: text[r.end - 1] === ';',
  };
}

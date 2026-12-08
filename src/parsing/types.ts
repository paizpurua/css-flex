export type StyleSyntax = 'css' | 'scss' | 'less';

/** Range of character offsets [start, end) within the document. */
export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface ParsedDeclaration {
  readonly prop: string;
  readonly value: string;
  readonly important: boolean;
  /** Raw text between the property name and the value, e.g. ": " or ":". */
  readonly between: string;
  /** Whole declaration, including its trailing ';' when present. */
  readonly range: TextRange;
  /** Exact value range (excludes '!important'). */
  readonly valueRange: TextRange;
  /** Offset right after the value and any '!important', before the ';'. */
  readonly contentEnd: number;
  readonly hasSemicolon: boolean;
}

export interface ParsedRule {
  /** 'rule' for a selector block; 'at-rule' for a nested @media/@include/@if/@mixin scope that holds declarations. */
  readonly kind: 'rule' | 'at-rule';
  /** Selector exactly as written (or "@media (...)" for an at-rule scope). */
  readonly selector: string;
  /** Selector resolved against its parents, e.g. ".card__body". Display only. */
  readonly fullSelector: string;
  /** True when the rule calls mixins (@include / LESS mixin calls) whose output cannot be analysed. */
  readonly usesMixins: boolean;
  /** Offset where the first nested block starts; declarations are inserted before it. */
  readonly nestedStart: number | undefined;
  /** Whole rule, from selector to the closing '}'. */
  readonly range: TextRange;
  /** Content between '{' and '}'. */
  readonly bodyRange: TextRange;
  readonly declarations: readonly ParsedDeclaration[];
  /** Nesting depth (0 = root). */
  readonly depth: number;
}

export interface IRuleLocator {
  /** Innermost Flexbox rule containing the offset, if any. */
  locateFlexRule(text: string, offset: number, syntax: StyleSyntax): ParsedRule | undefined;
  /** Innermost rule containing the offset, Flexbox or not. */
  locateRuleAt(text: string, offset: number, syntax: StyleSyntax): ParsedRule | undefined;
  /** Every selector rule of the document (kind 'rule'), in document order. */
  listRules(text: string, syntax: StyleSyntax): readonly ParsedRule[];
}

export function syntaxFromLanguageId(languageId: string): StyleSyntax | undefined {
  return languageId === 'css' || languageId === 'scss' || languageId === 'less' ? languageId : undefined;
}

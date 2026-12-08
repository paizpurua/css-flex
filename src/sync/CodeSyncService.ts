import { FlexProp } from '../model/FlexContainerConfig';
import { isDefaultValue, isFlexProp, isValidValue } from '../model/defaults';
import { findRuleByKey, ruleKey } from '../parsing/ruleKeys';
import { IRuleLocator, ParsedRule, StyleSyntax } from '../parsing/types';
import { planCreateChildRule, PlannedEdit, planRemoveProperty, planSetProperty } from './EditPlanner';

/** The only thing the service needs from a document: keeps it testable without VS Code. */
export interface TextDocumentPort {
  readonly syntax: StyleSyntax;
  getText(): string;
  /** Applies all edits atomically (one undo step). Offsets refer to the text before the edits. */
  applyEdits(edits: readonly PlannedEdit[]): Promise<boolean>;
}

export type SyncResult =
  | { readonly ok: true; readonly changed: boolean }
  | { readonly ok: false; readonly reason: 'rule-not-found' | 'invalid-value' | 'edit-rejected' };

export type CreateRuleResult =
  | { readonly ok: true; readonly key: string }
  | { readonly ok: false; readonly reason: 'rule-not-found' | 'edit-rejected' };

/** Stable anchor for a rule: the position right after its '{', which survives edits to its body. */
export function ruleAnchor(rule: ParsedRule): number {
  return rule.bodyRange.start;
}

export class CodeSyncService {
  constructor(private readonly locator: IRuleLocator) {}

  /**
   * Sets a flex property in the rule that contains `anchor`.
   * - Existing declaration: only its value is replaced.
   * - Missing declaration: inserted after the last one, copying indentation and style.
   * - Value equal to the CSS default: the declaration is removed (or nothing is written).
   */
  async setProperty(doc: TextDocumentPort, anchor: number, prop: FlexProp, value: string): Promise<SyncResult> {
    const text = doc.getText();
    const rule = this.locator.locateRuleAt(text, anchor, doc.syntax);
    if (!rule) return { ok: false, reason: 'rule-not-found' };
    return this.setInRule(doc, text, rule, prop, value);
  }

  /** Sets a flex item property in the selector rule identified by a key from `ruleKey`. */
  async setItemProperty(doc: TextDocumentPort, key: string, prop: FlexProp, value: string): Promise<SyncResult> {
    const text = doc.getText();
    const rule = this.findRule(text, doc.syntax, key);
    if (!rule) return { ok: false, reason: 'rule-not-found' };
    return this.setInRule(doc, text, rule, prop, value);
  }

  /** Removes the declaration, i.e. restores the CSS default. */
  async resetProperty(doc: TextDocumentPort, anchor: number, prop: FlexProp): Promise<SyncResult> {
    return this.resetProperties(doc, anchor, [prop]);
  }

  /** Removes several declarations in one atomic edit (a single undo step). */
  async resetProperties(doc: TextDocumentPort, anchor: number, props: readonly FlexProp[]): Promise<SyncResult> {
    const text = doc.getText();
    const rule = this.locator.locateRuleAt(text, anchor, doc.syntax);
    if (!rule) return { ok: false, reason: 'rule-not-found' };
    return this.apply(doc, props.flatMap((p) => planRemoveProperty(text, rule, p)));
  }

  /** Removes a declaration from the selector rule identified by a key. */
  async resetItemProperty(doc: TextDocumentPort, key: string, prop: FlexProp): Promise<SyncResult> {
    const text = doc.getText();
    const rule = this.findRule(text, doc.syntax, key);
    if (!rule) return { ok: false, reason: 'rule-not-found' };
    return this.apply(doc, planRemoveProperty(text, rule, prop));
  }

  /** Creates `<container> > :nth-child(index) { }` after the container and returns its key. */
  async createItemRule(doc: TextDocumentPort, anchor: number, index: number): Promise<CreateRuleResult> {
    const text = doc.getText();
    const container = this.locator.locateRuleAt(text, anchor, doc.syntax);
    if (!container) return { ok: false, reason: 'rule-not-found' };
    const { edit, bodyStart } = planCreateChildRule(text, container, index);
    if (!(await doc.applyEdits([edit]))) return { ok: false, reason: 'edit-rejected' };
    const rules = this.locator.listRules(doc.getText(), doc.syntax);
    const created = rules.find((r) => r.bodyRange.start === bodyStart);
    const key = created && ruleKey(rules, created);
    return key ? { ok: true, key } : { ok: false, reason: 'rule-not-found' };
  }

  private setInRule(
    doc: TextDocumentPort,
    text: string,
    rule: ParsedRule,
    prop: FlexProp,
    value: string
  ): Promise<SyncResult> {
    if (!isFlexProp(prop) || !isValidValue(prop, value)) return Promise.resolve({ ok: false, reason: 'invalid-value' });
    const trimmed = value.trim();
    const edits = isDefaultValue(prop, trimmed)
      ? planRemoveProperty(text, rule, prop)
      : planSetProperty(text, rule, prop, trimmed);
    return this.apply(doc, edits);
  }

  private findRule(text: string, syntax: StyleSyntax, key: string): ParsedRule | undefined {
    return findRuleByKey(this.locator.listRules(text, syntax), key);
  }

  private async apply(doc: TextDocumentPort, edits: PlannedEdit[]): Promise<SyncResult> {
    if (edits.length === 0) return { ok: true, changed: false };
    const applied = await doc.applyEdits(edits);
    return applied ? { ok: true, changed: true } : { ok: false, reason: 'edit-rejected' };
  }
}


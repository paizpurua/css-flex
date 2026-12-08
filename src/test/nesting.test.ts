import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PARSE_LENGTH, RuleLocator } from '../parsing/RuleLocator';
import { resolveSelector } from '../parsing/selectors';
import { StyleSyntax } from '../parsing/types';
import { CodeSyncService, TextDocumentPort } from '../sync/CodeSyncService';
import { PlannedEdit } from '../sync/EditPlanner';
import { isValidValue } from '../model/defaults';
import { FlexContainerProp } from '../model/FlexContainerConfig';

const locator = new RuleLocator();
const service = new CodeSyncService(locator);

class FakeDoc implements TextDocumentPort {
  constructor(
    public text: string,
    readonly syntax: StyleSyntax
  ) {}
  getText(): string {
    return this.text;
  }
  async applyEdits(edits: readonly PlannedEdit[]): Promise<boolean> {
    for (const e of [...edits].sort((a, b) => b.start - a.start)) {
      this.text = this.text.slice(0, e.start) + e.newText + this.text.slice(e.end);
    }
    return true;
  }
}

async function set(src: string, syntax: StyleSyntax, marker: string, prop: FlexContainerProp, value: string) {
  const doc = new FakeDoc(src, syntax);
  const result = await service.setProperty(doc, src.indexOf(marker), prop, value);
  return { text: doc.text, result };
}
const flexAt = (src: string, marker: string, syntax: StyleSyntax) =>
  locator.locateFlexRule(src, src.indexOf(marker), syntax);

// ───────── selector resolution ─────────

test('resolveSelector: Sass/Less nesting rules', () => {
  assert.equal(resolveSelector('.card', '&__body'), '.card__body');
  assert.equal(resolveSelector('.a, .b', '&:hover'), '.a:hover, .b:hover');
  assert.equal(resolveSelector('.a', '.b'), '.a .b');
  assert.equal(resolveSelector('.a', '> .b'), '.a > .b');
  assert.equal(resolveSelector('.a', '& + &'), '.a + .a');
  assert.equal(resolveSelector(undefined, '.a   .b'), '.a .b');
  assert.equal(resolveSelector('.a', '#{$x}-b'), '.a #{$x}-b');
  assert.equal(resolveSelector('.a, .b', '.x, .y'), '.a .x, .a .y, .b .x, .b .y');
  assert.equal(resolveSelector('.a', ':is(.x, .y) &'), ':is(.x, .y) .a');
});

test('fullSelector is resolved through several nesting levels', () => {
  const scss = '.card {\n  display: flex;\n  &__body {\n    display: flex;\n    &--active {\n      display: flex;\n      gap: 1px;\n    }\n  }\n}';
  const rule = flexAt(scss, 'gap', 'scss');
  assert.equal(rule?.selector, '&--active');
  assert.equal(rule?.fullSelector, '.card__body--active');
});

// ───────── nested at-rule scopes ─────────

test('SCSS: nested @media is its own editable scope', async () => {
  const src = '.card {\n  display: flex;\n  gap: 1px;\n  @media (min-width: 600px) {\n    gap: 8px;\n  }\n}\n';
  const rule = flexAt(src, 'gap: 8px', 'scss');
  assert.equal(rule?.kind, 'at-rule');
  assert.equal(rule?.fullSelector, '.card @media (min-width: 600px)');
  const { text } = await set(src, 'scss', 'gap: 8px', 'flex-direction', 'column');
  assert.equal(
    text,
    '.card {\n  display: flex;\n  gap: 1px;\n  @media (min-width: 600px) {\n    gap: 8px;\n    flex-direction: column;\n  }\n}\n'
  );
});

test('SCSS: changing gap inside @media does not touch the parent gap', async () => {
  const src = '.card {\n  gap: 1px;\n  @media (x) {\n    gap: 2px;\n  }\n}';
  const { text } = await set(src, 'scss', 'gap: 2px', 'gap', '3px');
  assert.equal(text, '.card {\n  gap: 1px;\n  @media (x) {\n    gap: 3px;\n  }\n}');
});

test('SCSS: @include with a content block is a scope and marks the parent as using mixins', () => {
  const src = '.a {\n  @include bp(md) {\n    display: flex;\n  }\n}';
  const inner = flexAt(src, 'display', 'scss');
  assert.equal(inner?.kind, 'at-rule');
  assert.equal(inner?.fullSelector, '.a @include bp(md)');
  assert.equal(locator.locateRuleAt(src, src.indexOf('{') + 1, 'scss')?.usesMixins, true);
});

test('SCSS: @mixin bodies are editable', async () => {
  const src = '@mixin flex-center {\n  display: flex;\n}\n';
  assert.equal(flexAt(src, 'display', 'scss')?.fullSelector, '@mixin flex-center');
  const { text } = await set(src, 'scss', 'display', 'justify-content', 'center');
  assert.equal(text, '@mixin flex-center {\n  display: flex;\n  justify-content: center;\n}\n');
});

test('SCSS: @if inside a rule is a scope; empty nested @media too', () => {
  assert.equal(flexAt('.a { @if $x { display: flex; } }', 'display', 'scss')?.fullSelector, '.a @if $x');
  const empty = '.a { display: flex; @media (x) {\n} }';
  assert.equal(locator.locateRuleAt(empty, empty.indexOf('(x)') + 6, 'scss')?.kind, 'at-rule');
});

test('keyframes never act as a declaration scope', () => {
  const css = '.a { display: flex; }\n@keyframes spin { from { gap: 1px; } }';
  assert.equal(locator.locateRuleAt(css, css.indexOf('from') + 8, 'css')?.selector, 'from');
});

// ───────── insertion position ─────────

test('SCSS: new declarations go before nested rules, not after them', async () => {
  const src = '.a {\n  display: flex;\n  .b { color: red; }\n  color: blue;\n}';
  const { text } = await set(src, 'scss', 'display', 'gap', '4px');
  assert.equal(text, '.a {\n  display: flex;\n  gap: 4px;\n  .b { color: red; }\n  color: blue;\n}');
});

test('SCSS: a rule with only nested rules gets the declaration at the top, matching child indentation', async () => {
  const src = '.a {\n    .b { color: red; }\n}';
  const { text } = await set(src, 'scss', '{', 'gap', '4px');
  assert.equal(text, '.a {\n    gap: 4px;\n    .b { color: red; }\n}');
});

test('a comment right after "{" stays on its own line', async () => {
  const src = '.a { // layout\n  .b { color: red; }\n}';
  const { text } = await set(src, 'scss', '{', 'gap', '4px');
  assert.equal(text, '.a { // layout\n  gap: 4px;\n  .b { color: red; }\n}');
});

test('SCSS: selectors with interpolation do not confuse the body detection', async () => {
  const src = '#{$s}-x {\n}\n';
  const { text } = await set(src, 'scss', '#{', 'gap', '4px');
  assert.equal(text, '#{$s}-x {\n  gap: 4px;\n}\n');
  const full = '.a-#{$name} {\n  display: flex;\n}';
  assert.equal(flexAt(full, 'display', 'scss')?.selector, '.a-#{$name}');
});

// ───────── SCSS / LESS specifics ─────────

test('SCSS: nested property groups are not rules', () => {
  const scss = '.a {\n  display: flex;\n  font: {\n    family: x;\n    size: 2px;\n  }\n}';
  assert.equal(flexAt(scss, 'family', 'scss')?.selector, '.a');
  assert.equal(flexAt(scss, 'family', 'scss')?.nestedStart, undefined);
});

test('SCSS: placeholders and interpolated selectors are rules', () => {
  assert.equal(flexAt('%ph { display: flex; }', 'display', 'scss')?.selector, '%ph');
});

test('LESS: guarded mixins and detached rulesets', () => {
  const guarded = '.n when (default()) {\n  display: flex;\n}';
  assert.equal(flexAt(guarded, 'display', 'less')?.fullSelector, '.n when (default())');
  const detached = '.a {\n  @detached: {\n    display: flex;\n  };\n}';
  assert.equal(flexAt(detached, 'display', 'less')?.kind, 'at-rule');
});

test('usesMixins: SCSS @include, LESS mixin call, and plain rules', () => {
  const at = (src: string, syntax: StyleSyntax) => locator.locateRuleAt(src, src.indexOf('{') + 1, syntax);
  assert.equal(at('.a { @include x; display: flex; }', 'scss')?.usesMixins, true);
  assert.equal(at('.a { .m(); display: flex; }', 'less')?.usesMixins, true);
  assert.equal(at('.a { display: flex; }', 'scss')?.usesMixins, false);
});

test('LESS: insertion respects mixin calls and nested rules', async () => {
  const src = '.a {\n  .m();\n  display: flex;\n  .child { color: red; }\n}';
  const { text } = await set(src, 'less', 'display', 'gap', '@g');
  assert.equal(text, '.a {\n  .m();\n  display: flex;\n  gap: @g;\n  .child { color: red; }\n}');
});

// ───────── value validation ─────────

test('values: interpolation is accepted, anything that could escape is not', () => {
  assert.equal(isValidValue('gap', '#{$g}px'), true);
  assert.equal(isValidValue('gap', '@{g}'), true);
  assert.equal(isValidValue('gap', 'calc(1px + #{$a})'), true);
  assert.equal(isValidValue('gap', '1px; color: red'), false);
  assert.equal(isValidValue('gap', '1px } .x {'), false);
  assert.equal(isValidValue('gap', '#{$a'), false);
  assert.equal(isValidValue('gap', '1px\ncolor: red'), false);
});

// ───────── robustness / performance ─────────

test('cache: same text reuses the parse, changed text is re-parsed', () => {
  const l = new RuleLocator();
  const a = '.a { display: flex; }';
  assert.equal(l.locateFlexRule(a, 8, 'css')?.selector, '.a');
  assert.equal(l.locateFlexRule(a, 8, 'css')?.selector, '.a');
  assert.equal(l.locateFlexRule('.b { display: flex; }', 8, 'css')?.selector, '.b');
  assert.equal(l.locateFlexRule(a, 8, 'scss')?.selector, '.a');
});

test('files above the size limit are skipped instead of parsed', () => {
  const big = '.a { display: flex; }\n' + '/* x */'.repeat(Math.ceil(MAX_PARSE_LENGTH / 7));
  assert.equal(locator.locateFlexRule(big, 8, 'css'), undefined);
});

test('a large stylesheet is handled quickly', () => {
  let css = '';
  for (let i = 0; i < 5000; i++) css += `.item-${i} {\n  color: red;\n  padding: ${i}px;\n}\n`;
  css += '.target {\n  display: flex;\n}\n';
  const l = new RuleLocator();
  const t0 = Date.now();
  assert.equal(l.locateFlexRule(css, css.indexOf('display'), 'css')?.selector, '.target');
  const first = Date.now() - t0;
  const t1 = Date.now();
  l.locateFlexRule(css, css.indexOf('display'), 'css');
  assert.ok(first < 3000, `first parse took ${first}ms`);
  assert.ok(Date.now() - t1 < first + 50);
});

test('incomplete or odd input never throws', () => {
  for (const [src, syntax] of [
    ['.a { @include', 'scss'],
    ['.a { @media (x) { display: flex', 'scss'],
    ['#{$a', 'scss'],
    ['.a { .m(', 'less'],
    ['.a { font: { family: x', 'scss'],
    ['', 'css'],
  ] as const) {
    assert.doesNotThrow(() => locator.locateFlexRule(src, Math.floor(src.length / 2), syntax));
  }
});

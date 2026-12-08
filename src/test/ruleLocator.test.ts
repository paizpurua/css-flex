import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RuleLocator } from '../parsing/RuleLocator';
import { summarizeFlexRule } from '../providers/flexSummary';
import { StyleSyntax } from '../parsing/types';

const locator = new RuleLocator();
const at = (text: string, marker: string, syntax: StyleSyntax) =>
  locator.locateFlexRule(text, text.indexOf(marker), syntax);

test('CSS: detects display:flex and reads declarations', () => {
  const css = '.a { color: red; }\n.box {\n  display: flex;\n  justify-content: center;\n}\n';
  const rule = at(css, 'justify', 'css');
  assert.equal(rule?.selector, '.box');
  assert.deepEqual(rule?.declarations.map((d) => d.prop), ['display', 'justify-content']);
});

test('CSS: a rule without flex returns undefined', () => {
  assert.equal(at('.a { color: red; }', 'color', 'css'), undefined);
});

test('CSS: value range points exactly at the value', () => {
  const css = '.box {\n  display: flex;\n  gap:   12px !important;\n}';
  const rule = at(css, 'gap', 'css')!;
  const gap = rule.declarations.find((d) => d.prop === 'gap')!;
  assert.equal(css.slice(gap.valueRange.start, gap.valueRange.end), '12px');
  assert.equal(gap.important, true);
  assert.equal(gap.hasSemicolon, true);
  const disp = rule.declarations.find((d) => d.prop === 'display')!;
  assert.equal(css.slice(disp.valueRange.start, disp.valueRange.end), 'flex');
});

test('CSS: ignores comments and detects inline-flex', () => {
  const css = '/* .x { display: flex } */\n.y { display: inline-flex; }';
  assert.equal(at(css, 'inline', 'css')?.selector, '.y');
  assert.equal(locator.locateFlexRule(css, 5, 'css'), undefined);
});

test('CSS: inside @media', () => {
  const css = '@media (min-width: 600px) {\n  .box { display: flex; }\n}';
  assert.equal(at(css, 'display', 'css')?.selector, '.box');
});

test('SCSS: the innermost nested flex rule wins', () => {
  const scss = '.card {\n  display: flex;\n  &__body {\n    display: flex;\n    gap: $g;\n  }\n}';
  assert.equal(at(scss, 'gap', 'scss')?.selector, '&__body');
  assert.equal(at(scss, 'display: flex;\n  &__body', 'scss')?.selector, '.card');
});

test('SCSS: cursor in a non-flex child resolves to the flex parent', () => {
  const scss = '.card {\n  display: flex;\n  .title {\n    color: red;\n  }\n}';
  assert.equal(at(scss, 'color', 'scss')?.selector, '.card');
});

test('SCSS: variable values are kept as text', () => {
  const scss = '.a { display: flex; gap: $spacing; }';
  const gap = at(scss, 'gap', 'scss')!.declarations.find((d) => d.prop === 'gap')!;
  assert.equal(gap.value, '$spacing');
});

test('LESS: nesting and variables', () => {
  const less = '@g: 8px;\n.nav {\n  display: flex;\n  .item {\n    display: flex;\n    gap: @g;\n  }\n}';
  assert.equal(at(less, 'gap', 'less')?.selector, '.item');
});

test('LESS: mixin calls do not break parsing', () => {
  const less = '.m() { color: red; }\n.a {\n  .m();\n  display: flex;\n}';
  assert.equal(at(less, 'display', 'less')?.selector, '.a');
});

test('incomplete code never throws', () => {
  assert.doesNotThrow(() => locator.locateFlexRule('.a { display: fl', 10, 'css'));
  assert.doesNotThrow(() => locator.locateFlexRule('.a { display: flex;', 10, 'scss'));
});

test('locateRuleAt returns non-flex rules too', () => {
  const css = '.a { color: red; }';
  assert.equal(locator.locateRuleAt(css, 6, 'css')?.selector, '.a');
});

test('listRules: every selector rule in document order, skipping keyframes and property groups', () => {
  const scss = '.card {\n  font: {\n    family: x;\n  }\n  &--on { color: red; }\n}\n@keyframes spin { from { color: red; } }\n.card { gap: 1px; }\n';
  const rules = locator.listRules(scss, 'scss').map((r) => r.fullSelector);
  assert.deepEqual(rules, ['.card', '.card--on', '.card']);
});

test('CodeLens summary: direction defaults to row and the last declaration wins', () => {
  const css = '.box {\n  display: flex;\n  justify-content: center;\n  gap: 4px;\n  gap: 8px;\n}\n';
  const rule = locator.listRules(css, 'css')[0];
  assert.equal(summarizeFlexRule(rule), 'row · center · gap 8px');
  const column = '.box { display: flex; flex-direction: column; }';
  assert.equal(summarizeFlexRule(locator.listRules(column, 'css')[0]), 'column');
});

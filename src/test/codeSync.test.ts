import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CodeSyncService, TextDocumentPort } from '../sync/CodeSyncService';
import { PlannedEdit } from '../sync/EditPlanner';
import { RuleLocator } from '../parsing/RuleLocator';
import { StyleSyntax } from '../parsing/types';
import { FlexContainerProp } from '../model/FlexContainerConfig';

class FakeDoc implements TextDocumentPort {
  edits = 0;
  constructor(
    public text: string,
    readonly syntax: StyleSyntax
  ) {}
  getText(): string {
    return this.text;
  }
  async applyEdits(edits: readonly PlannedEdit[]): Promise<boolean> {
    this.edits++;
    for (const e of [...edits].sort((a, b) => b.start - a.start)) {
      this.text = this.text.slice(0, e.start) + e.newText + this.text.slice(e.end);
    }
    return true;
  }
}

const service = new CodeSyncService(new RuleLocator());

async function set(src: string, syntax: StyleSyntax, marker: string, prop: FlexContainerProp, value: string) {
  const doc = new FakeDoc(src, syntax);
  const result = await service.setProperty(doc, src.indexOf(marker), prop, value);
  return { text: doc.text, result, doc };
}

test('replaces only the value of an existing declaration', async () => {
  const src = '.a {\n  display: flex;\n  justify-content: center;\n}\n.b { color: red; }\n';
  const { text } = await set(src, 'css', 'justify', 'justify-content', 'space-between');
  assert.equal(text, src.replace('center', 'space-between'));
});

test('keeps !important', async () => {
  const src = '.a {\n  display: flex;\n  gap: 4px !important;\n}';
  const { text } = await set(src, 'css', 'gap', 'gap', '8px');
  assert.equal(text, '.a {\n  display: flex;\n  gap: 8px !important;\n}');
});

test('inserts a missing property after the last declaration with the same indentation', async () => {
  const src = '.a {\n    display: flex;\n}\n';
  const { text } = await set(src, 'css', 'display', 'flex-direction', 'column');
  assert.equal(text, '.a {\n    display: flex;\n    flex-direction: column;\n}\n');
});

test('uses tabs when the file uses tabs', async () => {
  const src = '.a {\n\tdisplay: flex;\n}';
  const { text } = await set(src, 'css', 'display', 'flex-wrap', 'wrap');
  assert.equal(text, '.a {\n\tdisplay: flex;\n\tflex-wrap: wrap;\n}');
});

test('copies the "no space after colon" style', async () => {
  const src = '.a {\n  display:flex;\n}';
  const { text } = await set(src, 'css', 'display', 'gap', '8px');
  assert.equal(text, '.a {\n  display:flex;\n  gap:8px;\n}');
});

test('adds the missing semicolon when the last declaration has none', async () => {
  const src = '.a {\n  display: flex\n}';
  const { text } = await set(src, 'css', 'display', 'gap', '8px');
  assert.equal(text, '.a {\n  display: flex;\n  gap: 8px\n}');
});

test('keeps a trailing comment attached to its declaration', async () => {
  const src = '.a {\n  display: flex; /* layout */\n}';
  const { text } = await set(src, 'css', 'display', 'gap', '8px');
  assert.equal(text, '.a {\n  display: flex; /* layout */\n  gap: 8px;\n}');
});

test('handles single-line rules', async () => {
  const src = '.a { display: flex; }';
  const { text } = await set(src, 'css', 'display', 'gap', '8px');
  assert.equal(text, '.a { display: flex; gap: 8px; }');
});

test('handles an empty rule', async () => {
  const src = '.a {\n}\n';
  const { text } = await set(src, 'css', '{', 'gap', '8px');
  assert.equal(text, '.a {\n  gap: 8px;\n}\n');
});

test('preserves CRLF line endings', async () => {
  const src = '.a {\r\n  display: flex;\r\n}\r\n';
  const { text } = await set(src, 'css', 'display', 'gap', '8px');
  assert.equal(text, '.a {\r\n  display: flex;\r\n  gap: 8px;\r\n}\r\n');
});

test('SCSS: edits only the nested rule and keeps comments', async () => {
  const src = '// layout\n.card {\n  display: flex; // parent\n  &__body {\n    display: flex;\n    gap: 1px;\n  }\n}\n';
  const { text } = await set(src, 'scss', 'gap: 1px', 'gap', '2rem');
  assert.equal(text, src.replace('gap: 1px', 'gap: 2rem'));
  const parent = await set(src, 'scss', 'display: flex; // parent', 'flex-wrap', 'wrap');
  assert.equal(
    parent.text,
    '// layout\n.card {\n  display: flex; // parent\n  flex-wrap: wrap;\n  &__body {\n    display: flex;\n    gap: 1px;\n  }\n}\n'
  );
});

test('SCSS: variable values are preserved when another property changes', async () => {
  const src = '.a {\n  display: flex;\n  gap: $spacing;\n}';
  const { text } = await set(src, 'scss', 'display', 'flex-direction', 'column');
  assert.equal(text, '.a {\n  display: flex;\n  gap: $spacing;\n  flex-direction: column;\n}');
});

test('LESS: nested rule', async () => {
  const src = '.nav {\n  display: flex;\n  .item {\n    display: flex;\n  }\n}';
  const { text } = await set(src, 'less', 'display: flex;\n  }', 'align-items', 'center');
  assert.equal(text, '.nav {\n  display: flex;\n  .item {\n    display: flex;\n    align-items: center;\n  }\n}');
});

test('does not duplicate: updates the effective (last) declaration', async () => {
  const src = '.a {\n  gap: 1px;\n  gap: 2px;\n}';
  const { text } = await set(src, 'css', 'gap', 'gap', '9px');
  assert.equal(text, '.a {\n  gap: 1px;\n  gap: 9px;\n}');
});

test('setting the same value is a no-op', async () => {
  const src = '.a {\n  gap: 4px;\n}';
  const { result, doc } = await set(src, 'css', 'gap', 'gap', '4px');
  assert.deepEqual(result, { ok: true, changed: false });
  assert.equal(doc.edits, 0);
});

test('setting the default value removes the declaration (whole line)', async () => {
  const src = '.a {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}';
  const { text } = await set(src, 'css', 'flex-direction', 'flex-direction', 'row');
  assert.equal(text, '.a {\n  display: flex;\n  gap: 4px;\n}');
});

test('removes an inline declaration without touching its neighbours', async () => {
  const src = '.a { display: flex; gap: 4px; color: red; }';
  const { text } = await set(src, 'css', 'gap', 'gap', '0');
  assert.equal(text, '.a { display: flex; color: red; }');
});

test('removing the last declaration (no semicolon) works', async () => {
  const src = '.a {\n  display: flex;\n  gap: 4px\n}';
  const { text } = await set(src, 'css', 'gap', 'gap', '0px');
  assert.equal(text, '.a {\n  display: flex;\n}');
});

test('default value on a missing property writes nothing', async () => {
  const src = '.a {\n  display: flex;\n}';
  const { result, text } = await set(src, 'css', 'display', 'justify-content', 'flex-start');
  assert.deepEqual(result, { ok: true, changed: false });
  assert.equal(text, src);
});

test('rejects invalid or dangerous values', async () => {
  const src = '.a {\n  display: flex;\n}';
  for (const [prop, value] of [
    ['justify-content', 'banana'],
    ['gap', '1px; color: red'],
    ['gap', '1px } .x {'],
    ['gap', '   '],
  ] as const) {
    const { result, text } = await set(src, 'css', 'display', prop, value);
    assert.deepEqual(result, { ok: false, reason: 'invalid-value' });
    assert.equal(text, src);
  }
});

test('reports rule-not-found', async () => {
  const doc = new FakeDoc('.a { color: red; }', 'css');
  const result = await service.setProperty(doc, 1000, 'gap', '4px');
  assert.deepEqual(result, { ok: false, reason: 'rule-not-found' });
});

test('consecutive edits keep working on the same rule (stable anchor)', async () => {
  const doc = new FakeDoc('.a {\n  display: flex;\n}\n.b { color: red; }\n', 'css');
  const anchor = doc.text.indexOf('{') + 1;
  await service.setProperty(doc, anchor, 'flex-direction', 'column');
  await service.setProperty(doc, anchor, 'gap', '8px');
  await service.setProperty(doc, anchor, 'flex-direction', 'row-reverse');
  await service.resetProperty(doc, anchor, 'gap');
  assert.equal(doc.text, '.a {\n  display: flex;\n  flex-direction: row-reverse;\n}\n.b { color: red; }\n');
});

const itemDoc = (src: string, syntax: StyleSyntax) => new FakeDoc(src, syntax);

test('items: creates "<container> > :nth-child(n)" after the container and binds to it by key', async () => {
  const doc = itemDoc('.box {\n  display: flex;\n}\n', 'css');
  const created = await service.createItemRule(doc, doc.text.indexOf('display'), 2);
  assert.equal(doc.text, '.box {\n  display: flex;\n}\n.box > :nth-child(2) {\n}\n');
  assert.deepEqual(created, { ok: true, key: JSON.stringify(['.box > :nth-child(2)', 0]) });
  if (!created.ok) return;
  const set = await service.setItemProperty(doc, created.key, 'flex-grow', '2');
  assert.deepEqual(set, { ok: true, changed: true });
  const rule = new RuleLocator().listRules(doc.text, 'css').find((r) => r.fullSelector === '.box > :nth-child(2)');
  assert.equal(rule?.declarations.find((d) => d.prop === 'flex-grow')?.value, '2');
});

test('items: SCSS child rule keeps the nesting and the relative selector', async () => {
  const src = '.card {\n  &__body {\n    display: flex;\n  }\n}\n';
  const doc = itemDoc(src, 'scss');
  const created = await service.createItemRule(doc, doc.text.indexOf('display'), 1);
  assert.equal(created.ok, true);
  assert.ok(doc.text.includes('\n  &__body > :nth-child(1) {\n  }\n'), doc.text);
  const rules = new RuleLocator().listRules(doc.text, 'scss').map((r) => r.fullSelector);
  assert.ok(rules.includes('.card__body > :nth-child(1)'));
});

test('items: a list of selectors gets one child selector per part', async () => {
  const doc = itemDoc('.a, .b {\n  display: flex;\n}\n', 'css');
  await service.createItemRule(doc, doc.text.indexOf('display'), 3);
  assert.ok(doc.text.includes('.a > :nth-child(3), .b > :nth-child(3) {'), doc.text);
});

test('items: default values remove the declaration, invalid values are rejected', async () => {
  const src = '.box {\n  display: flex;\n}\n.item {\n  flex-grow: 2;\n}\n';
  const doc = itemDoc(src, 'css');
  const key = JSON.stringify(['.item', 0]);
  assert.deepEqual(await service.setItemProperty(doc, key, 'flex-grow', '0'), { ok: true, changed: true });
  assert.equal(doc.text, '.box {\n  display: flex;\n}\n.item {\n}\n');
  assert.deepEqual(await service.setItemProperty(doc, key, 'flex-shrink', '-1'), {
    ok: false,
    reason: 'invalid-value',
  });
  assert.deepEqual(await service.setItemProperty(doc, key, 'flex-basis', '1px; color: red'), {
    ok: false,
    reason: 'invalid-value',
  });
  assert.deepEqual(await service.setItemProperty(doc, JSON.stringify(['.gone', 0]), 'flex-grow', '1'), {
    ok: false,
    reason: 'rule-not-found',
  });
});

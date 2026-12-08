import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWebviewMessage } from '../webview/messages';
import { mapAnchor } from '../sync/anchorTracking';
import { distribute, iconSvg } from '../webview/ui/icons';
import { FLEX_CONTAINER_VALUES, FlexContainerEnumProp } from '../model/FlexContainerConfig';
import { CodeSyncService, TextDocumentPort } from '../sync/CodeSyncService';
import { PlannedEdit } from '../sync/EditPlanner';
import { RuleLocator } from '../parsing/RuleLocator';

test('messages: accepts valid messages and rejects malformed ones', () => {
  assert.deepEqual(parseWebviewMessage({ type: 'ready' }), { type: 'ready' });
  assert.deepEqual(parseWebviewMessage({ type: 'setProperty', prop: 'gap', value: '4px' }), {
    type: 'setProperty',
    prop: 'gap',
    value: '4px',
  });
  assert.equal(parseWebviewMessage({ type: 'setProperty', prop: 'color', value: 'red' }), undefined);
  assert.equal(parseWebviewMessage({ type: 'setProperty', prop: 'gap', value: 5 }), undefined);
  assert.equal(parseWebviewMessage({ type: 'setProperty', prop: 'gap', value: 'x'.repeat(500) }), undefined);
  assert.equal(parseWebviewMessage({ type: 'resetProperty', prop: '__proto__' }), undefined);
  assert.equal(parseWebviewMessage({ type: 'nope' }), undefined);
  assert.equal(parseWebviewMessage(null), undefined);
  assert.equal(parseWebviewMessage('ready'), undefined);
});

test('messages: item messages accept flex item props only and bounded indexes', () => {
  assert.deepEqual(parseWebviewMessage({ type: 'setItemProperty', key: '["a",0]', prop: 'flex-grow', value: '1' }), {
    type: 'setItemProperty',
    key: '["a",0]',
    prop: 'flex-grow',
    value: '1',
  });
  assert.equal(parseWebviewMessage({ type: 'setItemProperty', key: 'k', prop: 'gap', value: '1' }), undefined);
  assert.equal(parseWebviewMessage({ type: 'resetItemProperty', key: 'k', prop: 'justify-content' }), undefined);
  assert.equal(parseWebviewMessage({ type: 'createItemRule', itemId: '1', index: 0 }), undefined);
  assert.equal(parseWebviewMessage({ type: 'createItemRule', itemId: '1', index: 1000 }), undefined);
  assert.equal(parseWebviewMessage({ type: 'createItemRule', itemId: '1', index: 1.5 }), undefined);
  assert.deepEqual(parseWebviewMessage({ type: 'createItemRule', itemId: '1', index: 3 }), {
    type: 'createItemRule',
    itemId: '1',
    index: 3,
  });
});

test('anchor tracking: shifts for edits before, ignores edits after, keeps typing at the anchor', () => {
  assert.equal(mapAnchor(100, [{ rangeOffset: 10, rangeLength: 0, text: 'abc' }]), 103);
  assert.equal(mapAnchor(100, [{ rangeOffset: 10, rangeLength: 5, text: '' }]), 95);
  assert.equal(mapAnchor(100, [{ rangeOffset: 150, rangeLength: 0, text: 'abc' }]), 100);
  assert.equal(mapAnchor(100, [{ rangeOffset: 100, rangeLength: 0, text: '\n  gap: 1px;' }]), 100);
  assert.equal(mapAnchor(100, [{ rangeOffset: 90, rangeLength: 20, text: 'x' }]), undefined);
});

test('icons: every option of every property has a distinct SVG', () => {
  for (const prop of Object.keys(FLEX_CONTAINER_VALUES) as FlexContainerEnumProp[]) {
    const svgs = FLEX_CONTAINER_VALUES[prop].map((v) => iconSvg(prop, v));
    assert.equal(new Set(svgs).size, svgs.length, `${prop} has duplicate icons`);
    for (const s of svgs) assert.match(s, /^<svg[^>]*>.*<\/svg>$/);
  }
});

test('icons: no inline style attributes (the webview CSP forbids them)', () => {
  for (const prop of Object.keys(FLEX_CONTAINER_VALUES) as FlexContainerEnumProp[]) {
    for (const v of FLEX_CONTAINER_VALUES[prop]) assert.doesNotMatch(iconSvg(prop, v), /\sstyle=/);
  }
});

test('distribute: matches CSS justify-content geometry', () => {
  const sizes = [4, 4, 4];
  assert.deepEqual(distribute(20, sizes, 'flex-start', 0), [0, 4, 8]);
  assert.deepEqual(distribute(20, sizes, 'flex-end', 0), [8, 12, 16]);
  assert.deepEqual(distribute(20, sizes, 'center', 0), [4, 8, 12]);
  assert.deepEqual(distribute(20, sizes, 'space-between', 0), [0, 8, 16]);
  assert.deepEqual(distribute(18, sizes, 'space-around', 0), [1, 7, 13]);
  assert.deepEqual(distribute(18, sizes, 'space-evenly', 0), [1.5, 7, 12.5]);
});

class FakeDoc implements TextDocumentPort {
  constructor(public text: string) {}
  readonly syntax = 'css' as const;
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

test('resetProperties removes several declarations in one edit', async () => {
  const doc = new FakeDoc(
    '.a {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  color: red;\n}\n.b { display: flex; gap: 1px; row-gap: 2px; }'
  );
  const service = new CodeSyncService(new RuleLocator());
  const r1 = await service.resetProperties(doc, 6, ['flex-direction', 'gap']);
  assert.deepEqual(r1, { ok: true, changed: true });
  const r2 = await service.resetProperties(doc, doc.text.indexOf('.b') + 4, ['gap', 'row-gap']);
  assert.deepEqual(r2, { ok: true, changed: true });
  assert.equal(doc.text, '.a {\n  display: flex;\n  color: red;\n}\n.b { display: flex; }');
});

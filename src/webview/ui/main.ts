import { CSS_DEFAULTS, isDefaultValue, ITEM_DEFAULTS } from '../../model/defaults';
import {
  FLEX_CONTAINER_VALUES,
  FlexContainerEnumProp,
  FlexContainerLengthProp,
  FlexContainerProp,
  FlexItemProp,
} from '../../model/FlexContainerConfig';
import type { DeclaredValues, ExtensionToWebview, ItemCandidate, WebviewToExtension } from '../messages';
import { OPTION_DESCRIPTIONS, PROPERTY_HINTS } from './descriptions';
import { iconSvg } from './icons';

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();
const send = (m: WebviewToExtension): void => vscode.postMessage(m);

// ───────────────────────────── state ─────────────────────────────

interface PreviewItem {
  id: number;
  scale: number;
  /** Key of the rule in the file that sets this item's flex properties (see ruleKey). */
  ruleKey?: string;
}
interface PersistedState {
  items: PreviewItem[];
  selected: number | null;
  nextId: number;
}

const BASE_W = [64, 52, 76, 58, 70, 60, 66, 54];
const BASE_H = [44, 72, 36, 60, 48, 80, 40, 64];
const MAX_ITEMS = 10;

let declared: DeclaredValues = {};
let selector = '';
let fileName = '';
let ruleLost = false;
let usesMixins = false;
let candidates: ItemCandidate[] = [];

const saved = vscode.getState() as PersistedState | undefined;
let items: PreviewItem[] = saved?.items ?? [1, 2, 3, 4].map((id) => ({ id, scale: 1 }));
let selected: number | null = saved?.selected ?? null;
let nextId = saved?.nextId ?? 5;

const persist = (): void => vscode.setState({ items, selected, nextId } satisfies PersistedState);
const reduceMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────────────────────────── helpers ─────────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, label: string, title: string, onClick: (e: MouseEvent) => void): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

const effective = (prop: FlexContainerProp): string => declared[prop] ?? CSS_DEFAULTS[prop];

const selectedItem = (): PreviewItem | undefined => items.find((i) => i.id === selected);
const boundCandidate = (item: PreviewItem | undefined): ItemCandidate | undefined =>
  item?.ruleKey ? candidates.find((c) => c.key === item.ruleKey) : undefined;

// ───────────────────────────── actions ─────────────────────────────

function setProp(prop: FlexContainerProp, raw: string): void {
  const value = raw.trim();
  if (!value) return resetProp(prop);
  if (isDefaultValue(prop, value)) delete declared[prop];
  else declared[prop] = value;
  render();
  send({ type: 'setProperty', prop, value });
}

function resetProp(prop: FlexContainerProp): void {
  delete declared[prop];
  render();
  send({ type: 'resetProperty', prop });
}

function setItemProp(prop: FlexItemProp, raw: string): void {
  const item = selectedItem();
  const bound = boundCandidate(item);
  if (!item?.ruleKey || !bound) return;
  const value = raw.trim();
  if (!value) return resetItemProp(prop);
  if (isDefaultValue(prop, value)) delete bound.declared[prop];
  else bound.declared[prop] = value;
  render();
  send({ type: 'setItemProperty', key: item.ruleKey, prop, value });
}

function resetItemProp(prop: FlexItemProp): void {
  const item = selectedItem();
  const bound = boundCandidate(item);
  if (!item?.ruleKey || !bound) return;
  delete bound.declared[prop];
  render();
  send({ type: 'resetItemProperty', key: item.ruleKey, prop });
}

const NUMBER = /^(-?\d*\.?\d+)([a-z%]*)$/i;

function stepLength(prop: FlexContainerLengthProp, direction: 1 | -1, big: boolean): void {
  const m = NUMBER.exec((declared[prop] ?? '0').trim());
  if (!m) return;
  const unit = m[2] || 'px';
  const fine = unit === 'em' || unit === 'rem';
  const amount = (fine ? 0.1 : 1) * (big ? 10 : 1);
  const next = Math.max(0, Math.round((parseFloat(m[1]) + direction * amount) * 100) / 100);
  setProp(prop, `${next}${unit}`);
}

// ───────────────────────────── DOM: shell ─────────────────────────────

const app = document.getElementById('app') as HTMLElement;

const selectorLabel = el('h1', 'selector');
const fileLabel = el('span', 'file');
const header = el('header', 'header');
const titleBlock = el('div', 'title');
titleBlock.append(selectorLabel, fileLabel);
const actions = el('div', 'actions');
const copyBtn = button('btn', 'Copy CSS', 'Copy the declarations shown below', () => {
  send({ type: 'copy', text: cssText() });
});
const resetAllBtn = button('btn secondary', 'Reset all', 'Remove every flex property from the rule', () => {
  declared = {};
  render();
  send({ type: 'resetAll' });
});
actions.append(copyBtn, resetAllBtn);
header.append(titleBlock, actions);

const lostBanner = el('div', 'banner');
lostBanner.setAttribute('role', 'alert');
lostBanner.hidden = true;
lostBanner.textContent = 'The rule is no longer available. Run "Flexbox: Open Visual Editor" again.';

// Preview
const stage = el('div', 'stage');
stage.setAttribute('role', 'group');
stage.setAttribute('aria-label', 'Flexbox preview');
const previewTools = el('div', 'tools');
const addBtn = button('btn icon-btn', '+', 'Add an item', () => {
  if (items.length >= MAX_ITEMS) return;
  items.push({ id: nextId++, scale: 1 });
  persist();
  renderPreview(true);
});
const removeBtn = button('btn icon-btn', '−', 'Remove the selected item (or the last one)', () => {
  if (items.length <= 1) return;
  const index = selected === null ? items.length - 1 : items.findIndex((i) => i.id === selected);
  items.splice(index < 0 ? items.length - 1 : index, 1);
  if (!items.some((i) => i.id === selected)) selected = null;
  persist();
  renderPreview(true);
});
const sizeLabel = el('label', 'size-label', 'Size');
const sizeInput = el('input');
sizeInput.type = 'range';
sizeInput.min = '0.5';
sizeInput.max = '2';
sizeInput.step = '0.1';
sizeInput.value = '1';
sizeInput.title = 'Resize the selected preview item';
sizeLabel.append(sizeInput);
sizeInput.addEventListener('input', () => {
  const item = items.find((i) => i.id === selected);
  if (!item) return;
  item.scale = parseFloat(sizeInput.value);
  persist();
  renderPreview(true);
});
const itemHint = el('span', 'hint');
itemHint.setAttribute('aria-live', 'polite');
previewTools.append(addBtn, removeBtn, sizeLabel, itemHint);
const previewSection = el('section', 'card preview');
previewSection.append(stage, previewTools);

// Flex item properties: each preview item is styled by a rule of the file chosen here
const itemCard = el('section', 'card prop');
const itemHead = el('div', 'prop-head');
const itemTitle = el('h2', 'prop-title', 'Item');
const itemSelect = el('select', 'item-rule');
itemSelect.setAttribute('aria-label', 'Rule that sets the flex properties of the selected item');
itemSelect.title = 'Rule that sets the flex properties of the selected item';
itemSelect.addEventListener('change', () => {
  const item = selectedItem();
  if (!item) return;
  item.ruleKey = itemSelect.value || undefined;
  persist();
  render();
});
const newRuleBtn = button(
  'btn secondary',
  'New rule',
  'Create a rule such as "<container> > :nth-child(n)" for the selected item',
  () => {
    const item = selectedItem();
    if (!item) return;
    send({ type: 'createItemRule', itemId: String(item.id), index: items.indexOf(item) + 1 });
  }
);
itemHead.append(itemTitle, itemSelect, newRuleBtn);
const itemNote = el('p', 'note');
itemNote.setAttribute('aria-live', 'polite');
itemCard.append(itemHead, itemNote);

interface ItemRow {
  prop: FlexItemProp;
  input: HTMLInputElement;
  reset: HTMLButtonElement;
  dot: HTMLElement;
}
const itemRows: ItemRow[] = [];
const itemRowsBox = el('div', 'gap-rows');
itemCard.append(itemRowsBox);
const ITEM_SUGGESTIONS: Readonly<Record<FlexItemProp, readonly string[]>> = {
  'flex-grow': ['0', '1', '2'],
  'flex-shrink': ['0', '1'],
  'flex-basis': ['auto', '0', 'content', '100px', '25%'],
};
for (const prop of ['flex-grow', 'flex-shrink', 'flex-basis'] as const) {
  const row = el('div', 'gap-row');
  const dot = el('span', 'dot');
  dot.title = 'Declared in the file';
  const label = el('code', 'gap-label', prop);
  const input = el('input', 'gap-input');
  input.type = 'text';
  input.placeholder = ITEM_DEFAULTS[prop];
  input.spellcheck = false;
  input.setAttribute('aria-label', prop);
  const datalist = el('datalist');
  datalist.id = `suggest-${prop}`;
  for (const v of ITEM_SUGGESTIONS[prop]) {
    const option = el('option');
    option.value = v;
    datalist.append(option);
  }
  input.setAttribute('list', datalist.id);
  const reset = button('reset', '↺', 'Reset to default (removes the declaration)', () => resetItemProp(prop));
  const commit = (): void => {
    const bound = boundCandidate(selectedItem());
    if (input.value.trim() !== (bound?.declared[prop] ?? '')) setItemProp(prop, input.value);
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
  });
  row.append(dot, label, input, reset, datalist);
  itemRows.push({ prop, input, reset, dot });
  itemRowsBox.append(row);
}

// Option sections
interface Section {
  prop: FlexContainerEnumProp;
  root: HTMLElement;
  value: HTMLElement;
  dot: HTMLElement;
  reset: HTMLButtonElement;
  buttons: Map<string, HTMLButtonElement>;
}
const sections: Section[] = [];

const SECTION_TITLES: ReadonlyArray<readonly [FlexContainerEnumProp, string]> = [
  ['flex-direction', 'Direction'],
  ['justify-content', 'Justify content'],
  ['align-items', 'Align items'],
  ['align-content', 'Align content'],
  ['flex-wrap', 'Wrap'],
];

function buildSection(prop: FlexContainerEnumProp, title: string): Section {
  const root = el('section', 'card prop');
  const head = el('div', 'prop-head');
  const dot = el('span', 'dot');
  dot.title = 'Declared in the file';
  const name = el('h2', 'prop-title', title);
  const code = el('code', 'prop-name', prop);
  const value = el('span', 'prop-value');
  const reset = button('reset', '↺', 'Reset to default (removes the declaration)', () => resetProp(prop));
  head.append(dot, name, code, value, reset);
  root.append(head);

  const group = el('div', 'options');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);
  const buttons = new Map<string, HTMLButtonElement>();
  for (const v of FLEX_CONTAINER_VALUES[prop]) {
    const b = button('opt', '', OPTION_DESCRIPTIONS[`${prop}:${v}`] ?? v, () => {
      if (effective(prop) !== v) setProp(prop, v);
    });
    b.dataset.value = v;
    b.innerHTML = iconSvg(prop, v); // static SVG generated by icons.ts, never user input
    b.append(el('span', 'name', v));
    buttons.set(v, b);
    group.append(b);
  }
  root.append(group);
  if (PROPERTY_HINTS[prop]) {
    const hint = el('p', 'note', PROPERTY_HINTS[prop]);
    hint.hidden = true;
    hint.dataset.for = prop;
    root.append(hint);
  }
  return { prop, root, value, dot, reset, buttons };
}

for (const [prop, title] of SECTION_TITLES) sections.push(buildSection(prop, title));

// Gap section
interface GapRow {
  prop: FlexContainerLengthProp;
  input: HTMLInputElement;
  minus: HTMLButtonElement;
  plus: HTMLButtonElement;
  reset: HTMLButtonElement;
  dot: HTMLElement;
}
const gapRows: GapRow[] = [];
const gapSection = el('section', 'card prop');
{
  const head = el('div', 'prop-head');
  head.append(el('h2', 'prop-title', 'Gap'));
  gapSection.append(head);
  const hint = el('p', 'note', PROPERTY_HINTS.gap);
  const rows = el('div', 'gap-rows');
  for (const prop of ['gap', 'row-gap', 'column-gap'] as const) {
    const row = el('div', 'gap-row');
    const dot = el('span', 'dot');
    dot.title = 'Declared in the file';
    const label = el('code', 'gap-label', prop);
    const input = el('input', 'gap-input');
    input.type = 'text';
    input.placeholder = '0';
    input.spellcheck = false;
    input.setAttribute('aria-label', prop);
    const minus = button('step', '−', `Decrease ${prop} (Shift = ×10)`, (e) => stepLength(prop, -1, e.shiftKey));
    const plus = button('step', '+', `Increase ${prop} (Shift = ×10)`, (e) => stepLength(prop, 1, e.shiftKey));
    const reset = button('reset', '↺', 'Reset to default (removes the declaration)', () => resetProp(prop));
    const commit = (): void => {
      if (input.value.trim() !== (declared[prop] ?? '')) setProp(prop, input.value);
    };
    input.addEventListener('change', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commit();
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        stepLength(prop, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
      }
    });
    row.append(dot, label, minus, input, plus, reset);
    rows.append(row);
    gapRows.push({ prop, input, minus, plus, reset, dot });
  }
  gapSection.append(hint, rows);
}

// Generated CSS
const codeSection = el('section', 'card');
const codeTitle = el('h2', 'prop-title', 'CSS');
const codeBlock = el('pre', 'code');
codeSection.append(codeTitle, codeBlock);

const mixinNote = el('div', 'banner info');
mixinNote.setAttribute('role', 'status');
mixinNote.hidden = true;
mixinNote.textContent = 'This rule also uses mixins (@include or mixin calls). Flex properties they provide are not shown here.';

app.append(header, lostBanner, mixinNote, previewSection, itemCard, ...sections.map((s) => s.root), gapSection, codeSection);

// ───────────────────────────── rendering ─────────────────────────────

const ORDER: FlexContainerProp[] = [
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'align-content',
  'gap',
  'row-gap',
  'column-gap',
];

function cssText(): string {
  return ORDER.filter((p) => declared[p] !== undefined)
    .map((p) => `${p}: ${declared[p]};`)
    .join('\n');
}

function supported(property: string, value: string): boolean {
  return typeof CSS === 'undefined' || typeof CSS.supports !== 'function' || CSS.supports(property, value);
}

function applyContainerStyles(): void {
  const s = stage.style;
  const set = (property: string, value: string | undefined): void => {
    s.setProperty(property, value !== undefined && supported(property, value) ? value : '');
  };
  set('flex-direction', effective('flex-direction'));
  set('flex-wrap', effective('flex-wrap'));
  set('justify-content', effective('justify-content'));
  set('align-items', effective('align-items'));
  set('align-content', effective('align-content'));
  // Only longhands are written: clearing a longhand after setting the `gap` shorthand would drop half of it.
  const [shorthandRow, shorthandColumn] = splitTopLevel(declared.gap);
  set('row-gap', declared['row-gap'] ?? shorthandRow);
  set('column-gap', declared['column-gap'] ?? shorthandColumn ?? shorthandRow);
}

/** Splits "10px 20px" into its parts without breaking inside functions such as calc(1px + 2px). */
function splitTopLevel(value: string | undefined): string[] {
  if (!value) return [];
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (current) parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function syncItemNodes(): void {
  const existing = new Map<number, HTMLButtonElement>();
  stage.querySelectorAll<HTMLButtonElement>('.item').forEach((n) => existing.set(Number(n.dataset.id), n));
  const keep = new Set(items.map((i) => i.id));
  for (const [id, node] of existing) if (!keep.has(id)) node.remove();
  items.forEach((item, index) => {
    let node = existing.get(item.id);
    if (!node) {
      node = el('button', 'item', String(index + 1));
      node.type = 'button';
      node.dataset.id = String(item.id);
      node.addEventListener('click', () => {
        selected = selected === item.id ? null : item.id;
        persist();
        renderPreview(false);
      });
    }
    node.textContent = String(index + 1);
    node.setAttribute('aria-label', `Item ${index + 1}${boundCandidate(item) ? ', bound to a rule' : ''}`);
    node.style.minWidth = `${Math.round(BASE_W[index % BASE_W.length] * item.scale)}px`;
    node.style.minHeight = `${Math.round(BASE_H[index % BASE_H.length] * item.scale)}px`;
    // Unbound items keep the browser defaults, which is what the file says for them.
    const bound = boundCandidate(item);
    for (const prop of ['flex-grow', 'flex-shrink', 'flex-basis'] as const) {
      const value = bound ? (bound.declared[prop] ?? ITEM_DEFAULTS[prop]) : undefined;
      node.style.setProperty(prop, value !== undefined && supported(prop, value) ? value : '');
    }
    node.classList.toggle('selected', item.id === selected);
    node.setAttribute('aria-pressed', String(item.id === selected));
    stage.append(node); // re-appending in order keeps DOM order equal to the items array
  });
}

// ───────────────────────────── keyboard and item menu ─────────────────────────────

const itemMenu = el('div', 'ctx-menu');
itemMenu.setAttribute('role', 'menu');
itemMenu.setAttribute('aria-label', 'Item actions');
itemMenu.hidden = true;
previewSection.append(itemMenu);

function nodeFor(id: number): HTMLButtonElement | undefined {
  return Array.from(stage.querySelectorAll<HTMLButtonElement>('.item')).find((n) => n.dataset.id === String(id));
}

function selectItem(id: number): void {
  selected = id;
  persist();
  renderPreview(false);
}

function closeMenu(restoreFocus: boolean): void {
  if (itemMenu.hidden) return;
  itemMenu.hidden = true;
  if (restoreFocus && selected !== null) nodeFor(selected)?.focus();
}

function menuEntry(label: string, enabled: boolean, run: () => void): HTMLButtonElement {
  const entry = el('button', 'ctx-entry', label);
  entry.type = 'button';
  entry.setAttribute('role', 'menuitem');
  entry.tabIndex = -1;
  entry.disabled = !enabled;
  entry.addEventListener('click', () => {
    closeMenu(true);
    run();
  });
  return entry;
}

function buildMenu(): void {
  const item = selectedItem();
  const bound = boundCandidate(item);
  const declaredProps = bound ? (['flex-grow', 'flex-shrink', 'flex-basis'] as const).filter((p) => bound.declared[p] !== undefined) : [];
  itemMenu.replaceChildren(
    menuEntry('Create rule for this item', !!item && !bound, () => newRuleBtn.click()),
    menuEntry('Reset flex properties', declaredProps.length > 0, () => declaredProps.forEach((p) => resetItemProp(p))),
    menuEntry('Remove item', items.length > 1, () => removeBtn.click())
  );
}

function openMenu(node: HTMLElement, x: number, y: number): void {
  selectItem(Number(node.dataset.id));
  buildMenu();
  itemMenu.hidden = false;
  const host = previewSection.getBoundingClientRect();
  itemMenu.style.left = `${Math.max(0, Math.min(x - host.left, host.width - itemMenu.offsetWidth))}px`;
  itemMenu.style.top = `${y - host.top}px`;
  itemMenu.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
}

stage.addEventListener('contextmenu', (e) => {
  const node = (e.target as HTMLElement).closest<HTMLElement>('.item');
  if (!node) return;
  e.preventDefault();
  openMenu(node, e.clientX, e.clientY);
});

stage.addEventListener('keydown', (e) => {
  const node = (e.target as HTMLElement).closest<HTMLElement>('.item');
  if (!node) return;
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault();
    const r = node.getBoundingClientRect();
    openMenu(node, r.left, r.bottom);
    return;
  }
  const last = items.length - 1;
  const index = items.findIndex((i) => i.id === Number(node.dataset.id));
  const targets: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowUp: index - 1,
    ArrowRight: index + 1,
    ArrowDown: index + 1,
    Home: 0,
    End: last,
  };
  const target = targets[e.key];
  if (target === undefined) return;
  e.preventDefault();
  const next = items[Math.max(0, Math.min(last, target))];
  selectItem(next.id);
  nodeFor(next.id)?.focus();
});

itemMenu.addEventListener('keydown', (e) => {
  const entries = Array.from(itemMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMenu(true);
    return;
  }
  if (e.key === 'Tab') {
    closeMenu(false);
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const current = entries.indexOf(document.activeElement as HTMLButtonElement);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  const next = current < 0 ? (step > 0 ? 0 : entries.length - 1) : (current + step + entries.length) % entries.length;
  entries[next]?.focus();
});

document.addEventListener('pointerdown', (e) => {
  if (!itemMenu.contains(e.target as Node)) closeMenu(false);
});
window.addEventListener('blur', () => closeMenu(false));

/** FLIP animation: layout changes of flex items cannot be transitioned by CSS alone. */
function renderPreview(animate: boolean): void {
  const nodes = (): HTMLElement[] => Array.from(stage.querySelectorAll<HTMLElement>('.item'));
  const before = new Map<string, DOMRect>();
  if (animate && !reduceMotion()) nodes().forEach((n) => before.set(n.dataset.id ?? '', n.getBoundingClientRect()));

  applyContainerStyles();
  syncItemNodes();

  if (before.size > 0) {
    for (const n of nodes()) {
      const prev = before.get(n.dataset.id ?? '');
      if (!prev || typeof n.animate !== 'function') continue;
      const next = n.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: 220,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      });
    }
  }

  const item = items.find((i) => i.id === selected);
  sizeInput.disabled = !item;
  if (item) sizeInput.value = String(item.scale);
  itemHint.textContent = item ? `Item ${items.indexOf(item) + 1} selected` : 'Click an item to select it';
  addBtn.disabled = items.length >= MAX_ITEMS;
  removeBtn.disabled = items.length <= 1;
  renderItemControls();
}

let optionsSignature = '';

function renderItemControls(): void {
  const item = selectedItem();
  const bound = boundCandidate(item);

  const signature = candidates.map((c) => `${c.key}\u0000${c.label}`).join('\n');
  if (signature !== optionsSignature) {
    optionsSignature = signature;
    const none = el('option', undefined, 'None (not styled)');
    none.value = '';
    const options = candidates.map((c) => Object.assign(el('option', undefined, c.label), { value: c.key }));
    itemSelect.replaceChildren(none, ...options);
  }
  itemSelect.value = bound ? bound.key : '';
  itemSelect.disabled = !item || ruleLost;
  newRuleBtn.disabled = !item || ruleLost;

  itemNote.textContent = !item
    ? 'Select an item in the preview to edit its flex properties.'
    : bound
      ? `Sets the flex properties in ${bound.label}.`
      : 'Choose the rule that styles this item, or create a new one.';

  for (const row of itemRows) {
    const value = bound?.declared[row.prop];
    if (document.activeElement !== row.input) row.input.value = value ?? '';
    row.input.disabled = !bound || ruleLost;
    row.dot.classList.toggle('on', value !== undefined);
    row.reset.hidden = value === undefined;
  }
}

function render(): void {
  selectorLabel.textContent = selector || 'Flexbox';
  fileLabel.textContent = fileName;
  lostBanner.hidden = !ruleLost;
  mixinNote.hidden = !usesMixins || ruleLost;
  document.body.classList.toggle('lost', ruleLost);

  const wrapActive = effective('flex-wrap') !== 'nowrap';
  for (const s of sections) {
    const isDeclared = declared[s.prop] !== undefined;
    const current = effective(s.prop);
    s.value.textContent = isDeclared ? current : `${current} · default`;
    s.value.classList.toggle('is-default', !isDeclared);
    s.dot.classList.toggle('on', isDeclared);
    s.reset.hidden = !isDeclared;
    for (const [value, b] of s.buttons) {
      b.classList.toggle('active', value === current);
      b.classList.toggle('is-default', value === CSS_DEFAULTS[s.prop]);
      b.setAttribute('aria-pressed', String(value === current));
    }
    if (s.prop === 'align-content') {
      s.root.classList.toggle('dimmed', !wrapActive);
      const note = s.root.querySelector<HTMLElement>('.note');
      if (note) note.hidden = wrapActive;
    }
  }

  for (const g of gapRows) {
    const value = declared[g.prop];
    if (document.activeElement !== g.input) g.input.value = value ?? '';
    g.input.classList.toggle('declared', value !== undefined);
    g.dot.classList.toggle('on', value !== undefined);
    g.reset.hidden = value === undefined;
    const numeric = NUMBER.test((value ?? '0').trim());
    g.minus.disabled = g.plus.disabled = !numeric;
    g.minus.title = g.plus.title = numeric ? `${g.prop} (Shift = ×10)` : 'The value uses a variable or expression';
  }

  const css = cssText();
  codeBlock.textContent = css || '/* all defaults: nothing declared */';
  codeBlock.classList.toggle('empty', !css);
  copyBtn.disabled = !css;
  resetAllBtn.disabled = !css;

  renderPreview(true);
}

window.addEventListener('message', (event: MessageEvent<ExtensionToWebview>) => {
  const msg = event.data;
  if (msg.type === 'state') {
    selector = msg.selector;
    fileName = msg.fileName;
    declared = { ...msg.declared };
    usesMixins = msg.usesMixins;
    ruleLost = false;
    candidates = msg.candidates.map((c) => ({ ...c, declared: { ...c.declared } }));
    // A bound rule that no longer exists (deleted or renamed) leaves its item unbound.
    const keys = new Set(candidates.map((c) => c.key));
    let dirty = false;
    for (const item of items) {
      if (item.ruleKey && !keys.has(item.ruleKey)) {
        delete item.ruleKey;
        dirty = true;
      }
    }
    if (dirty) persist();
  } else if (msg.type === 'ruleLost') {
    ruleLost = true;
  } else if (msg.type === 'bindItem') {
    const item = items.find((i) => String(i.id) === msg.itemId);
    if (item) {
      item.ruleKey = msg.key;
      persist();
    }
  }
  render();
});


render();
send({ type: 'ready' });

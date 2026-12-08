import { isContainerProp, isItemProp } from '../model/defaults';
import { FlexContainerProp, FlexItemProp } from '../model/FlexContainerConfig';

/** Values currently written in the file (absent = CSS default in effect). */
export type DeclaredValues = Partial<Record<FlexContainerProp, string>>;
export type ItemDeclaredValues = Partial<Record<FlexItemProp, string>>;

/** A rule in the document that a preview item can be bound to. */
export interface ItemCandidate {
  readonly key: string;
  readonly label: string;
  readonly selector: string;
  readonly declared: ItemDeclaredValues;
}

export interface StateMessage {
  readonly type: 'state';
  readonly selector: string;
  readonly fileName: string;
  readonly declared: DeclaredValues;
  /** The rule calls mixins whose flex properties cannot be shown. */
  readonly usesMixins: boolean;
  readonly candidates: readonly ItemCandidate[];
}
export interface RuleLostMessage {
  readonly type: 'ruleLost';
}
/** Tells the webview which rule a newly created item rule has, so the item can stay bound to it. */
export interface BindItemMessage {
  readonly type: 'bindItem';
  readonly itemId: string;
  readonly key: string;
}
export type ExtensionToWebview = StateMessage | RuleLostMessage | BindItemMessage;

export type WebviewToExtension =
  | { readonly type: 'ready' }
  | { readonly type: 'setProperty'; readonly prop: FlexContainerProp; readonly value: string }
  | { readonly type: 'resetProperty'; readonly prop: FlexContainerProp }
  | { readonly type: 'resetAll' }
  | { readonly type: 'setItemProperty'; readonly key: string; readonly prop: FlexItemProp; readonly value: string }
  | { readonly type: 'resetItemProperty'; readonly key: string; readonly prop: FlexItemProp }
  | { readonly type: 'createItemRule'; readonly itemId: string; readonly index: number }
  | { readonly type: 'copy'; readonly text: string };

const MAX_VALUE_LENGTH = 200;
const MAX_COPY_LENGTH = 10_000;
const MAX_KEY_LENGTH = 500;
const MAX_ITEM_ID_LENGTH = 100;
const MAX_ITEM_INDEX = 999;

/** Runtime validation: the webview is untrusted input from the extension's point of view. */
export function parseWebviewMessage(raw: unknown): WebviewToExtension | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case 'ready':
    case 'resetAll':
      return { type: m.type };
    case 'setProperty':
      return typeof m.prop === 'string' &&
        isContainerProp(m.prop) &&
        typeof m.value === 'string' &&
        m.value.length <= MAX_VALUE_LENGTH
        ? { type: 'setProperty', prop: m.prop, value: m.value }
        : undefined;
    case 'resetProperty':
      return typeof m.prop === 'string' && isContainerProp(m.prop)
        ? { type: 'resetProperty', prop: m.prop }
        : undefined;
    case 'setItemProperty':
      return typeof m.key === 'string' &&
        m.key.length <= MAX_KEY_LENGTH &&
        typeof m.prop === 'string' &&
        isItemProp(m.prop) &&
        typeof m.value === 'string' &&
        m.value.length <= MAX_VALUE_LENGTH
        ? { type: 'setItemProperty', key: m.key, prop: m.prop, value: m.value }
        : undefined;
    case 'resetItemProperty':
      return typeof m.key === 'string' &&
        m.key.length <= MAX_KEY_LENGTH &&
        typeof m.prop === 'string' &&
        isItemProp(m.prop)
        ? { type: 'resetItemProperty', key: m.key, prop: m.prop }
        : undefined;
    case 'createItemRule':
      return typeof m.itemId === 'string' &&
        m.itemId.length <= MAX_ITEM_ID_LENGTH &&
        Number.isInteger(m.index) &&
        (m.index as number) >= 1 &&
        (m.index as number) <= MAX_ITEM_INDEX
        ? { type: 'createItemRule', itemId: m.itemId, index: m.index as number }
        : undefined;
    case 'copy':
      return typeof m.text === 'string' && m.text.length <= MAX_COPY_LENGTH
        ? { type: 'copy', text: m.text }
        : undefined;
    default:
      return undefined;
  }
}

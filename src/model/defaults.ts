import {
  FLEX_CONTAINER_LENGTH_PROPS,
  FLEX_CONTAINER_VALUES,
  FlexContainerEnumProp,
  FlexContainerLengthProp,
  FlexContainerProp,
  FlexItemProp,
  FlexProp,
} from './FlexContainerConfig';

/** Initial CSS value of each flex item property. */
export const ITEM_DEFAULTS: Readonly<Record<FlexItemProp, string>> = {
  'flex-grow': '0',
  'flex-shrink': '1',
  'flex-basis': 'auto',
};

/** Initial CSS value of each container property. */
export const CSS_DEFAULTS: Readonly<Record<FlexContainerProp, string>> = {
  'flex-direction': 'row',
  'flex-wrap': 'nowrap',
  'justify-content': 'flex-start',
  'align-items': 'stretch',
  'align-content': 'stretch',
  gap: '0',
  'row-gap': '0',
  'column-gap': '0',
};

const LENGTH_PROPS: ReadonlySet<string> = new Set<string>(FLEX_CONTAINER_LENGTH_PROPS);

export function isLengthProp(prop: string): prop is FlexContainerLengthProp {
  return LENGTH_PROPS.has(prop);
}

export function isContainerProp(prop: string): prop is FlexContainerProp {
  return Object.prototype.hasOwnProperty.call(CSS_DEFAULTS, prop);
}

export function isItemProp(prop: string): prop is FlexItemProp {
  return Object.prototype.hasOwnProperty.call(ITEM_DEFAULTS, prop);
}

export function isFlexProp(prop: string): prop is FlexProp {
  return isContainerProp(prop) || isItemProp(prop);
}

/** True when the value is equivalent to the CSS initial value of the property. */
export function isDefaultValue(prop: FlexProp, value: string): boolean {
  const v = value.trim().toLowerCase();
  if (isItemProp(prop)) {
    if (prop === 'flex-basis') return v === ITEM_DEFAULTS[prop];
    return isNumeric(v) && Number(v) === Number(ITEM_DEFAULTS[prop]);
  }
  if (isLengthProp(prop)) return v === 'normal' || /^0(px|em|rem|%)?$/.test(v);
  return v === CSS_DEFAULTS[prop];
}

/** Guards against invalid values and against anything that could break out of a declaration. */
export function isValidValue(prop: FlexProp, value: string): boolean {
  const v = value.trim();
  if (v.length === 0) return false;
  if (isItemProp(prop)) {
    // Grow and shrink are unitless non-negative numbers; a variable or interpolation is accepted as well.
    if (prop !== 'flex-basis' && isNumeric(v) && Number(v) >= 0) return true;
    if (prop !== 'flex-basis' && !/(var\(|[$@]|#\{)/.test(v)) return false;
    return isSafeText(v);
  }
  if (isLengthProp(prop)) return isSafeText(v);
  return (FLEX_CONTAINER_VALUES[prop as FlexContainerEnumProp] as readonly string[]).includes(v);
}

/** Sass / Less interpolation (#{$x}, @{x}) is legitimate; any other brace or ';' could break out. */
function isSafeText(v: string): boolean {
  const withoutInterpolation = v.replace(/#\{[^{}]*\}|@\{[^{}]*\}/g, '');
  return !/[;{}\r\n]/.test(withoutInterpolation);
}

function isNumeric(v: string): boolean {
  return /^\d*\.?\d+$/.test(v);
}

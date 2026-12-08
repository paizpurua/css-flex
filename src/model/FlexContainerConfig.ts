/** Allowed values for each enumerated container property. */
export const FLEX_CONTAINER_VALUES = {
  'flex-direction': ['row', 'row-reverse', 'column', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'],
  'align-items': ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
  'align-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'stretch', 'space-evenly'],
} as const;

export type FlexContainerEnumProp = keyof typeof FLEX_CONTAINER_VALUES;

/** Length properties (free text: variables, calc(), etc. are allowed). */
export const FLEX_CONTAINER_LENGTH_PROPS = ['gap', 'row-gap', 'column-gap'] as const;
export type FlexContainerLengthProp = (typeof FLEX_CONTAINER_LENGTH_PROPS)[number];

export type FlexContainerProp = FlexContainerEnumProp | FlexContainerLengthProp;

/** Properties whose presence marks a rule as a Flexbox container. */
export const FLEX_RELATED_PROPS: ReadonlySet<string> = new Set<string>([
  ...Object.keys(FLEX_CONTAINER_VALUES),
  ...FLEX_CONTAINER_LENGTH_PROPS,
]);

/** Flex item properties edited from the panel. The `flex` shorthand is not offered. */
export const FLEX_ITEM_PROPS = ['flex-grow', 'flex-shrink', 'flex-basis'] as const;
export type FlexItemProp = (typeof FLEX_ITEM_PROPS)[number];

export type FlexProp = FlexContainerProp | FlexItemProp;

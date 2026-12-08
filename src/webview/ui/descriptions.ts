/** Tooltip text shown when hovering each option. */
export const OPTION_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'flex-direction:row': 'Items flow left to right (main axis is horizontal).',
  'flex-direction:row-reverse': 'Items flow right to left.',
  'flex-direction:column': 'Items flow top to bottom (main axis is vertical).',
  'flex-direction:column-reverse': 'Items flow bottom to top.',

  'justify-content:flex-start': 'Pack items at the start of the main axis.',
  'justify-content:center': 'Center items along the main axis.',
  'justify-content:flex-end': 'Pack items at the end of the main axis.',
  'justify-content:space-between': 'Equal space between items; first and last touch the edges.',
  'justify-content:space-around': 'Equal space around each item; edges get half the space.',
  'justify-content:space-evenly': 'Equal space between items and at both edges.',

  'align-items:stretch': 'Stretch items to fill the cross axis (when their cross size is auto).',
  'align-items:flex-start': 'Align items at the start of the cross axis.',
  'align-items:center': 'Center items on the cross axis.',
  'align-items:flex-end': 'Align items at the end of the cross axis.',
  'align-items:baseline': 'Align items by the baseline of their text.',

  'align-content:flex-start': 'Pack lines at the start of the cross axis.',
  'align-content:center': 'Center the lines on the cross axis.',
  'align-content:flex-end': 'Pack lines at the end of the cross axis.',
  'align-content:space-between': 'Equal space between lines; first and last touch the edges.',
  'align-content:space-around': 'Equal space around each line.',
  'align-content:space-evenly': 'Equal space between lines and at both edges.',
  'align-content:stretch': 'Lines grow to fill the remaining cross-axis space.',

  'flex-wrap:nowrap': 'Keep all items on a single line (they may shrink or overflow).',
  'flex-wrap:wrap': 'Items wrap onto additional lines, top to bottom.',
  'flex-wrap:wrap-reverse': 'Items wrap onto additional lines, bottom to top.',
};

export const PROPERTY_HINTS: Readonly<Record<string, string>> = {
  'align-content': 'Only has an effect when flex-wrap is wrap or wrap-reverse and there are several lines.',
  gap: 'Space between rows and columns. row-gap and column-gap override it per axis.',
};

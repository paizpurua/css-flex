# Changelog

All notable changes to CSS Flex are documented in this file.

## [0.0.1]

First public preview.

- Visual Flexbox editor for CSS, SCSS and LESS: container properties (`display`, `flex-direction`,
  `flex-wrap`, `justify-content`, `align-items`, `align-content`, `gap`) and item properties
  (`flex-grow`, `flex-shrink`, `flex-basis`).
- Resolved selectors for nested SCSS and LESS rules (`&`, `&__body`, `& + &`, `> .b`).
- Nested `@media`, `@include`, `@if`, `@mixin` and LESS detached rulesets are edited as their own scope.
- Interpolation (`#{$gap}px`, `@{gap}`) is accepted as a value.
- CodeLens above each Flexbox rule, a code action inside rules, and the `cssFlex.codeLens.enabled` setting.
- Keyboard navigation between items and an item context menu.
- Keyboard navigation for the panel and ARIA labels with live regions for screen readers.
- Bundled Inter typeface.

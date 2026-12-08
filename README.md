<div align="center">

<img src="media/cover.png" alt="CSS-Flex: Visual Flexbox Editor for VS Code. Stop fighting with Flexbox. Start seeing it.">

<p>Design, preview and fine-tune your CSS Flexbox layouts visually, without leaving VS Code.</p>

<a href="https://github.com/paizpurua/css-flex"><img src="https://img.shields.io/badge/VS%20Code-Extension-007ACC" alt="VS Code Extension"></a>
<a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6" alt="TypeScript"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-lightgrey" alt="MIT License"></a>

<h3>CSS-Flex in action</h3>

<img src="media/demo.gif" alt="CSS-Flex demo: opening the visual editor and changing flex properties" width="800">

</div>

## Flexbox, made visual

<table>
  <tr>
    <td valign="top"><br><p><img src="media/icons/controls.png" width="24" alt=""></p><p><b>Visual controls</b></p><p>Configure Flexbox properties intuitively. Set <code>display</code>, <code>flex-direction</code>, <code>flex-wrap</code>, <code>justify-content</code>, <code>align-items</code>, <code>align-content</code> and <code>gap</code> on the container, and <code>flex-grow</code>, <code>flex-shrink</code> and <code>flex-basis</code> on its items.</p></td>
    <td valign="top"><br><p><img src="media/icons/preview.png" width="24" alt=""></p><p><b>Live preview</b></p><p>See layout changes instantly as you edit them.</p></td>
  </tr>
  <tr>
    <td valign="top"><br><p><img src="media/icons/sync.png" width="24" alt=""></p><p><b>CSS synchronization</b></p><p>Keep your stylesheet in sync. Every change is written straight back to your source.</p></td>
    <td valign="top"><br><p><img src="media/icons/syntax.png" width="24" alt=""></p><p><b>CSS, SCSS &amp; LESS</b></p><p>Work with your preferred stylesheet. Nested rules (<code>&amp;</code>) and <code>@media</code>, <code>@include</code> and <code>@mixin</code> bodies are edited as their own scope.</p></td>
  </tr>
</table>

## Screenshots

**Open the editor from the context menu**

<img src="media/screenshots/context-menu.png" alt="Editor context menu with the Flexbox: Open Visual Editor command">

**Visual editor next to your stylesheet**

<img src="media/screenshots/panel.png" alt="Flexbox visual editor beside an SCSS file, with the preview items and the Direction and Justify content controls">

**Alignment, wrap and gap controls**

<img src="media/screenshots/controls.png" alt="Align items, align content, wrap and gap controls in the Flexbox visual editor">

## Usage

Place the cursor inside a rule that uses Flexbox and run **Flexbox: Open Visual Editor** from the Command Palette
or from the editor context menu. Each Flexbox rule also gets a **Flexbox editor** lens above its selector that
summarises its direction, justification and gap, and the lightbulb offers **Open Flexbox visual editor** inside
the rule. Set `cssFlex.codeLens.enabled` to `false` to hide the lenses.

To style the children, select an item in the preview and choose the rule that sets its `flex-grow`,
`flex-shrink` and `flex-basis` in the **Item** dropdown. Rules that are not in the list can be created with
**New rule**, which adds `<container> > :nth-child(n) { }` right after the container. The binding between an item
and its rule lasts while the panel stays open; the panel does not save it in the workspace.

In the preview, the arrow keys move the selection between items (Home and End jump to the first and last).
Right-click an item, or press the Context Menu key or Shift+F10, to open its menu: create its rule, reset its
flex properties or remove it. Escape closes the menu.

## Development

```bash
npm install
npm test        # compile + unit tests
```

Press `F5` in VS Code to launch an Extension Development Host.

The panel uses Inter, bundled in `media/fonts/` under the SIL Open Font License (see `media/fonts/Inter-LICENSE.txt`).

## Supported syntax

- **CSS**, **SCSS** and **LESS** (`.sass` indented syntax is not supported).
- Nested rules with `&` (the panel shows the resolved selector, e.g. `.card__body`).
- Nested `@media`, `@include x { }`, `@if` and `@mixin` bodies are edited as their own scope.
- Sass/Less variables and interpolation (`$gap`, `@gap`, `#{$gap}px`) are preserved as written.

## Known limitations

- Flex properties provided by a mixin (`@include`, LESS mixin calls) cannot be resolved; the panel tells you
  when a rule uses mixins.
- Files larger than 2 MB are not analysed.
- The `flex` shorthand in a bound rule can override `flex-grow`, `flex-shrink` and `flex-basis` set in the same rule
  or in later ones; the panel shows the longhands only.
- Item bindings are not saved in the workspace: reopening the panel starts with no bound items.
- Styles embedded in HTML, Vue, Svelte or CSS-in-JS are not supported yet.

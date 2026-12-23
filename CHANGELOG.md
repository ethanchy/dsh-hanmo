# Changelog

## 1.7.12

The rounded selection boxes are painted on a body-level layer above the chat column, so an overlay from
elsewhere in the app — a menu, a popover, the tab strip's panels — could show the selection highlight
through its surface when that overlay sits in a lower stacking context. While a selection is active the
boxes are now cut out under any positioned, painted overlay hit-tested over them (the tab list panel,
sticky headers, the composer card), and the layer redraws when DOM nodes are added or removed anywhere
so opening or closing a popup takes effect immediately.

## 1.7.11

The active tab in dsh-multi-session is a rectangle plus two outward feet, so styling .dms-tab left a
rectangle's bottom edge and bottom corners showing beside the feet. The frost and the rim now go on the
tab's sheet ([data-dms-sheet]), with the tone and the blur handed to the plugin as --dms-sheet-fill /
--dms-sheet-blur so every part of the drawn tab is painted from one value, and the rim is three sides
only — the tab meets the floor line with no edge of its own. Works with older plugin versions too: the
sheet is painted directly, it just loses the corner fill there.

## 1.7.10

Supports DSH 0.3.0. DSH 0.3.0 checks a plugin's declared DSH range at startup and skipped this bundle ("plugin ... is incompatible with dsh 0.3.0-rc.1"), so the theme, sidebar and file preview disappeared. `engines.dsh` now also accepts `^0.3.0-rc.1`; nothing in the plugin changed, and it still runs on 0.2.x.

## 1.7.9

Documentation only: the install section leads with `dsh plugin --profile web add dsh-hanmo`.

## 1.7.8

Documentation only: the install section now also shows the shell form `dsh plugin --profile web add dsh-hanmo`.

## 1.7.7

Published to npm as the unscoped package `dsh-hanmo`, so `npm i dsh-hanmo` works. The plugin id changes from `@xiaonerner0821/dsh-hanmo` to `dsh-hanmo`.

## 1.7.6

First version published to npm as `@xiaonerner0821/dsh-hanmo`, by the release
workflow on a version tag (GitHub Actions, provenance signed).

- The stats row under the composer takes one opaque tone from the theme, so Edge
  and Firefox paint the same chip and text scrolling behind never shows through.
- The conversation header's halo no longer reaches the tool and reasoning rows in
  the transcript.
- Selecting inline code that wraps no longer stacks a full-height highlight band
  on every line.
- File preview: the address bar has extension badges, a raised active tab, and a
  breadcrumb path that copies the whole path on click.

## 1.0.0

First public release. Earlier builds (1.9.x) were private and shipped as
`@local/magpie-sidebar`.

- Sidebar: outlined tiles with a cyan glow, a selection that slides between rows on a spring, a comet trace on New Session.
- Main panel: glass composer, a stats chip and a separate context-meter chip.
- Colour themes: Han (default), One Dark Pro, Dracula, Monokai, Night Owl, Solarized and GitHub. Each is also registered with DSH's theme service, so it appears in Settings > General.
- Appearance popover in the session header: theme, light/dark, UI and code fonts, font sizes, text colour (per theme) and panel opacity.
- File preview tab in the main panel with Shiki highlighting and a diff toolbar.
- File editor in the preview tab built on CodeMirror 6: syntax highlighting, search (Ctrl+F), undo history, Tab/Shift+Tab indent, Ctrl+S save. It loads on first edit from `client.editor.js` and falls back to a plain textarea if that file cannot load.

### Changes from the private builds

- Package renamed to `@xiaonerner0821/dsh-hanmo`; the DOM marker is now `data-hanmo`.
- localStorage keys moved from `creator-skin:*` / `magpie-sidebar:*` to `hanmo:*`. On first load, settings saved by a private build (theme, fonts, text colour, panel opacity, diff options) are copied to the new keys. The old keys are left untouched.
- Disable or remove `@local/magpie-sidebar` before enabling this package: both register the same theme ids and restyle the same sidebar.

## 1.0.2

- Preview mode: fenced code blocks inside rendered Markdown are now highlighted by the same CodeMirror 6 parser used in 源码 and 编辑 modes. Shiki stays as the fallback and keeps its banner and copy button; the CodeMirror layer replaces only the coloured `<pre>` and re-applies automatically as content streams in.
- Editor and preview syntax colours now follow the active theme via CSS variables (`--shiki-token-*`), with per-token fallbacks for Han and DSH's default palette.
- 源码 mode uses a read-only CodeMirror view (synchronous highlighting, theme-aware selection) instead of a Shiki CodeBlock.
- Text selection inside the file panel is correctly preserved; the conversation-column rounded-selection effect no longer bleeds into the file view.
- Editor source moved into `editor/` in this repository; `npm run build:editor` rebuilds `client.editor.js`.
- The sidebar build marker (`data-hanmo`) now reports 1.0.2.

## 1.0.1

- Appearance popover: added font-weight controls for body text and code (four steps: 300 · 400 · 500 · 600). The selection is persisted in `hanmo:look` and migrates forward with all other look settings.
- New **DeepSeek Harness** entry in the theme picker (also in Settings > General): one click returns DSH to its unthemed look. It lifts the sidebar and main-panel skins, Han's dark palette, the text-colour, opacity and weight layers, and resets the fonts and sizes to DSH's built-in stack; the sizes come back when you leave it. The appearance button, the Settings row and the file preview tab stay, so switching back is one click. The plugin's own controls hide while it is active.
- Fixed: the body-text weight now reaches assistant replies. DSH's Markdown wrapper and table cells set the `font` shorthand, which reset the inherited weight to 400, so only text outside Markdown changed. Table header cells keep their own heavier weight.
- The sidebar build marker (`data-hanmo`) now reports 1.0.1.

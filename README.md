# Hanmo 翰墨

An appearance plugin for the [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh) (DSH) Web UI.

[中文说明](./README.zh-CN.md)

![Hanmo sweeping through its sky themes — Sunset, Sunrise, Deep Sea and Beach — with the comet on New Session](https://raw.githubusercontent.com/xiaonerner0821/dsh-hanmo/main/docs/hanmo.gif)

Full 33-second film: [hanmo-daynight.mp4](https://github.com/xiaonerner0821/dsh-hanmo/releases/download/v1.4.0/hanmo-daynight.mp4)

![Theme picker](https://raw.githubusercontent.com/xiaonerner0821/dsh-hanmo/main/docs/theme-cards.png)

## Features

- **Sidebar**: each nav row is an outlined tile with a soft cyan glow. One selection shape per list slides between rows on a spring. New Session carries a comet trace.
- **Main panel**: a glass composer, a stats chip and a separate context-meter chip.
- **Chat width**: in the header palette or Settings → General, drag the slider or enter a pixel value and press Enter to pin the main conversation width. Escape cancels edits. Auto restores DSH's original sizing and handles. Hiding the composer controls keeps the width. Narrow windows preserve the target; embedded conversations are unaffected.
- **Colour themes**: Han (the default look), **DeepSeek Harness**, One Dark Pro, Dracula, Monokai, Night Owl, Solarized, GitHub, **深海 (Deep Sea)** (looking down into the water: cyan to deep blue, sunlight breaking into shafts at the surface, bubbles rising from below), **沙滩 (Beach)** (clear sky, turquoise sea, a line of surf, warm sand — the foam is noise-built, so no two stretches match), **晚霞 (Afterglow)** (the sky after sundown: in light, deep blue down to mid-sky, then violet and dusty mauve into a coral horizon, with scattered cirrus wisps and light text; in dark, sampled from a photo, magenta-violet through hot rose into orange at the horizon, under a field of broken clouds lit from below), **朝阳 (Sunrise)** (the mirror of Sunset: the sun at the top, warm first light cooling down to clear morning blue; dark is the blue hour, its dawn glow reaching the farthest corner of the window) and **落日 (Sunset)**, whose sidebar is one continuous sunset sky from zenith to horizon (golden hour in light, dusk in dark). **天色 (Daylight)** follows the real sky: the city comes from the browser's time zone, the sun's altitude from the clock, and the tone of the gradient moves through dawn, day, dusk and night (no sun is drawn, only the tone changes), with the theme turning light at sunrise and dark at sunset. The **Time of day** switch under Gradient sky works for every sky: on by default for 天色, off for the others, where it keeps your light / dark choice and only lifts the sky by day, dims it at night and warms the horizon around sunrise and sunset; its card shows the current phase, today's sunrise and sunset, and a strip of today's sky. The **Gradient sky** switches in the appearance popover and Settings > General put a sky on the sidebar and / or the main panel for every theme; other themes paint theirs from their own palette, cool zenith through rose to a warm horizon. A **wallpaper** of your own can be set in the same places: main panel only, or across the whole window, with a veil slider that keeps text readable. Each theme recolours the UI, the sidebar, code highlighting and the comet. Themes are also registered with DSH's own theme service, so they appear in **Settings > General** as well.
  **DeepSeek Harness** is the unthemed look: DSH exactly as it appears without this plugin. It lifts every skin and override (sidebar tiles, dark palette, fonts, sizes, weights, text colour, panel opacity) and leaves the appearance button, the Settings row and the file preview tab in place, so you can switch back.
- **Goal bar fold**: a fold button on the goal bar above the composer folds it to a small pill; the full goal stays in its tooltip, and the choice is remembered.
- **Queued message fold**: each message queued above the composer while a turn runs (scheduled reminders included) can fold to a single line, full text in its tooltip.
- **Appearance popover** in the session header: theme, light/dark/system, UI and code fonts, font sizes, body text weight and code weight, body text colour (remembered per theme) and panel opacity. **Reset** returns everything to Han.
- **File preview tab** next to Conversation / Trajectory, with Shiki highlighting, a sticky tab bar and a diff toolbar. Opening a diff opens the right panel without closing a sidebar that is already open.
- **HTML preview**: .html / .htm files render as a page in the file preview (with Source, Edit and Refresh). The page runs in an isolated sandbox: scripts run, but cannot reach DSH's session, storage or API. Stylesheets, scripts and images it references are loaded with it, and files it reads at run time by relative path (a Markdown article, images, audio) are fetched on its behalf, inside the working directory only and never dot files.
- **Web links over the main panel**: a web link from the conversation opens DSH's own browser tab laid over the main panel (from the conversation column to the window edge); switching to another sidebar tab or closing the browser restores the layout. Needs DSH's built-in Browser plugin enabled and Settings > General > link opening set to the in-app sidebar.
- **Offline**: no CDN requests. The Latin subsets of Inter and Geist Mono are embedded; Chinese text uses locally installed fonts.

## Requirements

- DSH with the Web UI (including Desktop). Retains the `0.2.1-rc.x` and `0.3.0-rc.x` paths and adapts file coordinates, session scope and composer layout to `0.4.0-rc.1`. Remote files are not writable through the local editor.
- A Chromium-based browser (Chrome, Edge). The styles use `color-mix()` and `backdrop-filter`.

## Install

From the command line (recommended):

```sh
dsh plugin --profile web add dsh-hanmo
```

Replace `web` with your profile name (the Web profile is `web`).

Or in DSH: open **Settings > Plugins** and install the package `dsh-hanmo`, or ask the agent to install that bundle. Refresh the page afterwards.

From a local checkout:

```sh
git clone https://github.com/xiaonerner0821/dsh-hanmo.git
```

Then install the bundle from the local path (the installation spec is `link:<absolute path to the checkout>`). Edits to `client.js` take effect on the next page refresh; there is no build step.

To confirm it loaded, run this in the browser console. It prints the plugin version:

```js
document.querySelector('[data-hanmo]').dataset.hanmo
```

## Collapse the composer

Double-click blank space in the main conversation's bottom input card, including empty space after text or between toolbar controls. The editor, toolbar, statistics and task panel fold into a **Show input** strip. Tasks keep running. Click the strip to see current progress and resume editing with the draft and attachments intact. Double-clicking text, controls, the transcript or an embedded chat does not fold the composer. Expand it to reach the stop button while a response is running.

## Statistics bar

In the header palette or Settings → General, choose **Statistics bar** below **Chat width**. **Below** keeps the original placement. **Inside** centres the native readings between the access and model controls and folds them into a chart button when space runs out. **Icon only** keeps them folded at all widths. Click the chart to open the readings above the toolbar; click outside or press Escape to close. Native detail panels and the optional width control remain interactive.

## Moving from Widthkeeper

The first run imports Widthkeeper's width, mode and dock visibility from the same client, then stores them independently. Do not leave both plugins active. **Reset width** restores a fixed 1000px and shows the dock controls without changing the theme, fonts or DSH's native width preference. Chat width is independent of the colour theme.

## Optional fonts

Open the appearance palette in the session header. Below the UI or monospace presets, enter installed font names and press Enter or click **Apply**. For example, use `Inter, Microsoft YaHei` for the UI and conversation or `Consolas, Sarasa Mono SC` for code and the terminal. Both `,` and `，` separate fallbacks in priority order. Choose the system default preset to clear the override.

Or click **Choose system font**, search by English or Chinese family name and select a result. Each field remembers its last five applied lists locally. Switching themes can still select the theme's recommended fonts. The original DeepSeek Harness look hides Hanmo's font controls.

- Body, interface and code weights are remembered separately per family, with bilingual previews. Choices follow the first recognized family in the stack, including a `wght` slider for variable fonts. Unknown families retain the standard weights. Reset clears weight preferences.
- Put `PingFang SC` first to see its faces. For distinct styles with conflicting numeric metadata, Hanmo maps standalone faces by style; **Exact face loaded** confirms a successful load. Code can resolve `Maple Mono` to a single installed variant. Select the full name (e.g. `Maple Mono Normal NF CN`) for the terminal, which uses DSH's saved name and its own weights.
- Local Windows hosts read TTF/OTF/TTC/OTC metadata from the two standard font directories and list recognized normal-width upright faces. Only standalone files with conflicting weights (up to 32 MiB) load on demand locally. No system fonts are modified, uploaded or distributed. Restart DSH after installing new fonts. Manual input remains available on other platforms and remote deployments.

Themes list their preferred fonts first and fall back to what is installed, so nothing breaks without them. For the intended look, install:

| Theme | Fonts |
| --- | --- |
| Han | HarmonyOS Sans SC |
| One Dark Pro, Dracula | Fira Code |
| Night Owl | Victor Mono (Operator Mono is also listed, if you own a licence) |
| Solarized | Source Code Pro |
| GitHub | Mona Sans, Monaspace Neon |

Restart the browser after installing a font so it is picked up.

## Known limits

- Hanmo styles DSH's Web UI from the outside. A few selectors match DSH's generated class names (for example `JObwrW_root` on the context meter), so a DSH update can break part of the look until the plugin is updated. File an issue with your DSH version if something looks wrong.
- DSH only persists its built-in light/dark/system preference. At page load it paints that scheme first, so a colour theme can flash for one frame before it is applied.
- While an Hanmo theme is active, DSH's own Light / Dark / System buttons in Settings show no selection. Use the plugin's popover or its row in Settings.
- The themes exist only while the plugin is enabled. Disabling it returns DSH to its built-in scheme.
- **DeepSeek Harness** restores DSH's look, not a pristine profile: the appearance button, the Settings row and the file preview tab stay visible. To remove those too, disable the plugin.
- **DeepSeek Harness** clears the font families and sizes it can reach. Setting files the font choice to `''` makes DSH use its own built-in stack; if you had set a custom family in DSH's Settings yourself, that value is overwritten.

## Development

```sh
npm run check        # syntax check of client.js and index.js
npm run build:fonts  # re-embed the Inter / Geist Mono subsets (downloads from unpkg)
```

`client.js` is a single plain-JavaScript module loaded by DSH's client module loader. It uses React through `React.createElement` and DSH's slot, theme and conversation services.

## Licence

MIT, see [LICENSE](./LICENSE). Credits for adapted code, colour themes and embedded fonts are in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

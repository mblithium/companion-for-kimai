# Companion for Kimai

This extension is unofficial. [Leia em português](docs/README-PT_BR.md).

A browser extension for Chrome and Firefox that enhances the Kimai timesheet
page, starting with a **Quick Timer** bar above the records so you do not have
to use the play button at the top.

It works with any Kimai installation (for example,
`https://kimai.example.com/en/timesheet/`).

## About

Companion for Kimai adds a Quick Timer bar to the timesheet page, a popup for
managing timers, entry grouping, and system-aware themes — built for daily use
with any Kimai installation.

### Features

- ⚡ Quick Timer bar above the records — no more hunting for the play button;
- ▶ "Now" widget showing your running timer at a glance;
- ➕ Popup to start timers, continue today's work, and reuse recent entries;
- 📊 Popup stats with today and week totals;
- 🗂 Entry grouping, with inline editing;
- ⌨ Keyboard shortcuts to start the default timer, stop, and open the popup (Alt+Shift+P/S/K);
- 🎨 7 themes including GNOME/Adwaita, with light/dark following the system;
- 🔑 Secure API-key login, stored only on your device — no tracking or data collection.

### Transparency

This extension is developed by a third party (we are not part of the Kimai
team); the code is open and can be audited. There are no trackers, and usage
is strictly between the extension and your Kimai installation.

### Bugs and Improvements

For any bug or improvement suggestion, let us know.

## Install for development

### Google Chrome

1. From the project directory, run **`npm run manifest:chrome`**. The root
   `manifest.json` defaults to the Firefox variant.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose this project directory.
5. Open your Kimai timesheet and use the bar above the records.

### Firefox

1. The root `manifest.json` is already the Firefox variant; no selection step
   is needed.
2. Open `about:debugging#/runtime/this-firefox`.
3. Select **This Firefox** → **Load Temporary Add-on**, then choose
   `manifest.json`.
4. Open your timesheet. Production builds must be signed through AMO.

> Why are there two variants? Chrome MV3 requires
> `background.service_worker`; Firefox uses `background.scripts` (an event
> page). Both variants share `worker.js`. The `check-pages` test verifies that
> they differ only in background configuration and the minimum Gecko version.

## Install a production ZIP

```bash
npm run build            # checks, tests, and Chrome/Firefox ZIPs in dist/
npm run build:ci         # checks and ZIPs without functional tests (CI)
npm run build:chrome     # Chrome ZIP only (without checks)
npm run build:firefox    # Firefox ZIP only (without checks)
npm run manifest:chrome  # select the Chrome manifest for development
npm run manifest:firefox # select the Firefox manifest for development
npm run manifest:sync    # sync version/metadata from package.json into manifests
```

The build creates `dist/companion-for-kimai-chrome-<version>.zip` and
`dist/companion-for-kimai-firefox-<version>.zip`. Each contains its variant's
`manifest.json`, the `LICENSE`, and only files referenced by the manifest, its
HTML pages, or the background worker. The build fails if versions differ or a
required file is missing.

- **Chrome:** Open `chrome://extensions`, enable Developer mode, and load the
  Chrome ZIP (or submit it to the Chrome Web Store).
- **Firefox:** Open `about:debugging#/runtime/this-firefox` → **This Firefox** →
  **Load Temporary Add-on** and select the Firefox ZIP. AMO submissions must be
  signed.

## Usage

1. Enter a **Description** (`Enter` starts the timer; `Shift+Enter` inserts a
   line break), then choose **Customer / Project / Activity** by typing to
   search. Press `Enter` to confirm or `Esc` to revert. **Tags** are searchable;
   press `Enter` to add a tag and `Backspace` to remove the last one. Missing
   tags are created automatically.
2. Select **▶ Start** (or press `Enter` in the description). The timer appears
   at the top of the bar with a live duration.
3. While a timer is running, it appears in the **Now** widget below Quick Timer.
   Stop it with that timer's **Stop** button, or click it (or **✎**) to edit the
   project, activity, description, and tags without stopping it. The table
   refreshes automatically.

## Compatibility

- Manifest V3 with no background worker: everything runs in the popup,
  options page, tracker window, and content scripts.
- `browser_specific_settings.gecko.id` is included as required by AMO.
- Permissions are limited to `storage`, plus an
  optional host permission requested only for the configured Kimai host.
  Firefox also requests `cookies` to open Kimai in the same container;
  the Chrome build ships without it. The
  content script uses same-origin `fetch`; the popup uses the
  configured API URL.
- Firefox 121 or later is required.
- Tested against the official demo (`demo.kimai.org`, Kimai 2.68.0) with a
  logged-in session.

## Development

Edit `src/*` and reload the extension; no compile step is required. See
`docs/ARCHITECTURE.md` for the module conventions (IIFEs publishing to `KE`),
theme palettes in `src/common/themes/`, and the data/UI layers. Record changes
in `CHANGELOG.md`.

```bash
npm test          # functional tests
npm run check     # syntax, page integration, and contrast checks
npm run build     # checks, tests, and production ZIPs in dist/
npm run build:ci  # checks and production ZIPs, without functional tests
```

## CI

GitHub Actions builds Chrome and Firefox on pushes to `main`, pull requests,
and `v*` tags. Both ZIPs are uploaded as workflow artifacts for 30 days, and
the run summary includes the matching version's `CHANGELOG.md` section. A `v*`
tag must match the version in `package.json`; matching tags also create a GitHub
Release with both ZIPs attached and the changelog notes. Functional tests run
locally with `npm test`; CI runs `npm run check` and builds packages with
`npm run build:ci`.

## License

MIT.

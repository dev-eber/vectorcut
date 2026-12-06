<div align="center">

<img src="resources/tray.png" width="96" alt="VectorCut" />

# VectorCut

**Prepare and send cutting jobs to a Graphtec plotter straight from VectorCraft.**

[![Release](https://img.shields.io/github/v/release/dev-eber/vectorcut?style=flat-square)](https://github.com/dev-eber/vectorcut/releases)
[![License](https://img.shields.io/github/license/dev-eber/vectorcut?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows-0078D6?style=flat-square)](#requirements)
[![Electron](https://img.shields.io/badge/Electron-33-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)

[Русский](README.ru.md) · **English**

</div>

---

## What it is

VectorCut is a desktop companion for the **VectorCraft** plugin. It takes the
document you are working on, lays the job out on the material, previews it and
sends it to a **Graphtec CE6000-60** plotter over USB — with registration marks,
tool presets and a dry-run mode.

<table>
<tr>
<td><img src="docs/screenshots/main-en.png" alt="Main window" /></td>
</tr>
<tr>
<td align="center"><sub>Main window: live preview, job layout, panel settings</sub></td>
</tr>
</table>

## Features

- **Live preview** of the whole document: real fills, strokes, colours, Bézier
  curves, open paths — on a white sheet with rulers.
- **Job layout**: origin (corner/centre), position, scale, copies with spacing,
  rotation (any angle), horizontal and vertical mirroring.
- **Registration marks**: T-mark geometry, margin, colour, print mask, selection
  mode; marks always keep their place even in “selection only” jobs.
- **Tool presets**: holders CB09U / CB15U, blades 30°/45°/60°, speed, force,
  acceleration, passes, overcut, edge pressure, tangential blade.
- **Dry run and bounds**: send the job without lowering the blade, or trace only
  the bounding box to check the placement.
- **Plotter head jog**: step-by-step movement with arrow keys, `Shift` for fast
  travel, `Space` for ORIGIN, limits read from the plotter itself.
- **Five languages**: English, Russian, French, Chinese, Japanese — the app and
  the VectorCraft module follow the same setting.
- **Built-in updates**: check, download and install new releases from GitHub.

<table>
<tr>
<td><img src="docs/screenshots/marks-en.png" alt="Registration marks" /></td>
<td><img src="docs/screenshots/settings-en.png" alt="Settings" /></td>
</tr>
<tr>
<td align="center"><sub>Registration marks window</sub></td>
<td align="center"><sub>App settings: version, updates, language</sub></td>
</tr>
</table>

## Requirements

| | |
|---|---|
| OS | Windows 10 / 11 (x64) |
| Plotter | Graphtec CE6000-60 (HP-GL over USB) |
| VectorCraft | installed, plugin **VectorCut** installed from the app |
| Runtime | the installer is self-contained; the plotter agent is rebuilt from `agent/` |

> GP-GL is not supported over the USB control channel used by the app: the
> plotter does not accept commands in that mode. Use **HP-GL**.

## Install

1. Download `VectorCut-Setup-<version>.exe` from
   [Releases](https://github.com/dev-eber/vectorcut/releases).
2. Run the installer and start **VectorCut**.
3. In the app press **Install module for VectorCraft** — the plugin appears in
   VectorCraft's *Object* menu.
4. In VectorCraft run **Cut** (or **Registration marks**), the app receives the
   document and shows the preview.

Updates are installed from **Settings → Updates → Check for updates**.

## Development

```bash
pnpm install          # dependencies
pnpm dev              # Vite dev server for the UI
pnpm start            # Electron with the built UI (dev mode)
pnpm build            # production UI build
pnpm dist             # Windows installer into release/
```

Requirements: Node.js 20+, pnpm 9+.

### Project layout

```
electron/       main process: windows, IPC, plugin, HP-GL, plotter agent
src/app/        App.jsx (composition) and AppHeader
src/components/ ui primitives, layout, icons
src/features/   job, instrument, preview, marks, conditions, jog, shortcuts, settings
src/i18n/       global translation table + build-time JSX i18n plugin
src/lib/        pure logic: cutting, marks, media, tools, shortcuts```

`agent/` is the Rust side that talks to the plotter over USB and sends queued
jobs. Build it with `pnpm agent:build` (or `cargo build --release`) and put
`VectorCutAgent.exe` into `%LOCALAPPDATA%\VectorCut\` — the app starts it
automatically.

```
```

More details and the rules of the code base: [`src/README.md`](src/README.md).

### Language rules

No plain text in the code — every user-visible string goes through i18n:

- the build-time Babel plugin wraps JSX text and attributes into `__vcT("…")`;
- all keys live in one global table, [`src/i18n/dictionary.js`](src/i18n/dictionary.js),
  as `"source": ["en", "fr", "zh", "ja"]`;
- a missing translation falls back to the source string, so the dictionary can
  be filled incrementally.

## Plugin for VectorCraft

The module that VectorCraft loads is published as a separate artifact:

- manifest — [`plugin/manifest.json`](plugin/manifest.json) (id `ru.vectorcut`, ABI 1, permissions, commands);
- description for reviewers — [`plugin/README.md`](plugin/README.md);
- control channel and commands — [`docs/plugin-api.md`](docs/plugin-api.md);
- `ru.vectorcut.wasm` and `SHA256SUMS.txt` are attached to every release.

## Roadmap

VectorCut is built around a plotter-agnostic core: the job layout, preview,
registration marks and tool presets do not depend on a specific device. What
differs per machine is the command language and the quirks of the control
channel — that part is isolated behind adapters.

Planned work:

- **More Graphtec models** — extend beyond CE6000-60 (other CE/FC series), with
  capability probing instead of hardcoded limits: speed, force, blade angles and
  the usable media area are read from the device.
- **Other manufacturers** — cutting plotters from other vendors (Summa, GCC,
  Roland, Mimaki, Silhouette and others) as separate protocol adapters behind the
  same job pipeline.
- **One adapter contract** — supporting a new plotter should mean writing an
  adapter (connect, move, query limits, send job), not forking the app.
- **Per-vendor presets** — tool presets and default conditions for each supported
  machine, so a new device works out of the box.

Status: Graphtec CE6000-60 over HP-GL is the supported configuration today;
everything above is planned work, not a promise of dates.

## Contributing

Issues and pull requests are welcome. Please keep the structure conventions from
`src/README.md`: logic in `src/lib`, feature state in `src/features/<name>`,
translations in the global table.

## License

[MIT](LICENSE) © VectorCut contributors

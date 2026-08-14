# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

_Nothing yet._

## [0.3.0] — 2026-08-14

A correctness release. The headline fix is that `onChange` could hang the
page; if you pass that prop, upgrading is worthwhile. Note the one behaviour
change under **Changed** before you upgrade.

### Fixed

- **`onChange` no longer causes an infinite render loop.** It sat in a `useEffect`
  dependency array, so an inline arrow function — `onChange={(s) => setState(s)}`,
  the idiomatic way to write it — re-fired the effect on every render and looped
  until the tab froze. `onChange`, `onExport` and `onError` are now read through
  refs and are safe to pass inline.
- **Masks follow a resized frame.** Preset shapes were only generated on mount,
  so changing `width`/`height` (a responsive layout) left the mask sized for the
  old frame. Presets are now regenerated and hand-drawn outlines scale with it.
- **`backgroundColor` is escaped in the exported SVG.** A value containing `"`
  or `<` could close the attribute and inject markup into the SVG string.
- **Every exported SVG gets a unique `clipPath` id.** Two exports inlined into
  the same document previously shared the id `mask`, so the second one silently
  clipped both.
- **The default stylesheet re-injects if its `<style>` element is removed** (hot
  reload, a consumer clearing `<head>`), instead of leaving the editor unstyled.

### Added

- **`onError`** prop: toolbar export/download failures (a tainted cross-origin
  canvas, for example) are reported instead of becoming an unhandled rejection.
- CI now runs the test suite against **React 18 and React 19**, matching the
  documented peer range, plus a **publish workflow** that authenticates with
  npm via trusted publishing (OIDC) — no long-lived token, and provenance is
  attested automatically.
- `engines: node >= 18`.

### Changed

- **Exporting an unclosed mask now fails loudly.** Fewer than 3 points used to
  produce a silently blank image; `export()`/`download()` reject and the toolbar
  disables *Export* / *Download PNG* until the outline is closed.
- Downloads use an object URL rather than a multi-megabyte `data:` URL in the
  anchor's `href` (falling back where `URL.createObjectURL` is unavailable).

## [0.2.1] — 2026-07-04

### Fixed

- The editor now shows the source image **dimmed behind the mask** while
  cropping, so you can see what you are selecting even before the outline is
  complete (previously the frame was blank until a mask existed). The exported
  PNG/SVG is unaffected — it still contains only the masked region.

### Changed

- Relicensed from ISC to **MIT** (the conventional license for React libraries;
  functionally equivalent permissiveness).
- Simpler publish surface: a plain `files: ["dist"]` allowlist and no sourcemaps
  in the tarball (they mapped to the bundle, not the unshipped `src`).

## [0.2.0] — 2026-07-04

The first real release of the image editor (replacing the unrelated CRA
scaffold previously published as `0.1.1`).

### Added

- `IrregularImageEditor` — full editor with freeform, polygon and preset-shape
  masking, a mode switcher, and a built-in toolbar.
- Single-feature editors with their own subpath exports: `FreehandEditor`
  (`/freehand`), `PolygonEditor` (`/polygon`), `PresetEditor` (`/preset`), plus a
  `/core` entry exposing the engine hook and primitives for a custom UI.
- Image adjustments: rotate, zoom, and reposition the image within the mask.
- Export to transparent **PNG** (`Blob` + data URL) and standalone **SVG**;
  imperative handle (`export`, `download`, `reset`, `getState`).
- Theming system: light/dark themes, CSS-variable theming, and per-part
  `classNames` / `styles` overrides.
- **Keyboard-accessible** mask vertices: focusable handles with arrow-key nudge
  (Shift = larger step) and Delete/Backspace to remove, plus ARIA labelling and
  `aria-pressed` on toolbar toggles.
- Dual **ESM + CJS** builds with a conditional `exports` map (`import`/`require`/
  `types`) and generated `.d.ts` / `.d.mts` declarations.
- **`"use client"`** directive on every published entry — safe to import from
  the Next.js App Router (React Server Components).
- `sideEffects: false` for tree-shaking; `react`/`react-dom` as
  `peerDependencies` (`>=18`, React 19 compatible).
- Vitest test suite (unit + component + SSR), ESLint, GitHub Actions CI
  (typecheck, lint, test, build), a GitHub Pages demo deploy, and a `LICENSE`.

### Changed

- Renamed the package from the `create-react-app` scaffold to
  `react-irregularimg-editor` and replaced the tutorial README with real docs.

## [0.1.1] — prior art

- Initial (unrelated) Create React App scaffold published under this name.

[Unreleased]: https://github.com/AnaMuraya/react-irregularimg-editor/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/AnaMuraya/react-irregularimg-editor/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/AnaMuraya/react-irregularimg-editor/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/AnaMuraya/react-irregularimg-editor/releases/tag/v0.2.0

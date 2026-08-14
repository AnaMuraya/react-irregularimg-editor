# React Native compatibility — plan

> **Status: proposal.** Nothing here is committed or scheduled, and no React
> Native support is advertised anywhere in the README or on npm. This document
> exists so the decision can be made with real numbers instead of guesses.

## Summary

React Native support is achievable, but it is a **port with a shared core, not
a compatibility flag**. React Native has no DOM: no `<canvas>`, no HTML or SVG
intrinsics, no CSS, no `Blob`. Every file that renders today has to be rewritten
for the platform. What survives untouched is the part that encodes the actual
domain knowledge — the mask geometry, the preset shapes, and the SVG serialiser.

The recommended shape is to extract the platform-free logic into a shared
internal core, leave the web entry exactly as it is (preserving the
zero-runtime-dependency guarantee), and add a `react-native-irregularimg-editor`
entry backed by `@shopify/react-native-skia` as an **optional** peer dependency.

## What we measured

Against `src/` at 1,999 lines (`dom` counts DOM/browser API references,
`htmlJSX` counts HTML/SVG intrinsic elements that have no RN equivalent):

| File | Lines | dom | htmlJSX | Verdict |
| --- | ---: | ---: | ---: | --- |
| `geometry.ts` | 53 | 1 | 0 | **Portable.** The single hit is the `CanvasRenderingContext2D` parameter type on `tracePath`. |
| `shapes.ts` | 97 | 0 | 0 | **Portable.** All 8 preset outlines are pure math. |
| `types.ts` | 63 | 1 | 0 | **Portable except `ExportResult.blob`.** |
| `scene.ts` | 210 | 10 | 2 | **Mixed.** `buildSvg` is pure string assembly and works as-is; `drawScene`, `exportScene` and `imageToDataUrl` are canvas-bound. |
| `useEditor.ts` | 402 | 17 | 0 | **Mixed.** The state machine (points, transform, mode) is portable; image loading, canvas sync, pointer capture and download are not. |
| `theme.ts` | 248 | 4 | 0 | **Rewrite.** CSS injection, `className`, and CSS custom properties have no RN analogue. |
| `*.tsx` (7 files) | 822 | 1 | 20 | **Rewrite.** `<div>`×11, plus `<canvas>`, `<svg>`, `<path>`, `<circle>`, `<button>`, `<select>`, `<input>`, `<label>`. |

Roughly **215 lines (~11%) move over unchanged**, another ~45 with `buildSvg`,
and the `useEditor` state logic is portable in principle once its bindings are
separated. The pleasant surprise is `buildSvg`: SVG export already works
identically on both platforms, because it never touches the DOM.

## Target architecture

```
src/
  core-pure/          # no DOM, no React Native, no JSX — safe to import anywhere
    geometry.ts
    shapes.ts
    types.ts          # ExportResult becomes platform-generic
    svg.ts            # buildSvg, moved out of scene.ts
    machine.ts        # mask/transform reducer extracted from useEditor
  web/                # everything that exists today, unchanged in behaviour
  native/             # new: Skia renderer, gesture bindings, native export
```

The `exports` map gains a `react-native` condition so bundlers resolve the right
implementation automatically:

```jsonc
"exports": {
  ".": {
    "react-native": "./dist/native.mjs",
    "import":  { "types": "./dist/index.d.mts", "default": "./dist/index.mjs" },
    "require": { "types": "./dist/index.d.ts",  "default": "./dist/index.js"  }
  }
}
```

`@shopify/react-native-skia` goes in `peerDependencies` **and**
`peerDependenciesMeta` as `optional: true`, so web consumers never install it
and the "zero runtime dependencies" claim survives.

## Rendering and export on native

Skia is the right engine because it is the only option that covers **both**
halves of what this library does — clip a transformed image to an arbitrary
path, *and* rasterise that result at an arbitrary scale for export. The export
path maps almost one-to-one onto the current `exportScene`:

```ts
const surface = Skia.Surface.Make(width * exportScale, height * exportScale)
const canvas  = surface.getCanvas()
canvas.clipPath(path, ClipOp.Intersect, true)   // same mask, same points
// ...draw the image under the same translate/rotate/scale as the web path
const snapshot = surface.makeImageSnapshot()
const base64   = snapshot.encodeToBase64(ImageFormat.PNG, 100)
```

`encodeToBytes()` returns a `Uint8Array` if the caller wants to write a file
rather than carry base64.

The parity test added in `test/scene.test.ts` — which pins the canvas transform
against the SVG transform — becomes the template for a **three-way** parity
test. That test is the reason a port is tractable at all: it makes "does the
native renderer agree with the web one?" a mechanical question.

## API divergences that need deciding first

These are visible in the public API, so they should be settled before code is
written.

| Concern | Web today | Native | Recommendation |
| --- | --- | --- | --- |
| `ExportResult.blob` | `Blob` | No meaningful `Blob` | Platform-conditional type: native returns `base64` plus an optional file URI. Keeps the web type unchanged. |
| Theming | `classNames`, `cssVars`, `injectDefaultStyles` | No CSS | Same token *names* over a `StyleSheet` implementation. These are **not** the same props, and pretending otherwise will mislead. |
| Gestures | Pointer events + `setPointerCapture` | `PanResponder` / gesture-handler | Double-click-to-remove becomes double-tap. |
| Accessibility | Keyboard-nudgeable vertices, `aria-*` | Mostly N/A on mobile | The README's keyboard-accessibility claim does not carry over; native needs its own story. |
| Image loading | `new Image()`, `crossOrigin` | `require()` assets, remote URIs | `crossOrigin` becomes meaningless and should be absent from the native props. |

## Phased plan

**Phase 1 — extract the pure core.** Move geometry, shapes, types, `buildSvg`
and the mask/transform reducer into `core-pure/`, with a lint rule or test that
fails if anything under `core-pure/` references a DOM global. No public API
change; the existing 62 tests must pass untouched.
*Worth doing on its own merits* — it makes the boundary explicit and turns
Phase 2 into an additive change rather than a refactor-plus-port. Low risk.

**Phase 2 — native renderer.** Skia canvas, gesture bindings, native export,
`StyleSheet` theme, `react-native` export condition, optional peer dep. This is
the bulk of the work and where the real risk sits.

**Phase 3 — verification and docs.** Three-way parity test, native test
toolchain, example Expo app, README section. Only after this should React
Native support be advertised anywhere public.

## Testing and CI implications — read this before committing

The renderer is the smaller half of the cost. The larger drag is verification:

- React Native components need **Jest with the RN preset**, i.e. a second test
  runner alongside the existing Vitest setup. They do not share configuration.
- CI can typecheck and run unit tests, but **cannot meaningfully verify gestures
  or Skia rendering** without a device or simulator.
- Consequently the native entry would ship with **materially weaker verification
  than the web one**. Given that the web build already has a gap here — the
  suite checks canvas *call sequences*, not pixels — this compounds an existing
  weakness rather than introducing a new one.

## Alternatives considered

**`react-native-svg` instead of Skia.** Renders a clipped, transformed image
perfectly well and is lighter. Rejected as the primary engine because it has no
raster export path: you would bolt on `react-native-view-shot`, which
screenshots the mounted view rather than rendering at `exportScale`, breaking
the WYSIWYG guarantee. Worth reconsidering if SVG-only export is acceptable.

**Rewrite everything on Skia, one codebase for both platforms.** Skia has a web
build via CanvasKit, so a single renderer is theoretically possible. Rejected:
it forces a multi-megabyte WASM payload onto web consumers and destroys the
zero-dependency property, in exchange for removing a boundary that is cheap to
maintain.

**`react-native-web`.** Solves the opposite problem — running RN components on
the web — and does nothing for this direction.

**WebView shortcut.** Render the existing web editor in a `WebView` and pass the
export back over `postMessage`. Not appropriate for a published library, but a
legitimate *application-level* answer if someone needs this working inside an
Expo app this week. Gesture feel is noticeably worse.

## Open questions

1. Is native **export** required, or is on-device masking/preview enough? If
   preview-only is acceptable, `react-native-svg` becomes viable and the cost
   drops substantially.
2. Expo Go compatibility — Skia requires a development build. Is that acceptable
   for the intended consumers?
3. Should native ship as an entry of this package, or as a **separate package**
   depending on a shared `-core`? A separate package keeps web install size and
   peer-dependency noise at zero, at the cost of another release pipeline.

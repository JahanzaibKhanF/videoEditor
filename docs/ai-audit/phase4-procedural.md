# Phase 4 — independent procedural graphics experiment

Date: 2026-12-03. Ready for manual testing at **http://localhost:3000/experiments/procedural**.
The development server is running. This is a development-only local Ollama experiment.
No live generation calls, model downloads, editor integration, or production deployment
were performed in this increment. Model listing confirmed `qwen2.5-coder:3b` is installed.

## Phase 3B live baseline (reported by the user)

| Model | Static | Animated cat |
|---|---|---|
| General Qwen 3B | 36.25s; poor quality | rejected after 93.12s |
| General Qwen 7B | rejected after 124.43s | 180s timeout |
| Qwen2.5-Coder:3b | passed in 27.16s | passed in 54.15s; correct independent path rotation, poor composition |

No output token counts or raw responses were supplied for this final baseline.
These are user observations, not new measurements made in this session.

## Architecture and reuse

The existing native drawing compiler was reviewed before implementation: centered
square coordinates, parent offsets, brush contours, shared pivots, adaptive transform
sampling and native keyframes. The new compiler reuses `brushPath` for the exact same
smooth/closed contour construction. It reuses the existing SVG validator and its
sandboxed preview pattern. Native keyframe easing/baking stays unchanged; SVG uses
linear SMIL interpolation. No native editing or export module was changed.

One request goes to `/api/ai/procedural`, with a compact prompt and JSON schema.
Ollama generates a structured scene, not SVG. TypeScript resolves parent-relative
layout, compiles geometry and nested transform groups, then the existing strict SVG
sanitizer checks the output before it enters the preview. Only installed local models
are accepted, defaulting to Coder 3B in the UI. No correction call or subject template.
The three-minute timeout remains; cancellation aborts the request and clears loading.

Supported generic primitives are groups, rectangles, ellipses, triangles and curves.
Named parents form a hierarchy. `box:[cx,cy,w,h]` uses fractions of parent width and
height; the root canvas is 640×480. Children inherit parent transformations. Optional
alignment and margins resolve deterministically. Sibling `z` controls painting order;
input order breaks ties. Leaf mirroring reflects geometry across the parent center.

Motion keys are `[t,dx,dy,angle,scale]`, with normalized time and parent-relative
translation. Nested translation/pivot/rotation/scale groups support independent local
pivots and inherited movement. A part's animation does not automatically animate its
siblings. No raw markup, text, code, URLs or external assets enter geometry compilation.

## Validation and diagnostics

Checks include finite/positive dimensions, one-pixel minimum dimensions, paint,
duplicate IDs, missing/empty references, parent and mirror cycles, hierarchy depth,
degenerate curves, invalid key timing, no-op motion and off-canvas geometry. Limits:
24 parts, three hierarchy levels, 16 points per curve, eight keys, 32 generated
animation tracks, 0.1–10 second duration, 64 KB response, 2,048 generated-token budget.

Off-canvas checks use conservative transformed boxes including stroke width, at 121
uniform times plus every key interval subdivided by total rotation (at most five
degrees per subdivision). Very short intervals are checked too; a 4,096-sample cap
bounds work. This is not a mathematical continuous-time guarantee. Conservative
boxes can reject an ellipse whose actual painted contour would still fit.

The page exposes raw model JSON, compiled SVG, resolved part bounds, sample count,
validation duration/status and SVG safety/animation diagnostics. Successful inference
responses include model, prompt/schema characters, prompt/output tokens, model load,
prompt evaluation, generation and total duration. Failed/cancelled calls may lack
Ollama final metrics. Drawing quality is explicitly separate from schema validity.
Playback supports play, pause and restart; invalid output is not displayed.

## Verification performed

- Six new compiler tests pass, covering hierarchy, proportions, mirroring, alignment,
  ordering, local pivots, inherited transforms, invalid geometry/references/cycles,
  unsafe fields, no-op motion and fast off-canvas rotation between closely spaced keys.
- All 79 existing AI regression tests pass, including native actions, conversation,
  layout, multi-step completeness and document-conflict protection.
- `npx tsc --noEmit` passes.
- Existing SVG browser regressions pass: 37 unsafe/malformed cases rejected, with
  actual SMIL playback verified.
- Controlled procedural browser test passes with a supplied scene response: Coder
  default, generation, preview, pause/restart, independent arm movement, unchanged
  base transform, invalid-scene rejection and cancellation/loading recovery.
- Rendered screenshots at 0, 0.75 and 1.5 seconds were inspected. The orange rectangle
  rotates 0°, 30°, 60° around its left-center pivot; the blue base stays stationary.
- Real `compositeFrame` native rendering was compared with sanitized direct SVG and
  procedural SVG at the starting frame. At an RGB tolerance of 12, procedural/native
  differ at **zero pixels**; direct/native differ at **two edge pixels** of 307,200.

These browser tests use mocked inference, NOT successful live Qwen generation.
Production build was not rerun for this isolated increment (not requested). No new
editor preview/export scenario was claimed; those code paths remain unchanged.

## Controlled representation comparison

A hand-authored generic assembly fixture was represented in all three formats:

| Representation | Input characters | Compile time (single local run) |
|---|---:|---:|
| Existing native drawing | 639 | 2.36 ms |
| Procedural scene | 643 | 2.04 ms |
| Direct SVG | 539 | not measured |

Compiled procedural SVG is 2300 characters. System prompt is 1486
characters; JSON schema is 960 characters, excluding the user's prompt.
These are character counts, **not tokenizer counts**. Native fixture is static;
procedural and direct SVG include independent rotation, so this is not an equal
animation benchmark. Millisecond compile timings vary between runs and are not
stable performance estimates. This fixture does NOT demonstrate smaller output,
faster model inference or better artistic quality. Its demonstrated benefit is
consistent parent-relative geometry and local motion compiled from structured data.

## Remaining limitations

- Real Qwen interpretation, drawing recognizability, artistic composition, inference
  latency and token savings remain unverified for this new representation.
- Model still chooses semantic proportions, parts and relationships. Deterministic
  compilation cannot turn a badly designed scene into a recognizable subject.
- Fixed 640×480 composition; no gradients, text, arbitrary SVG/path commands, images,
  masks, deforming paths, or timeline/export integration.
- Mirroring supports leaf geometry only. Copies do not inherit the source's own
  animation unless separately supplied; parent animation is inherited normally.
- Normalized motion is linear and repeats. A discontinuous final pose can visibly
  jump at the loop boundary. Complex motion may exceed safety/sample budgets.
- Valid compiler output still passes through the SVG sanitizer, which may reject
  excessive generated complexity. No validation-success artistic claims.

## Files changed for Phase 4

New:
- `src/utils/ai/procedural/compiler.ts`
- `app/api/ai/procedural/route.ts`
- `app/experiments/procedural/page.tsx`
- `tests/ai-procedural.test.mjs`
- `tests/ai-procedural.browser.mjs`
- `docs/ai-audit/phase4-procedural.md`

Updated: `PROGRESS.md`, `docs/ai-audit/svg-experiment.md` (user's Phase 3B baseline).
Other pre-existing uncommitted Phase 2/3 files were preserved. No dependencies added.

Local generated evidence is saved under `docs/ai-audit/artifacts/phase4/`, which is
ignored by the existing Git policy: `comparison.json`, `browser.json`, `fixture.json`,
`old-plan.json`, `direct.svg`, `controlled-comparison.png`, `motion-*.png` and test logs.
The unit test regenerates the fixture files before the browser test consumes them.

Reproduce:
```sh
node --test tests/ai-procedural.test.mjs
npm run test:ai
npx tsc --noEmit
# With development server running; use PLAYWRIGHT_MODULE if Playwright is external:
node tests/ai-procedural.browser.mjs
node tests/ai-svg.browser.mjs
```

## Manual testing

Open `/experiments/procedural`, leave Coder 3B selected, and try:

1. "Draw a small rocket with symmetric fins and a curved window. No animation."
2. "Create a laughing cartoon cat with a tongue moving and rotating. Keep its head still."
3. "Draw a mechanical assembly with two mirrored supports. Rotate only its arm around its attachment point."

Inspect recognizability separately from validation. Pause/restart and watch whether
only the requested part moves and stays attached. Save raw scene, compiled SVG and
diagnostics (especially tokens/time) for failures and successes. Compare the same
prompt once against `/experiments/svg` if useful; do not infer quality from green
validation alone. This experiment is ready for manual evaluation, not proven as a
replacement for either existing drawing path.

## Final live results — Phase 4 concluded

User-reported Qwen2.5-Coder:3b: rocket 46.77s rejected; animated cat 43.55s
rejected; mechanical assembly 41.95s rejected. All failed invalid group properties.
Additional failures: missing parent relationships, self-referencing mirrors and
circular mirror dependencies. No output token counts supplied. Controlled geometry
works, but improved live model drawing quality has NOT been demonstrated. No further
individual drawing/model optimization in Phase 5.

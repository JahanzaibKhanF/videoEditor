# Phase 3: independent SVG/SMIL experiment

Open http://localhost:3000/experiments/svg with the development server and local
Ollama running. No integration with AI Director, timeline, native drawing compiler,
conversation history, Canvas export or WebCodecs was added.

## Implementation

- One model call per Generate, using installed local models from existing Ollama.
  Default selection prefers qwen2.5:3b; choose qwen2.5:7b to compare manually.
  Fixed loopback host, development-only same-origin/local-host endpoint; no paid API.
- Compact SVG instruction, no subject templates or native JSON editor schema.
  4096 context setting, 2048 output-token ceiling, 180s bounded timeout, cancellation,
  no retries. Output-limit termination is explicitly rejected before rendering.
- Raw SVG response (or one SVG/XML fenced block) parsed by the browser's inert XML
  parser. Exact tag/attribute allowlists, then every node rebuilt in the SVG namespace.
  Unknown/unsafe constructs reject the entire result rather than silently dropping
  important drawing content. Raw output is displayed only as escaped React text.
- Sandbox iframe allows parent playback controls but no scripts. CSP blocks external
  resources, forms, base URLs and script execution. Play/pause/restart use native
  SVG SMIL APIs. Only validated reconstructed SVG enters the iframe.
- Generation diagnostics: model, system+user prompt character count, prompt tokens,
  generated tokens, load/prompt/generation/total milliseconds, completion reason,
  validation status/time, node and animation counts. Failed/cancelled requests show
  explicit status. Diagnostics/raw output are page-local; copy them before another
  generation or navigation. No background persistence or uploads were introduced.

## Supported subset and limits

Standard paths, groups, rects, circles, ellipses, lines, polygons, polylines,
text/tspan/title/desc, animate and animateTransform. Presentation attributes only.
SMIL targets its containing element; event-based starts and references are forbidden.
No script, event attributes, style, foreignObject, image, use, links, href, URLs,
namespace tricks, entity/declaration expansion or processing instructions.
Phase 3B now removes well-formed comments after XML parsing and normalizes only
redundant animation href references to their own immediate parent; see below.
Gradients, filters, masks, clip paths, defs, animateMotion and arbitrary SVG features
are intentionally outside this first strict subset.

64K-character response ceiling, 400 nodes, depth 24, 32 animations, at most 32
attributes/element, 8000 characters/attribute, bounded numeric values/counts,
1000-character text nodes, 128 animation value entries. Positive viewBox dimensions
up to 4096, animation duration 0.1–60s. Repeat may be indefinite. These are resource
limits and supported syntax constraints, not a guarantee of meaningful geometry.

## Verification

- TypeScript passed.
- Existing 79 AI tests passed.
- New real-Chromium tests passed: valid SVG/fenced response, 23 unsafe/malformed/
  excessive-complexity cases rejected, and native SMIL transforms actually changed
  rendered geometry over time.
- Experimental page controlled-response test passed: model response rendered in
  iframe, Pause paused its SVG timeline, Restart worked, and a subsequent unsafe
  response displayed an error with no iframe preview. Screenshot saved under
  artifacts/svg-experiment/preview.png. Transport was mocked; no live model call.
- /experiments/svg returned HTTP 200. Git diff whitespace checks passed.
- No production build requested or run for this development-only experiment.

No real Qwen SVG quality, latency or 3B/7B comparison has been measured yet. Syntax
acceptance cannot establish recognizability or correct artistic interpretation.
Large outputs may hit the token/time budget on CPU. The current strict subset can
reject otherwise valid SVG that uses unsupported features. Nothing is imported into
native layers, timeline, export or saved projects.

## Manual comparison

Use each prompt once with 3B and once with 7B; save diagnostics and judge visible
quality, completeness and motion separately from validation:

1. Draw a simple flower with several petals, a stem and two leaves.
2. Draw a smiling cartoon face with two eyes and a curved mouth.
3. Draw a kite with a tail, gently swaying from side to side.
4. Write Welcome in purple and animate it moving horizontally.

These are manual tests only, not hardcoded subjects in the implementation. Note
inference time, generated tokens, validation outcome, recognizability, and whether
animation matches the request. Stop after a failure rather than repeatedly retrying.

## Files

app/experiments/svg/page.tsx; app/api/ai/svg-experiment/route.ts;
src/utils/ai/svgExperiment/validate.ts; tests/ai-svg.browser.mjs;
PROGRESS.md; docs/ai-audit/2026-12-02-conversation.md (real Phase 2 results);
this report and docs/ai-audit/artifacts/svg-experiment/.


## Phase 3B: real-model evidence and reliability improvements

### User-reported live results before these changes

| Model | Request | Time | Output tokens | Outcome |
|---|---|---:|---:|---|
| Qwen2.5:3b | Flower | 180s timeout | unavailable | No completed result |
| Qwen2.5:3b | Smiling face | 34.05s | 270 | Validation passed; visually wrong |
| Qwen2.5:3b | Animated kite | 39.63s | 278 | Undeclared xlink prefix; repeated output on retry |
| Qwen2.5:7b | Smiling face | 108.57s | 272 | Numeric complexity rejection despite ordinary coordinates/colors |
| Qwen2.5:7b | Animated kite | 60.03s | 196 | Rejected for SVG comments |
| Qwen2.5:7b | Laughing cat | 172.10s | 558 | Rejected for comments; poor geometry and rotation on whole group |

These are the user's observations, not rerun benchmarks. Exact raw SVG payloads
were not supplied in this session. No new inference calls were made.

### Confirmed application bugs and changes

The old numeric check scanned EVERY attribute, including hex paint colors and IDs.
For example #123456 exceeded the coordinate ceiling, and #1e9999 (a valid six-digit
hex color) was interpreted as an infinite exponent. Numeric token checks now apply
only to geometry/numeric animation values. Numeric paths recognize scientific
notation and compact coordinates; malformed residual path tokens and real overflow
remain rejected. All size, complexity, timeout and output-token limits remain.
Tests cover hex RGB/RGBA, exponent-like IDs, color animation and ordinary/scientific
path numbers. This reproduces a general defect consistent with the reported face
failure; without its raw SVG we cannot identify its exact triggering attribute.

Well-formed SVG comments are removed deterministically from the inert XML DOM
AFTER normal parsing. Malformed comments still fail XML. DTDs, entity declarations,
CDATA, unsafe processing instructions, scripts, event attributes and external
resources remain rejected. We do not strip unsafe elements or repair malformed XML.

For an undeclared xlink prefix, only the standard xlink namespace declaration is
inserted and the complete XML is reparsed. Every reference then undergoes safety
validation. Only animate/animateTransform references whose local #id exactly names
their own immediate geometric parent are removed as redundant. No reparenting,
external URLs, use/image references, unknown targets or cross-element references
are accepted. A wrongly declared namespace is rejected. Thus the reported kite
may still be rejected if its xlink usage is outside this narrow safe case; its raw
output is needed to tell. Errors instruct the model/user to nest motion in its target.

The compact generation prompt adds coherent proportions/placement, back-to-front
composition, simple primitives/short paths, and part-local nested animation/pivots.
It forbids comments and href/xlink generation. No subject-specific drawings or
prompts are embedded. No repair inference, model switch or timeout increase.

Diagnostics separately report XML, safety and supported SMIL structure, including
normalization notes. SMIL now requires a destination/values, valid fill behavior,
and matching ordered keyTimes when supplied. These are structural checks, not a
promise of correct motion semantics. Visual quality is always marked unassessed.
Raw response and normalized output remain separately visible as escaped text.
For successful results, normalized output is the final reconstructed safe SVG;
for safety/animation failures it is parsed/comment-normalized XML shown as text
only. Malformed XML has no normalized output. Nothing rejected enters the iframe.

### Verification and remaining limits

37 unsafe/malformed cases rejected; positive hex colors/scientific numbers,
comments, constrained xlink normalization and per-stage errors pass. Real Chromium
playback confirms normalized animation rotates its target child while the outer
parent stays still. Controlled-response page preview, pause/restart, normalized
output display, and subsequent unsafe-result removal pass. Existing 79 AI tests,
TypeScript and Git diff checks pass. Artifacts: artifacts/svg-experiment-3b/.
No production build or fresh model benchmark was required or run.

No claim of improved recognizability or live Qwen reliability yet. General geometry
quality and choosing the right animated part still depend on the model. SMIL
structural validation is a subset, not a full SVG conformance/visual-quality checker.
Cross-element references remain deliberately unsupported. No editor/timeline/export
integration and no changes to existing AI Director functionality.

### Additional model comparison, before download

[Ollama's qwen2.5-coder:3b listing](https://ollama.com/library/qwen2.5-coder:3b)
lists 3.09B parameters, Q4_K_M weights and a 1.9GB download. The
[official Qwen model card](https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct)
is code-specialized. It is a reasonable syntax-generation comparison candidate;
expecting better SVG XML is a hypothesis, not evidence of better drawing quality.

Practical estimate for this experiment's 4096 context: allow roughly 4–6GB free
RAM for weights, KV/cache and runtime overhead (not a measured or official minimum).
CPU-only operation should be feasible on the existing i5-7500/23GiB machine;
a GPU is not required for this comparison. Do not assume faster generation than
the existing 3B model. At inspection the machine had about 10GiB available RAM,
but the model filesystem had only 3.5GiB free and was 97% used. A ~1.9GB model
would leave little filesystem headroom; free additional disk space before a pull.
No model was downloaded or removed. No package installation is needed. If later
installed, Refresh models will expose it without further code changes.

### Focused manual retest

First reproduce the old failed SVGs by saving their raw outputs if still available;
compare raw and normalized views on future failures. Generate each selected prompt
once with each desired model, rather than retrying the same deterministic response.
Use one static drawing and one part-local animation request. For example:

- Draw a simple vector illustration with several colored parts and a clear outline.
- Draw a small mechanical object with one rotating arm; keep its body still.

Recheck the previous face/kite prompt if desired. Record time, output tokens, XML,
safety, animation status and a separate human judgment of recognizability/targeting.
Validation success alone is not a quality pass. Keep failed raw output for diagnosis.

Phase 3B changed only experimental validator/page/API prompt, SVG browser tests,
PROGRESS.md, this report and the new verification artifacts. No model download.

## Completed Phase 3B live benchmark (user-reported, December 3)

| Model | Static request | Animated cat |
|---|---|---|
| General Qwen 3B | 36.25s, poor visual quality | rejected at 93.12s |
| General Qwen 7B | rejected at 124.43s | timeout at 180s |
| Qwen2.5-Coder:3b | passed in 27.16s | passed in 54.15s; independent path rotation correct, composition poor |

Coder 3B is now installed by the user. Token counts were not supplied for this
benchmark. These results favor Coder for a subsequent controlled comparison, but
do not establish good artistic quality. Phase 4 is isolated from this SVG page.

# AI Director: CPU inference optimization and real editing verification

## Outcome

Prompt overhead was reduced and a real Qwen2.5:3b browser edit succeeded in **32.12 seconds**, with correct Canvas output and undo/redo. Neither tested model reliably fulfilled the requested Canvas animation. This is safe to keep as an experimental, supervised assistant, **not ready for dependable everyday autonomous editing or drawing**. Native editor functionality remains usable independently.

Resumed in `/home/jahanzaib/Documents/videoEditor`, checked the Git diff and saved artifacts first. The successful position request had already completed before the usage interruption; its `passed.json`, raw response, metrics and frames survived. It was not repeated. Restarted the development server on port 3000. No other project was modified. No further Ollama inference was run during final verification.

## Bottleneck and request lifecycle

Hardware: Intel Core i5-7500, four physical CPU cores, 23 GiB RAM. Ollama 0.30.7, no GPU offload (`size_vram: 0`). Installed Qwen2.5:3b Q4_K_M alongside Qwen2.5:7b Q4_K_M; retained all existing models. Approximate model files: 1.93 GB and 4.68 GB respectively. A machine restart interrupted earlier investigation; only surviving evidence is used for final comparison.

Browser prepares current selected/existing layers → `/api/ai/director` builds prompt and response schema → local Ollama streams constrained output → client parses/compiles and validates → existing transaction commits native layers → shared compositor renders preview/export. Instrumentation now measures each boundary:

- Prompt/schema construction and server preflight.
- Browser response headers/first byte, Ollama headers/first generated content.
- Ollama model loading, prompt evaluation, generation, input/output tokens, tokens/second and call number.
- Client parsing/compilation and native validation separately.
- Native execution/state dispatch and next-paint scheduling in development console. The latter is an approximate scheduling measurement, not precise Canvas render duration.

**CPU prompt evaluation and generation dominate.** In the saved failed smiley server log, about 1,024 prompt tokens took 70.66 seconds to evaluate; generation ran around 2.8 tokens/second before cancellation. That request did not reach native application. The older video prompt was measured at 9,141 characters; constructing it took about 1.9 ms. Long instructions are expensive for this CPU even before output starts.

Removed duplicate capability prose from the system message while retaining scene layers, selected IDs, source/timeline windows, linked audio, native action meanings, drawing instructions and the response schema. Initial optimized movement prompt: **3,855 characters (58% smaller)**, 974 input tokens. Schema remained 14,423 characters for the benchmark fixture. Later coordinate clarification adds a small amount of text; the 58% figure refers to the controlled comparison snapshot, not every scene. Timeline size still affects input length; the existing 20,000-character scene bound remains.

There is no measured evidence that parsing, state dispatch or geometry compilation caused the multi-minute waits. Schema grammar initialization in the saved Ollama log was sub-millisecond, but total grammar/sampling overhead was not isolated in an A/B benchmark. We did not discard the schema or weaken validation. The 180-second budget and existing maximum two calls remain unchanged. All successful probes below used one inference call, without correction/tool lookup.

## Controlled same-schema comparison

Each case used the same saved messages, response schema and options for both models: temperature 0, context 8192, output limit 768, streaming, keep-alive 10 minutes. The production route retains its existing output limit of 4096. The output-limit difference did not truncate any completed probe, but this is not a comparison of identical full browser workloads.

| Request/model | Total | Loading | Prompt evaluation | Generation | Input/output tokens | Output tokens/s | JSON / requested edit |
|---|---:|---:|---:|---:|---:|---:|---|
| Motion, 3B | 55.71 s | 8.11 s | 24.90 s | 22.64 s | 974 / 141 | 6.23 | Valid / incorrect |
| Motion, 7B | 101.64 s | 19.16 s | 56.65 s | 25.77 s | 974 / 82 | 3.18 | Valid / incorrect |
| Mute, 3B | 10.39 s | 0.23 s | 2.14 s | 7.96 s | 960 / 39 | 4.90 | Valid / correct |
| Mute, 7B | 15.28 s | 0.21 s | 2.02 s | 13.00 s | 960 / 38 | 2.92 | Valid / correct |

Motion cases included loading and substantial prefill; mute cases were warm with cached prompt work. Do not extrapolate the warm mute latency to arbitrary prompts. Native parse/compile took 0.66–0.91 ms and execution 0.75–1.25 ms. Same-case request hashes match between models, recorded in the JSON artifacts. These are **two cases per model**, not a statistically meaningful reliability benchmark: valid JSON 2/2 each, correct requested behavior 1/2 each.

The 3B motion response inserted unwanted text, moved the timeline start to 3 seconds and set a static X. The 7B response produced an X track with values 440 and 880 for a video whose base X was already 440. These are valid native edits with wrong intent/coordinates. JSON validity cannot certify semantic correctness.

## Coordinate semantics and rendered verification

`compositeFrame.ts` uses `computeAnimState` for the base transform, then `applyKfOverride` adds X/Y track values. `PropertiesPanel.tsx` does the inverse when users enter an animated absolute position: it writes `enteredPosition - basePosition` into the keyframe. Preview and WebCodecs share this compositor.

For an unrotated video without an animation preset, at fixed scale:

- Static `x`/`y`: absolute Canvas top-left position in pixels.
- Animated X/Y: offsets from that base, not absolute positions.
- Visible width = native width × scale.
- Left-aligned X offset = `-baseX`.
- Right-aligned X offset = `canvasWidth - visibleWidth - baseX`.
- Timeline placement is separate (`moveOnTimeline`); key times use absolute timeline seconds.

The compact prompt now states this calculation explicitly and qualifies its fixed-scale, unrotated-video assumptions. Rotation, presets and animated scale change visible bounds; this is not a general bounding-box solver. Native schema and renderer semantics were not changed, and ambiguous outputs are not silently reinterpreted.

A subsequent **real 7B browser motion request** took **93.22 seconds** and committed a native edit, but the foreground clipped at the right edge. Saved red-pixel counts: 1,444 at start versus 836 at the end. It remains a semantic failure even after coordinate clarification. The original browser observer could not read the cancelled terminal stream body, so its raw final JSON was not saved; server timing and rendered frames were saved. The test observer now reads a response clone. No further live movement attempts were made.

The deterministic browser regression now starts with a video at X=80, Y=45, actual scale 0.48. Canvas width 320, visible video width 153.6; valid X offsets are -80 and 86.4 over 3 seconds. It verifies start/middle/end pixels, unchanged foreground area, real playback, unchanged timeline/source/audio data, and undo/redo. It uses mocked model transport and proves the native calculation and rendering, **not model reasoning**. An initial regression attempt raced automatic playback; the harness now waits for playback to start before pausing and seeking.

## Real 3B browser success

Request: “Set the selected video horizontal position to 40 pixels. Keep everything else unchanged.”

- Actual browser → API → Ollama → parse/validation → existing editor commit; no mocked response.
- One call, **32.12 s** from Create to applied status.
- 1,181 input tokens, 70 output tokens; 0.240 s loading, 21.476 s prefill, 10.266 s generation, **6.82 output tokens/s**.
- Prompt construction 1.363 ms; preflight 5.920 ms.
- Parsing 0.740 ms; native validation 0.720 ms; execution/state dispatch 0.180 ms; next-paint callback about 26.8 ms later.
- Response only updates the existing video's `x` to 40. No new layer or timeline changes.
- Rendered foreground centroid moved from 156.5 to 116.5 pixels, retaining all 1,444 red pixels at times 0, 1.5 and 3 seconds.
- Undo restored the prepared frame exactly; redo restored the edited position. No browser page errors. Saved `passed.json` confirms all assertions.

Inspected the actual saved Canvas PNG: the resized source video is at the requested position with its red foreground intact. The source green background is expected; this was a position request, not background removal.

## Validation and remaining limits

Final checks passed: TypeScript (`npx tsc --noEmit`), 56/56 AI tests, production build, scaled-video motion/lifecycle browser regression, and imported-video/export browser regression. No regression was found in these tested paths. Production build retains pre-existing ONNX dynamic-dependency warnings. Browser export regression uses model transport stubs, imports an actual H.264/AAC clip, applies chroma key/trim/mute/motion, verifies preview/history, exports through WebCodecs and decodes output frames/audio metadata. It is independent of the successful live position request.

**Recommended model on this CPU: 3B for supervised, simple edits**, because it was materially faster and passed mute/static-position checks. Keep 7B available; this small sample does not establish general intelligence or accuracy superiority. Neither model is reliable for open-ended animation/drawing. No new drawing inference was attempted, and no claim of drawing-quality improvement is made. Existing experimental compiler, native editing actions, timeline, undo/redo and export are preserved.

Ready to keep the optimization and diagnostics; not ready to promise dependable everyday AI editing. Review results and use undo. Next work, if requested, should target semantic correctness of generated actions rather than extending timeouts or repeating slow drawing prompts.

## Changed files and reproducible evidence

Product changes:
- `src/utils/ai/editorProtocol.ts`: compact general-purpose instructions; coordinate semantics.
- `app/api/ai/director/route.ts`: construction, preflight, loading/prefill/generation/throughput metrics.
- `src/utils/ai/localDirector.ts`: transport, parse/compile and validation telemetry.
- `src/components/panels/AiDirectorPanel.tsx`: development commit/paint timing.

Verification:
- `tests/ai-editor.test.mjs`: compact prompt/scene retention and telemetry tests.
- `tests/ai-inference-bench.mjs`: opt-in same-schema live benchmark; can replay saved requests.
- `tests/ai-real-video.browser.mjs`: opt-in real inference/Canvas/history test, response capture, semantic assertions.
- `tests/ai-motion-lifecycle.browser.mjs`: scaled, nonzero-base coordinate regression and playback synchronization.
- This report, `PROGRESS.md`, and [saved artifacts](artifacts/2026-11-20-inference/).

Do not automatically rerun the live scripts: they invoke local models and may take minutes. The saved comparison JSONs include raw outputs, timings, plans and execution results. Browser folders include rendered frames, screenshots and assertions. No paid services, new application dependencies, subject-specific generators or additional inference stages were introduced.

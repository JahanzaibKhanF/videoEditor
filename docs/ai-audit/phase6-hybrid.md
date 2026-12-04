# Phase 6 — hybrid deterministic and model execution

**Superseded default dispatch:** the [provider-led revision](phase6-provider-led.md) makes
shortcuts opt-in and restores model interpretation of original wording with bounded
conversation and complete applicable capabilities. This report records the initial
Phase 6 implementation and its tests, not the current default dispatch policy.

Completed December 4, 2026, within VideoEditor only. No live inference, paid requests,
model downloads, dependencies, renderer changes or experiment integrations.

## Phase 5 manual results and confirmed defect

Owner results: text creation passed; conversational enlargement reported success with
unchanged visible size; mute succeeded in approximately 74 seconds.

The exact manual model response is unavailable. A confirmed application-level gap was
reproduced: updating a text layer's width passes the native changed-document check and
previous target-ID check, but the compositor draws glyphs using `fontSize`. Width changes
wrapping, not font size. A model could therefore claim enlargement after an irrelevant
change. This is a verified failure mechanism, not proof of the unseen model's payload.

Observable postconditions now reject that result. Relative text enlargement must change
fontSize in the requested direction; an explicit percentage must match. Registered color,
style, mute, trim and supported position properties are also checked for recognized
commands. Whole-document no-op rejection remains in the native executor.

## Execution path

Before: conversation resolution -> LocalDirector -> selected provider -> decode/compile
-> validate -> conflict/completeness checks -> native transaction.

Now: the same conversation resolution -> conservative complete-command parser -> unique
current target -> registered native plan -> existing validation and transaction. If the
whole instruction cannot be confidently handled, the original resolved input continues
to LocalDirector and the existing selective router/provider path. No preliminary model
call, hidden correction, partial execution of a compound command, or provider switching.

The parser recognizes complete grammatical forms and typed arguments, rather than
triggering on words anywhere in a request. Extra clauses, ambiguous targets, unsupported
units, creative descriptions and unfamiliar wording fall back intact. Capability/field
checks use the existing registry. Geometry, source trim limits, linked audio and timing
still pass through `applyPlan` / `executeEditorPlan`.

Supported direct commands (examples describe grammar, not special-case prompts):

| Intent | Direct behavior |
|---|---|
| Mute/unmute | Existing video with its linked audio, or a uniquely referenced audio layer |
| Relative resize | Bigger/larger/smaller; default 25%, or explicit percentage; text fontSize, video scale, image scaleX/Y, shape/brush/blur dimensions |
| Absolute size | Pixel font size for text; percentage scale for video/image |
| Color | Solid text color, shape fill, brush stroke; nine basic named colors or 3/6-digit hex |
| Text style | Bold, italic, underline, and explicit removal of those styles |
| Position | Static composition anchors; text uses the existing responsive layout compiler; video/image/shape/brush/blur use native Canvas coordinates |
| Trim | Source-second range on an existing normal-speed video, subject to existing cut restrictions; timeline start preserved |

Named/numbered layers, explicit selection and stable conversation IDs resolve against
current state. Multiple possible targets do not silently select the first. Deleted or
undone conversation targets retain existing clarification behavior. Independent commands
omit unrelated history. Already-satisfied commands show a distinct notice and create no
native transaction/undo entry, while recording a validated conversational reference so
“mute video” (already muted) followed by “unmute it” still means that video.

Direct edits work without an available model. Complex requests still need the selected
provider. Ollama remains the default; all cloud adapters and both experiments are
unchanged. The three-minute provider budget is unchanged. Cancellation guards still run
before commit; provider cancellation was exercised with a deliberately stalled mock.
Direct synchronous computation finishes in milliseconds and does not leave a background
operation running.

Proposals use the existing delayed Apply flow and document conflict protection. Success
is shown only after native dispatch; a validated proposal explicitly says not applied.
A browser regression changed the document after a direct proposal and confirmed that
Apply rejected it without changing the current scene.

## Geometry and rendered outcome

Text resizing uses the shared `measureTextBlock` wrapping/font metrics, updates the
selection box height, and preserves text, position and timing. It does not replace the
compositor. Unsafe sizes fail atomically rather than silently clamping explicit values.
Composition placement uses the existing text-layout compiler's anchor alignment. Actual
frame inspection caught and corrected a box-centered / glyph-left-aligned mismatch.

Resize/position of animated, rotated or curved layers, or videos with clip effects, is
left to the provider. Relative selected-media positioning and animation instructions also
retain the existing LLM/layout route; the direct grammar does not guess their meaning.
Static positions and resized boxes must fit the composition. This conservative increment
does not automatically reflow or reposition a large layer to make enlargement fit.

## Verification and measured performance

- **91 AI tests passed** (79 previous + 12 targeted Phase 6 tests).
- **12 provider and 6 procedural tests passed**, with cloud responses mocked.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed, exit 0. Existing optional package dynamic-import warnings
  remain; no new build failure.
- `git diff --check`: passed.
- Final development availability check: server restarted after port 3000 was found
  closed; `/editor` returned HTTP 200. No inference was triggered by this check.
- New controlled `tests/ai-simple.browser.mjs`: passed in headless Chrome.
- Existing `tests/ai-layout-ui.browser.mjs`: passed; portrait media in a landscape
  composition, animated title, mute, Canvas frames, undo/redo and decoded WebCodecs export.

The new browser test creates its initial title using a supplied model response. Thereafter
**12 direct requests made zero provider POSTs**: nine native commits, two already-satisfied
requests and one deferred proposal whose later Apply was correctly blocked by a conflict.
The only three intercepted provider POSTs were setup text creation, state inspection and
a deliberately cancelled fallback. None contacted Ollama or a cloud API.

| Measurement | Observed result |
|---|---|
| 300 deterministic compile/validate/execute test iterations | median 0.169 ms; p95 0.255 ms; max 9.590 ms |
| Provider calls in that benchmark | 0; 300 potential inference calls avoided |
| Browser direct compilation/native validation, 12 requests | 0.11–3.85 ms |
| Browser click-to-status time, including automation/UI overhead | 42.6–235.8 ms |
| Browser enlargement | 116.7 ms; actual fontSize 24 -> 30 |
| Browser first mute | 235.8 ms; video and linked audio both muted |

These are controlled local measurements, not live-Qwen latency or a guaranteed speed on
other machines. The production build ran alongside the final browser test. Direct calls
avoid inference entirely, whereas the owner's prior 74-second mute went through Qwen.

Actual Canvas/export evidence:

- Yellow Welcome glyph bounds grew from 103 x 17 to 129 x 22 pixels; colored pixels
  increased from 433 to 742. Native fontSize changed from 24 to 30.
- Pink bold bottom-center glyph bounds were x=253..386, y=302..323 on 640x360 Canvas.
  Their center is 319.5px, matching the requested composition center.
- Position undo restored the earlier rendered frame; redo restored identical pixels.
- A direct proposal did not change pixels before Apply; concurrent undo caused a conflict.
- Trim changed source range to 1..3 seconds and kept the original timeline start.
- Export produced 640x360 H.264 video without an audio stream while muted. Decoded
  first-frame pink glyph bounds y=302..323 matched the preview.
- A command ran successfully with no model selected (already-satisfied font size).
- Provider cancellation settled, and the following direct unmute succeeded.
- No page errors in either successful browser regression.

Artifacts (ignored generated files): `docs/ai-audit/artifacts/phase6/`, including
`browser-results.json`, Canvas PNGs, `edited.mp4`, logs and `layout-regression/`.
There are **no new real-model quality claims**. Cloud adapters remain mock-verified.

## Remaining limits

This is deliberately a finite grammar, not general language understanding. Typos,
compound edits, animation, drawing, non-basic color names and unsupported phrasing go to
the selected provider and can still be slow or incorrect. The direct path currently
handles one uniquely identified layer per command (plus linked audio). There are no
hardcoded subjects or drawing generators. Existing drawing quality limitations remain.

Property-level outcome checks cover recognized simple requests and the previous
multi-step completeness checks. They are not a universal judge of arbitrary model plans
or visual quality. For unrecognized creative instructions, users still need to review
results. Rotated/moving layers and selected-media-relative follow-ups remain on the
existing model path. Production builds preserve the existing development-only guard on
AI server routes; this phase does not enable hosted cloud inference.

## Files changed in this increment

- `src/utils/ai/simpleCommands.ts` — complete-command parser, native-plan compilation,
  target resolution and observable postconditions.
- `src/utils/ai/conversation.ts` — outcome guard and already-satisfied reference support.
- `src/components/panels/AiDirectorPanel.tsx` — direct/provider dispatch, distinct no-op
  notice, metrics and model-independent simple edits.
- `tests/ai-editor.test.mjs` — 12 focused tests and test-loader dependency support.
- `tests/ai-simple.browser.mjs` — actual UI/pixels/history/conflict/cancellation/export test.
- `PROGRESS.md`, `docs/ai-audit/phase5-providers.md`, this report.

Prior uncommitted Phase 5 changes were preserved. No other project was modified.

## Manual testing

Open `http://localhost:3000/editor`. Use an existing text layer and select it, then:

1. `Make selected text bigger` — visibly enlarges by 25% without inference.
2. `Change its color to pink`, then `Make it bold`, then `Move it to the bottom`.
3. Select a video: `Mute selected video`. Repeat it: expect “Already set”. Then
   `Unmute it`. Video and its linked audio should follow together.
4. On a normal-speed source at least three seconds long: `Trim selected video from
   1 to 3 seconds`. Check timeline start, undo/redo and export.

For an explicit size, use `Set font size of text to 40px` when there is one text layer.
A compound request such as `Make selected text bigger and change its color to pink`
should use the selected provider, with no partial direct change. The experiments remain
at `/experiments/svg` and `/experiments/procedural`.

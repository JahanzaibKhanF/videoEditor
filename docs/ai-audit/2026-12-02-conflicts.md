# Phase 1 manual-test investigation — 2 December 2026

Scope: conflict detection and existing inference evidence only. No Phase 2,
architecture rewrite, new model calls, timeout increase or model/default change.

## Actual inference evidence

Sources: `/tmp/videoeditor-dev-20261202.log` and Ollama system journal, matched by
sequence and nearly identical durations to the four reported requests. These
associations are strong but the old logs did not retain request IDs/prompts.
Journal timing extract is saved in `artifacts/2026-12-02-conflicts/ollama-timings.log`.

| Reported request | API total | Prompt evaluation | Evaluated prompt tokens | Generation | Generated tokens | Generation tokens/s |
|---|---:|---:|---:|---:|---:|---:|
| Mute | 66.085s | 37.001s | 611 | 19.352s | 71 | 3.67 |
| Title + mute | 82.862s | 50.013s | 877 | 32.528s | 120 | 3.69 |
| Motion | 100.896s | 35.877s | 617 | 64.636s | 246 | 3.81 |
| Trim | 39.250s | 20.309s | 361 | 18.612s | 74 | 3.98 |

Model: Qwen2.5:7b, established by matching the loaded model blob digest
`2bada8a7450677000f678be90653b85d364de7db25eb5ea54136ada5f3933730`
to the installed 7b manifest. Journal records CPU i5-7500, four compute threads.
First request starts a cold runner: 9.30–9.37s runner startup (not the exact API
`load_duration`). Subsequent requests use that runner; individual load durations
were not retained. One `/api/chat` per request; no repeated repair/lookup calls
in this window. Mute's 37.00s prompt + 19.35s generation + ~9.3s load explains
almost all 66s. Reduced prompts do not eliminate slow CPU prompt evaluation,
output generation or cold loading. This is evidence of inference latency, not
an application validation delay. No claim that selecting 3B will meet a specific
latency without a new measurement; previous 3B benchmark results remain separate.

Historical routing decisions, prompt/schema character counts, exact load timings,
validation/apply durations and full browser wall times were streamed to DevTools,
but not saved in server logs. They cannot be reconstructed exactly from these
journals. Prompt-evaluation counts may reflect cache reuse, not full input length.
Do not substitute the earlier synthetic size benchmark for these real requests.

## Conflict investigation and change

AI captures only document layer collections, effects, ordering, total duration,
composition dimensions and template status. Playhead, playing state, buffering,
preview zoom, selected IDs and active clip index are outside the document check.
Ordinary React replacements with identical values were already allowed.

Confirmed comparator defect: missing optional keys and explicit `undefined`
were considered different due to key-count comparison. Native interaction updates
can materialize `keyframes: undefined`. They have identical editor semantics.
Comparison now ignores this representational difference, in both directions.
All actual values and non-plain media identities remain protected. Empty arrays,
null, changed coordinates, keyframes, timing, mute, layer contents and composition
dimensions are NOT broadly ignored. No tolerance or wholesale metadata exclusion.

Metadata/import can genuinely add clips/audio or set composition dimensions;
background-removal restoration can replace `src`. These still conflict because
they affect the input/rendered document. We cannot prove the exact historical
text-plus-mute failure was the optional-key issue: old errors did not record a
field. No evidence that playback alone caused it. Do not claim this incident is
fully resolved until manual verification or a diagnostic identifies its cause.

Conflict errors now record the first changed field without its contents. In dev,
metric events (route, model, prompt/schema chars, input/output tokens, load/prompt/
generation timing, validation, commit and paint) are retained as a rolling 100-event
list in `sessionStorage['clipflow.ai.metrics']`. Inference events carry request IDs;
commit/conflict events follow chronologically. No raw prompts, responses or media
values are stored by this addition. Storage failure cannot interrupt editing.
Existing raw-response console logging is unchanged. Session data is local to the
tab, development-only, survives reload, and is not a server persistence service.
To retrieve: `JSON.parse(sessionStorage.getItem('clipflow.ai.metrics') || '[]')`.

## Verification and limitations

74 automated tests pass, including three new regressions covering optional-key
normalization and real conflicts, exclusion of playback/selection from the checked
snapshot, bounded diagnostics and storage failure. TypeScript passes. No live
Qwen calls, new browser/export runs or production build in this focused increment.
The existing 71-test suite also remains green. Prior controlled Canvas/export
verification remains historical evidence, not a fresh end-to-end claim.

Manual follow-up: repeat title+mute while playing/seeking or changing selection,
without editing the document; if it conflicts, retain the `conflict.changedField`
event and preceding metrics. Separately changing a clip property while inference
runs should still prevent the old result being committed. Slow 7B CPU inference
remains; no unsupported speed guarantee or silent model switch was introduced.

Files changed this increment: `src/utils/ai/editorPlan.ts`,
`src/utils/ai/localDirector.ts`, `src/components/panels/AiDirectorPanel.tsx`,
`tests/ai-editor.test.mjs`, `PROGRESS.md`, this report, the existing routing report,
and `docs/ai-audit/artifacts/2026-12-02-conflicts/`.

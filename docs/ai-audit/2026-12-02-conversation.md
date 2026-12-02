# Phase 2 increment: bounded conversation and incomplete-plan detection

## Latest text + mute investigation

The dev log records a 102.404s request matching the reported ~101s latency.
The corresponding journal entry at 11:37:57 records 62.737s prompt evaluation
(1055 evaluated tokens) and 32.291s generation (120 tokens, 3.72 tokens/s), one
chat call. These timings are saved in `artifacts/2026-12-02-conversation/`.
They do not contain the response operations. Browser session storage/raw-response
console is not accessible from this tool session, so we cannot prove Qwen omitted
mute or reconstruct the exact historical route. No live inference was repeated.

A deterministic test of the reported wording and selected-video state confirms
that Phase 1 includes text and audio capabilities. A complete add-text + mute-video
plan updates both the video and linked audio. No executor drop was reproduced.

Confirmed application-level gap: successful schema/native validation did not
prove that a multi-step request was fulfilled. A text-only plan could pass and
produce a success notice. This increment checks clear observable requirements
before commit: requested text creation, unambiguous mute/unmute final state, and
resolved follow-up target IDs. A missing step rejects the whole batch without
changing the document or scheduling another model call. Already-satisfied mute
is accepted without demanding a redundant operation. Checks intentionally avoid
claiming general semantic completeness; complex/negative/mixed mute instructions
are not interpreted by this small postcondition checker.

## Conversation architecture

Before: each request had only its prompt, current scene and selection, routed to
relevant capabilities. No stable conversational referent was retained.

Now: editor-provider-scoped history retains at most six committed turns, each with
up to 500 request characters and 32 affected native layer IDs/types. Linked audio
is grouped with its video for reference purposes. History survives panel changes
but is not written into projects, rendering state, export or undo stacks. A Clear
conversation control resets it without modifying the scene. No draft/failed plan
is remembered. No new dependency, endpoint or mandatory model call was added.

Recognized follow-ups (it/its/them/their, last/previous/that layer type) are resolved
locally to IDs that still exist in the CURRENT scene. A short standalone instruction
uses the layer type and selection; only resolved ID/type metadata is supplied to
the model. The model gets current values, not prior geometry or full conversation
transcripts. Text/transform/etc. capabilities still come from the Phase 1 registry
and router. Independent commands retain their original input and omit all history.

Missing/deleted/undone creations clarify before inference; redo with the same IDs
allows resolution again. Undoing a property edit leaves the ID valid and current
values authoritative. History is not rewound with undo. Multiple subjects make a
singular reference ambiguous; plural references can identify same-type layers.
Explicit independent selection/type instructions bypass conversational rewriting.

Validation, conflict protection and atomic native state dispatch remain unchanged.
The postcondition check runs before proposals and again at commit; proposal input
is retained so editing the prompt before pressing Apply does not change its checks.

## Verification

- 79 automated tests pass; TypeScript passes.
- New regressions: chained follow-ups, stable IDs/current values, independent commands,
  deletion/undo/redo, singular ambiguity/plural references, bounded history, linked
  audio grouping, selective context, full multi-step execution, partial-plan rejection,
  already-satisfied mute and wrong follow-up target rejection.
- Controlled-response browser test passes: portrait-in-landscape title layout,
  animation, mute, undo/redo, actual decoded WebCodecs export. It uses supplied model
  responses, not live Qwen inference, and verifies the native pipeline, not language
  quality. Conversation resolution is covered separately by deterministic tests.
- Production build result is recorded below after completion.
- No new real Qwen calls or latency/accuracy claims. Existing CPU latency remains.

## Limitations

This is a conservative first conversation increment. It handles explicit English
follow-up forms, not arbitrary chat or complex cross-turn reasoning. Unsupported
phrasing still uses existing routing/model behavior. Multi-subject conversations
may require naming the layer. History is bounded/session-only; a deleted historical
referent is not silently replaced by another layer. It does not invent geometry,
repair drawing quality, implement SVG, or guarantee Qwen follows every instruction.
Postconditions detect only the supported observable cases, not all missing visual
qualities, wrong colors or movement semantics. The precise historical missing-mute
response remains unavailable; do not describe it as a proven model omission.

## Manual prompts

Start with a video on the timeline, then submit separately:

1. `Add yellow text saying "Welcome".`
2. `Make it bigger.`
3. `Change its color to pink.`
4. `Move it to the bottom.`
5. `Animate it from left to right.`
6. `Now mute the selected video.` (Select the video first.)

Also repeat the original text + mute request with an unmuted selected clip. Both
steps must apply together, or an incomplete-edit error must leave the scene intact.
Undo a newly created title and ask `Make it bigger`: expect clarification. Redo and
repeat: expect the restored ID to be used. After editing several subjects together,
use explicit layer types rather than an ambiguous `it`.

## Changed files in this increment

- `src/utils/ai/conversation.ts` — history, references, rewrite, outcome checks.
- `src/components/panels/AiDirectorPanel.tsx` — integration, commit recording, reset.
- `src/context/useAppContext.tsx`, `src/types/types.ts` — provider-scoped history ref.
- `src/utils/ai/editorProtocol.ts` — bounded current-scene reference metadata.
- `src/utils/ai/intentRouting.ts` — general follow-up vocabulary.
- `tests/ai-editor.test.mjs` — targeted regressions.
- `PROGRESS.md`, this report and `artifacts/2026-12-02-conversation/`.

All earlier uncommitted changes are preserved. Work confined to VideoEditor.

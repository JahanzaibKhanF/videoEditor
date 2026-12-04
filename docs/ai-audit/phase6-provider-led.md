# Phase 6 revision — provider-led interpretation

December 4, 2026. VideoEditor only. No live inference calls, new dependencies, paid
requests, model downloads, or subject-specific generators.

## Review findings

The previous path always tried a finite full-sentence grammar first. It was safer than
keyword triggering, but was not general language understanding. Nine named shortcut
colors, accepted sentence forms, static-geometry restrictions, a default 25% resize and
fixed margins were optimization policies, not appropriate limits on the AI editor.

The Phase 1 lexical router could also exclude actions, fields and layers before the
model saw a request. Pattern-based conversational rewriting omitted history for unfamiliar
follow-ups and imposed synthetic selection for recognized pronouns. Advanced text fields
could require an extra model inspection. Provider outcome checking reused shortcut
compilation, unintentionally enforcing its geometry defaults on model plans.

No subject-specific drawing generators were found or added. The existing grammar was
not expanded with new synonyms, test sentences, or combinations.

## Current architecture

Default:

Original instruction + current document/selection + bounded history → selected provider
with all applicable registered actions/fields → existing structured response decoding →
native layout/drawing calculations → schema/native validation and outcome/conflict checks
→ one native transaction → existing Canvas, timeline, undo/redo and export.

- AI decides meaning, references, quantities, relationships and action combinations.
  TypeScript remains responsible for native calculations, validation and execution.
- Current wording is sent unchanged. No preliminary rewrite or mandatory extra inference.
- The router still records advisory capability decisions. It cannot restrict the default
  provider schema. An explicit `contextPolicy: "selective"` retains the legacy optimization
  for API callers; the panel uses `complete`.
- Complete means every registered operation applicable to existing IDs, plus existing
  creation tools. It does not invent unsupported media generation or other capabilities.
- Bounded conversation includes at most three turns, 300 characters per prompt and twelve
  stable references per turn. Current availability is recalculated on the server. Historical
  property values are not sent; current document values and actual selection remain intact.
- Rather than using another phrase classifier to decide independence, the provider receives
  this small reference context and is instructed to use it only when relevant. Unavailable
  IDs and ambiguous references must prompt clarification. This is a model obligation, not
  a guarantee that every model resolves every reference correctly.
- Native action sequences can combine any supported operations subject to the existing
  schema, IDs, bounds and atomic validation. No list of permitted command combinations.
- The three-minute budget, provider adapters, cancellation and native transaction pipeline
  are unchanged. No timeline integration changes to either graphics experiment.

Optional optimization: **Editing preferences → Use instant shortcuts for simple edits**.
It is unchecked by default and not persisted. Only a complete accepted command with a
safe target/plan bypasses inference. Unknown clauses, compound requests, uncertain references
and shortcut compilation limitations route the whole original request to the provider.
No partial shortcut edits are applied before inference. This finite grammar is explicitly
an optimization, not the language interface or a condition for accessing capabilities.

Narrow outcome checks still reject observable failures such as width-only enlargement.
Unspecified model resizing need only increase/decrease the rendered property, not match
25%. Shortcut margins, static bounds and proportional box calculations do not constrain
provider-generated plans. Existing-text styling no longer has to add a new text layer.

## Verification

- 97 AI unit tests passed (91 prior tests plus six architecture/generalization regressions).
- 12 provider and six procedural tests passed; cloud responses mocked.
- TypeScript passed.
- Production build passed, exit 0; existing optional-package import warnings remain.
- `git diff --check` passed.
- Three controlled browser regressions passed:
  - `ai-provider-led.browser.mjs`: original unfamiliar wording, actual selection, stable
    references and complete-context policy reach mocked transport. Supplied native plans
    visibly enlarge text, style it and mute video/linked audio; pixel undo/redo matches.
  - `ai-layout-ui.browser.mjs`: responsive animated title inside portrait media in landscape
    Canvas, video mute, undo/redo, WebCodecs export and decoded frame positions.
  - `ai-simple.browser.mjs`: explicit opt-in shortcuts still pass pixel enlargement,
    color/style/position, mute/trim, proposal conflict, cancellation and decoded export.
    Twelve shortcut requests made zero provider POSTs.
- Saved evidence: `docs/ai-audit/artifacts/phase6-provider-led/` (gitignored local artifacts).
  All browser model responses were supplied fixtures; no live language understanding claim.

Held-out wording was introduced after implementation, including “The lettering feels timid;
give it more presence without changing what it says,” “Give that heading a heavier pink
finish and hush the camera recording,” and requests combining trim, grading, audio and layout.
Tests verify these instructions reach the provider without vocabulary gates and supplied
combinations execute atomically. They do not establish that Qwen or a cloud model will
interpret them accurately. Invalid combinations are still rejected before any commit.

## Costs and limits

- More complete tools/context may increase inference latency on CPU. On the saved
  three-layer browser scene, complete requests were about 7.6k message characters and
  21.0k schema characters. These are character counts, not tokens or live timings.
  The schema includes all applicable fields; no speed improvement is claimed.
- Arbitrary wording is now accepted for provider interpretation, not guaranteed understood.
  Visual quality, completeness and reference reasoning remain dependent on the model.
- Existing bounded scene/response/operation limits and supported native capability limits
  remain. Large scenes can still exceed context limits.
- Narrow lexical postcondition guards remain for recognized simple properties and some
  text/mute completeness checks. They are not a universal semantic judge, can miss omitted
  unfamiliar requests, and cannot prove a plan matches every natural-language intention.
  No additional phrase exceptions were added. The broader text check accepts existing
  text updates as well as creation; it does not prove requested title content was created.
- Complete multi-step plans still rely on existing native ID rules: newly added layers
  carry their animation in their add payload. No arbitrary executable code is accepted.
- More capable cloud models can use the same schema/context and validated executor;
  no cloud keys or paid calls were used in verification.

## Files in this revision

- `src/utils/ai/commandDispatch.ts` — provider default and opt-in shortcut boundary.
- `src/utils/ai/conversation.ts` — bounded unrewritten provider context; text outcome scope.
- `src/utils/ai/editorProtocol.ts` — general interpretation, complete capabilities and advisory routing.
- `src/utils/ai/simpleCommands.ts` — decouple observable provider outcomes from shortcut defaults.
- `src/components/panels/AiDirectorPanel.tsx` — dispatch integration and opt-in preference.
- `tests/ai-editor.test.mjs` — architecture, held-out wording and controlled native plan tests.
- `tests/ai-provider-led.browser.mjs` — new controlled real-Canvas regression.
- `tests/ai-simple.browser.mjs` — explicitly enable optional shortcuts in existing regression.
- `PROGRESS.md`, this report and `phase6-hybrid.md` — decisions, verification and superseded policy.

Other pre-existing uncommitted Phase 5/6 files are preserved; they were not all introduced
by this revision. Rendering, export, drawing/layout compilers and provider adapters were
not rewritten.

## Manual verification

Leave instant shortcuts unchecked and choose your model. Import/select a video, then try:

1. “Put a small amber heading reading Arrival near the upper edge of this recording,
   and silence its recorded audio.”
2. “Give that lettering more presence, keeping its wording and location.”
3. “Let the heading drift gently across the picture while fading in; keep the clip
   at the same place on the timeline.”

Check target, visible changes and every requested step before keeping the result. Undo
and redo should restore the entire edit. An unfamiliar formulation must reach the
selected provider; it must not require a phrase from a supported-command list.

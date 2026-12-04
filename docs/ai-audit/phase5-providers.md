# Phase 5 — provider-independent AI foundation

Verified December 3, 2026. Implemented within VideoEditor only. Ollama remains the
free default. No live cloud inference, paid requests, API key setup, model downloads,
or additional dependencies were used. Cloud behavior below is verified with mocks,
not with real provider accounts.

## Phase 4 conclusion

User-reported Qwen2.5-Coder:3b results:

| Request | Time | Result |
|---|---:|---|
| Rocket | 46.77s | rejected |
| Animated cat | 43.55s | rejected |
| Mechanical assembly | 41.95s | rejected |

All failed invalid group properties. Missing parents, self-referencing mirrors and
circular mirror dependencies were additional issues. Controlled procedural rendering
works; better live drawing quality has not been demonstrated. No individual drawing
or small-model optimization was attempted in Phase 5. The Phase 4 report is updated.

## Architecture

Previously, the Director, direct SVG experiment and procedural experiment each owned
an Ollama transport. All three now use `src/server/ai/providers.ts`:

- `selection()` resolves legacy local names or explicit `provider::model` names.
  An optional request `provider` field is also supported; conflicting selections reject.
- `createProvider()` supplies capabilities, model listing/validation, generation and
  cancellation. Its generation events are `delta` and terminal `finish`, with usage
  and truncation information. Caller-owned abort signals/deadlines cover network work.
- Ollama uses the existing SDK, temperature/context/output settings, local model
  checks, streaming and local metrics. Remote Ollama/cloud tags remain excluded.
- Optional OpenAI, Anthropic and Gemini adapters use native server `fetch` and fixed
  HTTPS endpoints. They send one request, return buffered text, then emit normalized
  usage. Their capabilities explicitly report `streaming:false` in this increment.
- Model allowlists are configured on the server. No cloud discovery calls, automatic
  retries, automatic provider switching or automatic cloud fallback are introduced.

The Director retains selective routing, context construction, conversation history,
capability inspection, existing correction/call budgets and the three-minute deadline.
Its NDJSON browser protocol remains compatible. The browser still parses and validates
plans, checks completeness and scene conflicts, and commits native transactions.
No changes were made to Canvas rendering, timeline, undo/redo, drawing/layout compilers
or WebCodecs export. Existing graphics validators still run before displaying results.

## Structured output and provider capabilities

| Adapter | Text delivery | Structured output strategy |
|---|---|---|
| Ollama | streamed | existing JSON schema grammar |
| OpenAI Chat Completions | buffered | JSON object mode plus complete schema instructions |
| Anthropic Messages | buffered | native JSON schema for portable schemas; instructions otherwise |
| Gemini generateContent | buffered | native JSON schema for portable schemas; JSON MIME + instructions otherwise |

The application's schemas contain unions, optional fields and constraints that are
not universally compatible with provider strict-schema modes. A conservative portable
subset requires an object root, supported schema keys, closed objects, limited optional
fields and bounded schema size. Complex schemas are preserved in instructions instead
of silently stripped or retried. OpenAI JSON mode is **not strict schema enforcement**.
Final application validation remains necessary for all adapters.

This is deliberately a small foundation. It does not promise that every allowed model
supports the chosen API/JSON mode. Configure appropriate text-generation models; API
incompatibility produces a clear failure. No automatic account/model capability probing.

## Credentials and configuration

The transport has Next's `server-only` boundary. Browser code never imports it. Secrets
are read only from private server environment variables. No credentials were created,
read for display, written to Git, or supplied to real cloud services in this session.
The existing `.gitignore` excludes `.env.local` and `.env.development.local`.
Do not use `NEXT_PUBLIC_` variables for credentials.

Optional configuration, when the owner chooses to connect an account later:

| Provider | Private credential variable | Allowed model IDs (comma-separated) |
|---|---|---|
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODELS` |
| Anthropic | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODELS` |
| Gemini | `GEMINI_API_KEY` | `GEMINI_MODELS` |

Use raw provider model IDs (Gemini without a `models/` prefix). Set both credential
and allowlist privately, restart development, and refresh the existing model dropdown.
Configured entries appear as `openai::…`, `anthropic::…`, or `gemini::…` on all three
pages. Unqualified existing model names continue to select Ollama. When Ollama is
unavailable, configured cloud choices can still be listed; generation never silently
switches from one provider to another.

Cloud selection sends the prompt and relevant editor context to that provider and may
incur charges. The UI now states this. Asset filtering in the existing Director context
is unchanged. The model catalog exposes names/capabilities only, never credentials.

All AI routes retain the existing **development-only, localhost/same-origin** guard.
A successful production build does NOT enable these routes for hosted production.
Authentication, deployment quotas and hosted service policy are a separate future step.

## Error handling and telemetry

- Network cancellation and timeouts abort the underlying request; the existing
  Director deadline also closes its browser stream if inference stalls.
- Cloud HTTP authentication/access, rate/quota and request-compatibility errors are
  mapped to safe messages. Upstream error bodies and headers are not exposed.
- Refusals, missing/empty responses, invalid response envelopes, unsupported stop
  reasons and truncated outputs cannot produce a successful Director result.
- Cloud response bodies and generated text have explicit size bounds. Redirects are
  disabled on credential-bearing cloud requests.
- Metrics include provider/model, input/output tokens when supplied, total wall time,
  completion reason, structured-output strategy and serialized cloud request size.
  Ollama load/prompt/generation timings remain available. Cloud APIs do not supply
  those phase timings here, so they are omitted rather than invented.
- Buffered cloud `firstContentMs` measures delivery after completion, not server-side
  first-token latency. Existing prompt/schema character counts remain available;
  `requestChars` additionally reflects the cloud request envelope/instructions.
- Incomplete Ollama streams now explicitly reject instead of being mistaken for a
  complete result. Existing test mocks were updated to supply their terminal marker.

## Verification results

- **79 existing AI regression tests passed**, including routing, conversations,
  native edits, layout, completeness, conflict detection, deadlines and call budgets.
- **12 new provider tests passed** with fake credentials and mocked HTTP:
  three request/response mappings, schema portability, usage, allowlists, redacted
  errors, refusals/truncation/malformed data, cancellation/deadlines, catalog secrecy,
  existing Director parse/native execution, and both experiment endpoints.
- The mocked Director cloud response added pink text through the actual parser and
  `applyPlan`; the original document remained unchanged until the returned transaction.
- **6 procedural compiler tests passed.**
- Controlled procedural browser regression passed: native/static output comparison,
  independent motion, model default, playback, invalid-scene rejection and cancellation.
  This remains supplied-response verification, not model drawing success.
- Existing SVG browser regression passed, including **37 rejection cases** and SMIL
  playback. Neither graphics validator was weakened for provider support.
- **TypeScript and production build passed.** The build retains existing ONNX dynamic
  dependency and stale Browserslist warnings; no fatal build/type errors.
- Production browser JS bundles contain none of the three credential variable names
  or test credential sentinels. The server-only code stays on the server.
- Read-only real Ollama discovery returned HTTP 200. No inference call was made.
- `git diff --check` passed. Existing unrelated/uncommitted work was preserved.

Generated verification logs are saved under `docs/ai-audit/artifacts/phase5/` (ignored
by the existing artifact policy): build, types, provider tests, existing AI tests,
procedural tests/browser and SVG browser logs.

Commands:
```sh
npm run test:ai
node --test tests/ai-providers.test.mjs
node --test tests/ai-procedural.test.mjs
npx tsc --noEmit
npm run build
# With a running dev server and Playwright available:
node tests/ai-procedural.browser.mjs
node tests/ai-svg.browser.mjs
```

## Files changed in this increment

New:
- `src/server/ai/providers.ts`
- `tests/ai-providers.test.mjs`
- `docs/ai-audit/phase5-providers.md`

Updated:
- `app/api/ai/director/route.ts`
- `app/api/ai/svg-experiment/route.ts`
- `app/api/ai/procedural/route.ts`
- `src/components/panels/AiDirectorPanel.tsx` (model label/provider notice)
- `app/experiments/svg/page.tsx` (provider notice)
- `app/experiments/procedural/page.tsx` (provider notice)
- `tests/ai-editor.test.mjs` (server dependency loader and terminal mock marker)
- `PROGRESS.md`
- `docs/ai-audit/phase4-procedural.md` (actual live results/conclusion)

Other pre-existing Phase 2/3/4 uncommitted files are preserved. No changes to package
manifests, dependencies, actual credentials, model files or other projects.

## Remaining limitations and manual checks

Cloud adapters are mock-verified foundations, not live-account-certified integrations.
Model-specific schema acceptance, account permissions, cost, latency, artistic quality
and real cloud output quality remain unverified. Cloud token streaming and native tool
calling are not implemented; existing editor actions remain validated JSON plans.
Phase 4's failed live drawings remain failed; provider independence does not establish
improved drawing quality.

The development server remains available. Without configuring anything, verify that
local model selection still works at `/editor`, `/experiments/svg`, and
`/experiments/procedural`. Suggested editor checks: add a short colored title; then
"Make it bigger"; then mute a selected clip. Check undo/redo as usual. Drawing tests
are optional; no more local-model tuning is needed for this phase.

When connecting a cloud account later, first choose one explicitly allowed model and
try one simple edit, inspect provider/token diagnostics, and cancel a request. Confirm
that missing credentials and unlisted model IDs fail without changing the scene.
No paid manual test is required to keep or use the default Ollama implementation.

## API references consulted

- [OpenAI structured outputs and JSON mode](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- [Gemini generateContent reference](https://aistudio.google.com/api-reference/generate-content)

## Final continuation check — December 4, 2026

Reviewed PROGRESS.md, Git state and all archived Phase 5 verification logs. The final
79-test regression run completed successfully before the interruption. Confirmed no
implementation files are newer than the successful production build. Final
`git diff --check` passed; `/editor` and read-only `/api/ai/director` both returned
HTTP 200. No implementation fixes or repeated test/build runs were necessary.
No inference calls were made. Phase 5 is complete as the mock-verified provider
foundation described above; live cloud compatibility remains unverified.

## Phase 5 owner verification (recorded December 4)

Text creation passed. Conversational enlargement reported success but displayed text
size stayed unchanged. Muting passed in approximately 74 seconds. These are owner
observations, not new live calls in this session. Phase 6 investigates property-level
success checks and direct execution; see `phase6-hybrid.md`.

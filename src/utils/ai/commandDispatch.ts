import type { DirectorInput } from "./editorProtocol";
import type { EditorDocument } from "./editorPlan";
import { providerConversation, resolveConversation, type ConversationTurn } from "./conversation";
import { compileSimpleCommand, parseSimpleCommand, type SimpleResult } from "./simpleCommands";

/** The provider owns interpretation by default. The optional shortcut is a cache-like
 * optimization with a narrow acceptance language, never a gate on editor capability.
 * No partial shortcut execution: unknown clauses and uncertain references go intact
 * to the selected provider, with bounded history and the complete action registry. */
export function dispatchCommand(input: DirectorInput, doc: EditorDocument, history: ConversationTurn[], shortcuts = false):
  | { mode: "provider"; input: DirectorInput; reason: string }
  | { mode: "shortcut"; input: DirectorInput; direct: Extract<SimpleResult, { kind: "ready" }>; reason: string } {
  const provider = (reason: string) => ({ mode: "provider" as const, input: providerConversation(input, history), reason });
  if (!shortcuts) return provider("Provider interpretation selected; shortcuts disabled.");
  if (!parseSimpleCommand(input.prompt)) return provider("Not a complete shortcut command; preserve the entire instruction.");
  const resolved = resolveConversation(input, history);
  if (resolved.clarification) return provider("Shortcut reference is uncertain; provider receives current state and history.");
  try {
    const direct = compileSimpleCommand(resolved.input, doc);
    return direct.kind === "ready" ? { mode: "shortcut", input: resolved.input, direct, reason: resolved.reason } : provider(direct.reason);
  } catch {
    // A shortcut's static-layout assumptions are not global editor restrictions.
    // The provider may choose other registered actions; native validation still runs.
    return provider("Shortcut could not safely compile this request; provider interpretation required.");
  }
}

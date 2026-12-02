import { EDIT_ACTIONS, FIELD_SCHEMAS } from "./editorPlan";
import type { DirectorInput } from "./editorProtocol";

export interface IntentRoute {
  mode: "selective" | "fallback" | "clarify";
  reason: string;
  capabilities: string[];
  operations: { action: string; layer: string }[];
  fields: Record<string, string[]>;
  sections: string[];
  drawing: boolean;
  selectedOnly: boolean;
  clarification?: string;
}

// Lexical cues select tool families, never values, target IDs, geometry or edits.
// Unknown words/relationships fall back rather than treating a partial match as
// understanding the whole request. Quoted display content cannot activate tools.
const families = [
  { id: "audio", cue: /\b(mute|unmute|volume)\b/, actions: ["update"], layers: ["video", "audio"], fields: ["muted", "volume"], sections: [] },
  { id: "text", cue: /\b(text|title|write)\b/, actions: ["add", "update"], layers: ["text"], fields: Object.keys(FIELD_SCHEMAS.text), sections: ["layout", "text"] },
  { id: "transform", cue: /\b(animate|animation|move|moving|position|rotate|rotation|scale|resize|fade|opacity)\b/, actions: ["update"], layers: ["video", "image", "text", "shape", "brush", "blur"], fields: ["x", "y", "textX", "textY", "imageX", "imageY", "width", "height", "scale", "scaleX", "scaleY", "rotation", "opacity", "keyframes", "animation", "startTime", "endTime"], sections: ["motion"] },
  { id: "trim", cue: /\btrim\b/, actions: ["trim"], layers: ["video"], fields: [], sections: [] },
  { id: "split", cue: /\bsplit\b/, actions: ["split"], layers: ["video"], fields: [], sections: [] },
  { id: "delete", cue: /\bdelete\b/, actions: ["delete"], layers: Object.keys(FIELD_SCHEMAS), fields: [], sections: [] },
  { id: "schedule", cue: /\b(delay|schedule)\b|\bmove\b.*\btimeline\b/, actions: ["move"], layers: Object.keys(FIELD_SCHEMAS), fields: [], sections: [] },
  { id: "color", cue: /\b(brightness|contrast|saturation|temperature|chroma|green screen|blue screen)\b/, actions: ["update"], layers: ["video", "image"], fields: ["colorAdjustments", "chromaKey"], sections: ["media"] },
  { id: "drawing", cue: /\b(draw|drawing|sketch|illustrate|brush|shapes?)\b/, actions: ["add", "update"], layers: ["shape", "brush"], fields: [...new Set([...Object.keys(FIELD_SCHEMAS.shape), ...Object.keys(FIELD_SCHEMAS.brush)])], sections: ["drawing", "motion"] },
];
const vocabulary = new Set((
  "add create insert write text title selected existing video videos clip clips image images audio track tracks layer layers shape shapes brush strokes blur " +
  "mute unmute volume trim split delete delay schedule animate animation move moving position rotate rotation scale resize fade opacity " +
  "brightness contrast saturation temperature chroma key green blue screen remove draw drawing sketch illustrate " +
  "the a an please and also then with to from of on in at by for over into within inside its it my this that " +
  "canvas composition top bottom middle center centre left right side horizontal vertical bold italic underline font size px pixels " +
  "red yellow pink purple white black orange transparent textcolor seconds second s start end source timeline " +
  "keep all positions timing unchanged no none offscreen off screen margin percent degrees width height x y " +
  "true false color colour fill outline simple smooth closed line make change bigger smaller now" ).split(/\s+/));
const fallback = (reason: string): IntentRoute => ({ mode: "fallback", reason, capabilities: [], operations: [], fields: {}, sections: [], drawing: true, selectedOnly: false });

export function routeIntent(input: DirectorInput): IntentRoute {
  // Paired quotes only; unmatched/mixed punctuation stays unknown and falls back.
  const quoted = input.prompt.match(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”/g) ?? [];
  if (quoted.length && (quoted.length > 1 || !/\b(add|create|insert|write)\b/i.test(input.prompt) || !/\b(text|title|write)\b/i.test(input.prompt) || /\b(video|clip|image|track|layer)\s+["'“]/i.test(input.prompt))) return fallback("Quoted layer references or complex literal content need full context.");
  const words = input.prompt.replace(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”/g, " ").toLowerCase();
  if (/["'“”]/.test(words)) return fallback("Unbalanced quotes require full interpretation.");
  if (/\b(not|except|unless|instead|other|another|beside|between|before|after|without|background|caption|enhance|speed|effect)\b/.test(words)) return fallback("Relational, negative or unsupported intent needs full context.");
  const tokens = words.replace(/#[a-f\d]{3,8}\b/g, " ").replace(/[+-]?\d+(?:\.\d+)?%?/g, " ").match(/[\p{L}_]+/gu) ?? [];
  if (tokens.some(word => !vocabulary.has(word))) return fallback("Unrecognized language or content; retain all tools and context.");
  const matches = families.filter(f => f.cue.test(words));
  if (!matches.length) return fallback("No confident capability match.");
  const mentioned = Object.keys(FIELD_SCHEMAS).filter(layer => new RegExp(`\\b${layer === "video" ? "(?:video|clip)s?" : layer === "text" ? "(?:text|title)" : layer + "s?"}\\b`).test(words));
  const selected = Object.entries(input.scene).flatMap(([layer, rows]) => rows.filter(r => input.selectedIds.includes(String(r.id))).map(row => ({ layer, id: row.id })));
  const creatingText = /\b(add|create|insert|write)\b/.test(words) && matches.some(m => m.id === "text");
  const references = mentioned.filter(layer => !(creatingText && layer === "text"));
  if (/\bselected\b/.test(words) && references.some(layer => !selected.some(s => s.layer === layer)) && selected.length) return fallback("Mixed selected and other layer targets need full context.");
  const selectedOnly = /\bselected\b/.test(words) && !/\b(video|clip|image|audio|track|layer|text)\s*\d|\b(all|every)\s+(videos?|clips?|images?|tracks?|layers?|text)\b/.test(words);
  if (selectedOnly && !selected.some(s => !mentioned.length || mentioned.includes(s.layer))) {
    return { ...fallback("Explicit selection has no matching layer."), mode: "clarify", clarification: "Select the layer you want to edit, then try again." };
  }
  // No target is inferred from playhead, layer order or the only available clip.
  if (matches.some(f => !["text", "drawing"].includes(f.id)) && !selectedOnly && !mentioned.length) return fallback("Editing target is unclear.");
  const targetLayers = new Set([...mentioned, ...selected.map(s => s.layer)]);
  const operations: IntentRoute["operations"] = [];
  for (const family of matches) for (const action of family.actions) for (const layer of family.layers) {
    if (!EDIT_ACTIONS[action]?.layers.includes(layer)) continue;
    if (["text", "drawing"].includes(family.id)) {
      const creating = /\b(add|create|insert|write|draw|drawing|sketch|illustrate)\b/.test(words);
      if ((action === "add" && !creating) || (action === "update" && creating)) continue;
    }
    if (action !== "add" && targetLayers.size && !targetLayers.has(layer) && !(family.id === "audio" && layer === "audio")) continue;
    if (!operations.some(o => o.action === action && o.layer === layer)) operations.push({ action, layer });
  }
  return { mode: "selective", reason: "All unquoted request terms recognized; capability union selected.", capabilities: matches.map(m => m.id), operations,
    fields: Object.fromEntries(Object.keys(FIELD_SCHEMAS).map(layer => [layer, [...new Set(matches.filter(m => m.layers.includes(layer)).flatMap(m => m.fields))].filter(field => Object.hasOwn(FIELD_SCHEMAS[layer], field))])), sections: [...new Set(matches.flatMap(m => m.sections))], drawing: matches.some(m => m.id === "drawing"), selectedOnly };
}

export function contextForRoute(input: DirectorInput, route: IntentRoute): DirectorInput {
  if (route.mode !== "selective") return input;
  const layers = new Set(route.operations.map(o => o.layer));
  if (route.capabilities.includes("text")) { layers.add("video"); layers.add("image"); }
  const selectedIds = new Set(input.selectedIds);
  const linkedAudio = new Set((input.scene.video ?? []).filter(r => selectedIds.has(String(r.id))).flatMap(r => Array.isArray(r.linkedAudioIds) ? r.linkedAudioIds : []));
  const common = ["id", "label", "text", "kind", "clipId", "linkedAudioIds", "timelineStart", "timelineEnd", "startTime", "endTime", "startPosition", "endPosition", "sourceStart", "sourceEnd", "sourceDuration", "duration", "sourceRef", "mediaAvailable", "speed"];
  const geometry = ["x", "y", "textX", "textY", "imageX", "imageY", "width", "height", "scale", "scaleX", "scaleY", "rotation", "keyframes", "animation", "transition", "effects", "layoutBounds", "layoutUnavailable", "fitMode"];
  const needsGeometry = route.capabilities.some(c => ["text", "transform", "drawing"].includes(c));
  const scene = Object.fromEntries(Object.entries(input.scene).filter(([layer]) => layers.has(layer)).map(([layer, rows]) => [layer,
    rows.filter(r => !route.selectedOnly || selectedIds.has(String(r.id)) || linkedAudio.has(r.id) || (layer === "audio" && selectedIds.has(String(r.clipId)))).map(row => {
      const keys = new Set([...common, ...(route.fields[layer] ?? []), ...(needsGeometry ? geometry : []), ...(route.capabilities.some(c => ["trim", "split"].includes(c)) ? ["effects"] : [])]);
      return Object.fromEntries(Object.entries(row).filter(([key]) => keys.has(key)));
    })]));
  return { ...input, scene, selectedIds: input.selectedIds.filter(id => Object.values(scene).some(rows => rows.some(r => r.id === id))) };
}

/** Strict experimental subset. Parse in an inert XML document; rebuild every node.
 * No generated markup reaches the preview until this function succeeds. */
export const SVG_LIMIT = 64000;
const NS = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
export type SvgDiagnostics = { xml: string; safety: string; animation: string; visualQuality: string; normalization: string[] };
export class SvgValidationError extends Error {
  constructor(message: string, public diagnostics: SvgDiagnostics, public normalized: string) { super(message); }
}
const numericFields = new Set('viewBox x y dx dy x1 y1 x2 y2 cx cy r rx ry width height stroke-width stroke-opacity fill-opacity opacity font-size transform d points keyTimes keySplines'.split(' '));
const numericPattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

const geometry = 'id transform fill fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin opacity';
const allowed: Record<string, string> = {
  svg: 'viewBox width height xmlns', g: geometry,
  path: `${geometry} d`, rect: `${geometry} x y width height rx ry`,
  circle: `${geometry} cx cy r`, ellipse: `${geometry} cx cy rx ry`,
  line: `${geometry} x1 y1 x2 y2`, polygon: `${geometry} points`, polyline: `${geometry} points`,
  text: `${geometry} x y dx dy font-size font-family font-weight text-anchor`,
  tspan: `${geometry} x y dx dy font-size font-weight`, title: '', desc: '',
  animate: 'attributeName from to values dur begin repeatCount keyTimes calcMode keySplines fill',
  animateTransform: 'attributeName type from to values dur begin repeatCount keyTimes calcMode keySplines additive fill',
};
const animated = new Set('x y cx cy r rx ry width height opacity fill stroke stroke-width fill-opacity stroke-opacity'.split(' '));
export function extractSvg(raw: string): string {
  if (raw.length > SVG_LIMIT) throw new Error('SVG response exceeds the 64 KB limit.');
  let text = raw.trim();
  if (text.startsWith('```')) {
    const match = /^```(?:svg|xml)?\s*\n([\s\S]*?)\n```$/i.exec(text);
    if (!match) throw new Error('Expected one complete SVG code block.');
    text = match[1].trim();
  }
  if (!/^<svg(?:\s|>)/.test(text) || !/<\/svg>$/.test(text)) throw new Error('Expected one complete SVG document, without prose.');
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA|<\?/i.test(text)) throw new Error('DTDs, entities, CDATA and processing instructions are not allowed.');
  return text;
}
export function validateSvg(raw: string): { svg: string; normalized: string; diagnostics: SvgDiagnostics; nodes: number; animations: number } {
  const diagnostics: SvgDiagnostics = { xml: 'not checked', safety: 'not checked', animation: 'not checked', visualQuality: 'Not assessed: inspect recognizability and requested motion manually.', normalization: [] };
  let normalized = '', stage: 'xml' | 'safety' | 'animation' = 'xml';
  try {
  let xml = extractSvg(raw);
  // Restore ONLY the standard namespace declaration, never change reference values.
  // Reparse normally afterwards: malformed XML and all other undeclared prefixes fail.
  if (/\bxlink:/.test(xml) && !/\bxmlns:xlink\s*=/.test(xml)) {
    xml = xml.replace(/^<svg(?=[\s>])/, `<svg xmlns:xlink="${XLINK}"`);
    diagnostics.normalization.push('Declared the standard xlink namespace; references still require safety checks.');
  }
  const parsed = new DOMParser().parseFromString(xml, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) throw new Error('Malformed SVG/XML. Nothing was rendered.');
  diagnostics.xml = 'passed'; stage = 'safety';
  const comments = parsed.createTreeWalker(parsed, NodeFilter.SHOW_COMMENT);
  const remove: Node[] = []; while (comments.nextNode()) remove.push(comments.currentNode);
  for (const comment of remove) comment.parentNode?.removeChild(comment);
  if (remove.length) diagnostics.normalization.push(`Removed ${remove.length} well-formed XML comment(s).`);
  normalized = new XMLSerializer().serializeToString(parsed);
  const root = parsed.documentElement;
  if (root.localName !== 'svg') throw new Error('Expected an SVG root.');
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length !== 4 || box.some(v => !Number.isFinite(v) || Math.abs(v) > 4096) || box[2] <= 0 || box[3] <= 0) throw new Error('SVG needs a valid viewBox with positive dimensions up to 4096.');
  const clean = document.implementation.createDocument(NS, 'svg', null);
  let nodes = 0, animations = 0;
  const ids = new Set<string>();
  const animationNodes: Element[] = [];
  function copy(node: Element, depth: number): Element {
    if (++nodes > 400 || depth > 24) throw new Error('SVG is too complex (400 nodes / 24 levels maximum).');
    const name = node.localName;
    if (!Object.hasOwn(allowed, name) || node.prefix || (node.namespaceURI && node.namespaceURI !== NS) || (name === 'svg' && node !== root)) throw new Error(`Unsupported SVG element: ${name}.`);
    const target = clean.createElementNS(NS, name);
    if (node.attributes.length > 32) throw new Error('Too many SVG attributes.');
    for (const attr of Array.from(node.attributes)) {
      const key = attr.name, value = attr.value;
      if (key === 'xmlns:xlink' && node === root && value === XLINK) continue;
      if ((key === 'xlink:href' || key === 'href') && name.startsWith('animate')) {
        if ((key === 'xlink:href' && attr.namespaceURI !== XLINK) || !/^#[A-Za-z][\w-]*$/.test(value) || node.parentElement?.getAttribute('id') !== value.slice(1)) throw new Error('Animation references must name their own parent by local #id; external, unresolved and cross-element references are unsupported. Nest the animation in its target.');
        diagnostics.normalization.push('Removed a redundant animation reference to its own parent.');
        continue;
      }
      if (!allowed[name].split(' ').includes(key)) throw new Error(`Unsupported attribute: ${name}.${key}.`);
      if (key === 'xmlns') { if (value !== NS) throw new Error('Invalid SVG namespace.'); continue; }
      if (value.length > 8000 || !/^[\w\s.,%+#;()\-]*$/.test(value) || /url\s*\(|expression\s*\(/i.test(value)) throw new Error(`Unsafe or oversized SVG value: ${key}.`);
      // Hex colors, names, IDs and font strings are NOT coordinate data.
      const animationNumber = ['from','to','values'].includes(key) && name.startsWith('animate') && !['fill','stroke'].includes(node.getAttribute('attributeName') ?? '');
      if (numericFields.has(key) || animationNumber) {
        const numbers = value.match(numericPattern) ?? [];
        if (numbers.length > 2000 || numbers.some(n => !Number.isFinite(+n) || Math.abs(+n) > 100000)) throw new Error(`SVG numeric complexity limit exceeded in ${name}.${key}.`);
        if (key === 'd' && value.replace(numericPattern, '').replace(/[MmZzLlHhVvCcSsQqTtAa\s,]/g, '')) throw new Error('Invalid path commands or numeric syntax.');
      }
      if (key === 'id') { if (!/^[A-Za-z][\w-]*$/.test(value) || ids.has(value)) throw new Error('Invalid or duplicate SVG ID.'); ids.add(value); }
      target.setAttribute(key, value);
    }
    if (name.startsWith('animate')) animationNodes.push(node);
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) target.appendChild(copy(child as Element, depth + 1));
      else if (child.nodeType === 3 && child.textContent?.trim()) {
        if (!['text','tspan','title','desc'].includes(name) || child.textContent.length > 1000) throw new Error('Unexpected SVG text content.');
        target.appendChild(clean.createTextNode(child.textContent));
      } else if (child.nodeType !== 3) throw new Error('Unsupported XML node.');
    }
    return target;
  }
  const result = copy(root, 0);
  diagnostics.safety = 'passed'; stage = 'animation';
  for (const node of animationNodes) {
    const name = node.localName;
    if (name.startsWith('animate')) {
      if (++animations > 32 || !node.parentElement || !['g','path','rect','circle','ellipse','line','polygon','polyline','text','tspan'].includes(node.parentElement.localName)) throw new Error('Invalid animation target or too many animations.');
      const attribute = node.getAttribute('attributeName');
      if (name === 'animateTransform' ? attribute !== 'transform' || !['translate','rotate','scale','skewX','skewY'].includes(node.getAttribute('type') ?? '') : !animated.has(attribute ?? '')) throw new Error('Unsupported animated attribute.');
      const dur = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(node.getAttribute('dur') ?? '');
      if (!dur || +dur[1] / (dur[2] === 'ms' ? 1000 : 1) < .1 || +dur[1] / (dur[2] === 'ms' ? 1000 : 1) > 60) throw new Error('Animation duration must be 0.1–60 seconds.');
      if (node.hasAttribute('begin') && !/^\d+(?:\.\d+)?s$/.test(node.getAttribute('begin')!)) throw new Error('Only time-based animation starts are allowed.');
      if (node.hasAttribute('repeatCount') && !/^(?:indefinite|[1-9]\d?)$/.test(node.getAttribute('repeatCount')!)) throw new Error('Invalid repeat count.');
      if ((node.getAttribute('values') ?? '').split(';').length > 128) throw new Error('Too many animation values.');
    }

    if (!node.hasAttribute('values') && !node.hasAttribute('to')) throw new Error('Animation needs values or a destination.');
    if (node.getAttribute('fill') && !['freeze','remove'].includes(node.getAttribute('fill')!)) throw new Error('Animation fill must be freeze or remove.');
    const times = node.getAttribute('keyTimes')?.split(';').map(Number);
    if (times && (times.length < 2 || times[0] !== 0 || times.at(-1) !== 1 || times.some((v,i)=>!Number.isFinite(v)||v<0||v>1||(i>0&&v<times[i-1])) || times.length !== node.getAttribute('values')?.split(';').length)) throw new Error('Animation keyTimes must match values and increase from 0 to 1.');
  }
  diagnostics.animation = animations ? 'passed: supported SMIL structure; visual targeting requires review' : 'not present';
  result.setAttribute('width', '100%'); result.setAttribute('height', '100%');
  return { svg: new XMLSerializer().serializeToString(result), normalized, diagnostics, nodes, animations };
  } catch (error) {
    diagnostics[stage] = 'rejected';
    throw new SvgValidationError(error instanceof Error ? error.message : 'Invalid SVG.', diagnostics, normalized);
  }
}

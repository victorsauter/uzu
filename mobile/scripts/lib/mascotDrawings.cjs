// Reads the five mascot drawings of assets/brand/ (charter 4.21) and turns them into plain data that
// `src/components/Mascot.tsx` draws with react-native-svg. Shared by `scripts/generate-mascot.mjs`
// (writes `src/components/mascotDrawings.ts`) and by the test that checks the two do not drift.
//
// The drawings are small and regular (elements, attributes, comments, no text), so a tag reader is
// enough. Anything it does not know (an element, a colour) throws: the drawing is never approximated.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const EXPRESSIONS = ['neutral', 'happy', 'wink', 'curious', 'asleep'];

/** Colours of the drawings, by the name of `mascotColors` in `src/theme/tokens.ts`. */
const COLOURS = {
  '#9C5626': 'fawn',
  '#5C3A1C': 'brown',
  '#FFFDF9': 'cream',
  '#1F1A17': 'black',
  '#14100D': 'ink',
  '#D9705F': 'tongue',
};

const ELEMENTS = ['defs', 'clipPath', 'g', 'path', 'polygon', 'rect', 'ellipse', 'circle'];
const COLOUR_ATTRIBUTES = ['fill', 'stroke'];

/** `stroke-width` becomes `strokeWidth`, as react-native-svg names its props. */
function camelCase(name) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function parseAttributes(source) {
  const attributes = {};
  for (const [, name, value] of source.matchAll(/([A-Za-z][\w:-]*)\s*=\s*"([^"]*)"/g)) {
    if (name === 'xmlns') continue;
    let resolved = value;
    if (COLOUR_ATTRIBUTES.includes(name) && value.startsWith('#')) {
      resolved = COLOURS[value.toUpperCase()];
      if (!resolved) throw new Error(`mascot: colour ${value} is not in the mascot palette`);
    }
    attributes[camelCase(name)] = resolved;
  }
  return attributes;
}

/** The elements of one drawing file: `{ viewBox, nodes }`, each node `{ tag, props, children }`. */
function parseDrawing(svg) {
  const source = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?xml[\s\S]*?\?>/g, '');
  const root = { tag: 'svg', props: {}, children: [] };
  const stack = [root];
  for (const [, closing, tag, rest, selfClosing] of source.matchAll(
    /<(\/?)([A-Za-z]+)((?:[^>"]|"[^"]*")*?)(\/?)>/g,
  )) {
    if (closing) {
      stack.pop();
      continue;
    }
    if (tag === 'svg') {
      root.props = parseAttributes(rest);
      continue;
    }
    if (!ELEMENTS.includes(tag)) throw new Error(`mascot: element <${tag}> is not handled`);
    const node = { tag, props: parseAttributes(rest), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  const { viewBox } = root.props;
  if (!viewBox) throw new Error('mascot: the drawing has no viewBox');
  return { viewBox, nodes: root.children };
}

/** Every expression: `{ viewBox, expressions: { neutral: nodes, ... } }`. */
function readDrawings(brandDir) {
  const expressions = {};
  let viewBox;
  for (const name of EXPRESSIONS) {
    const drawing = parseDrawing(readFileSync(join(brandDir, `mascot-${name}.svg`), 'utf8'));
    if (viewBox && drawing.viewBox !== viewBox) {
      throw new Error(`mascot: ${name} has another viewBox than the others`);
    }
    viewBox = drawing.viewBox;
    expressions[name] = drawing.nodes;
  }
  return { viewBox, expressions };
}

module.exports = { EXPRESSIONS, COLOURS, parseDrawing, readDrawings };

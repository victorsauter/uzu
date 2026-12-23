/** Narrow no-break space: before « ? », « ! » and « ; ». */
const NARROW_NO_BREAK_SPACE = '\u202F';
/** No-break space: before « : » and inside « guillemets ». */
const NO_BREAK_SPACE = '\u00A0';

/**
 * French punctuation never starts a line: the ordinary space before `? ! ; : »` and after `«`
 * becomes a no-break one. Only a space that is already there changes, so `12:30`, `https://` and
 * `{name}` placeholders are left alone. A colon counts only at the end of a word (followed by a
 * space or nothing): ` :id` is not punctuation.
 */
export function frenchSpaces(text: string): string {
  return text
    .replace(/ (?=[?!;])/g, NARROW_NO_BREAK_SPACE)
    .replace(/ (?=»|:(?:\s|$))/g, NO_BREAK_SPACE)
    .replace(/« /g, `«${NO_BREAK_SPACE}`);
}

/**
 * The same table with `frenchSpaces` applied to every text, however deep: objects, lists, and the
 * result of functions. Keys and other values are untouched.
 */
export function withFrenchSpaces<T>(node: T): T {
  return transform(node) as T;
}

function transform(node: unknown): unknown {
  if (typeof node === 'string') return frenchSpaces(node);
  if (typeof node === 'function') {
    return (...args: unknown[]) => transform(node(...args));
  }
  if (Array.isArray(node)) return node.map(transform);
  if (typeof node === 'object' && node !== null) {
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, transform(value)]));
  }
  return node;
}

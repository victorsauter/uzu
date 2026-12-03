/**
 * Reads the expiry date of a provisioning profile (`embedded.mobileprovision`):
 * a signed binary container that holds a property list in clear text. Only that
 * one date is extracted; the rest of the file (which identifies devices and the
 * developer) is never decoded, kept, logged or shown.
 */
const KEY = '<key>ExpirationDate</key>';

/** Room for what follows the key: the line break, the indentation and the `<date>` element. */
const VALUE_LENGTH = 100;

const VALUE = /^\s*<date>\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?Z\s*<\/date>/;

/** Position of an ASCII text in raw bytes, or -1. The file is never decoded as a whole. */
function indexOfAscii(bytes: Uint8Array, text: string): number {
  const last = bytes.length - text.length;
  for (let start = 0; start <= last; start += 1) {
    let at = 0;
    while (at < text.length && bytes[start + at] === text.charCodeAt(at)) at += 1;
    if (at === text.length) return start;
  }
  return -1;
}

/** The expiry instant, or `null` when the key is missing or its value is not a real date. */
export function parseProvisionExpiry(bytes: Uint8Array): Date | null {
  const key = indexOfAscii(bytes, KEY);
  if (key < 0) return null;
  const start = key + KEY.length;
  const following = String.fromCharCode(...Array.from(bytes.subarray(start, start + VALUE_LENGTH)));
  const written = VALUE.exec(following)?.[1];
  if (!written) return null;
  const date = new Date(`${written}Z`);
  // Some engines roll an impossible date over (30 February): only a date read back as written counts.
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(written)) return null;
  return date;
}

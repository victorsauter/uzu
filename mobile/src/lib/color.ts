/**
 * The colour `color` (`#rgb`, `#rrggbb` or `#rrggbbaa`) at the given opacity, as `#rrggbbaa`
 * (an existing alpha is multiplied). Any other format is returned unchanged.
 */
export function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color);
  if (!match) return color;
  let hex = match[1]!;
  if (hex.length === 3) {
    hex = [...hex].map((digit) => digit + digit).join('');
  }
  const existing = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
  const value = Math.round(Math.min(1, Math.max(0, alpha * existing)) * 255);
  return `#${hex.slice(0, 6)}${value.toString(16).padStart(2, '0')}`;
}

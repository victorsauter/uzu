import { darkColors, lightColors, type ColorTokens } from '../tokens';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Foreground/background pairs actually used for text, with WCAG AA thresholds. */
const pairs: [keyof ColorTokens, keyof ColorTokens, number][] = [
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surfaceMuted', 4.5],
  ['text', 'primarySoft', 4.5], // title of a selected card
  ['textMuted', 'background', 4.5],
  ['textMuted', 'surface', 4.5],
  ['textMuted', 'surfaceMuted', 4.5], // neutral badges
  ['textMuted', 'primarySoft', 4.5], // description of a selected card
  ['primary', 'surface', 4.5], // links, secondary buttons
  ['primary', 'background', 4.5],
  ['primary', 'primarySoft', 4.5], // selected chip, « 3/4 chiens »
  ['onPrimary', 'primary', 4.5], // main buttons, active filter, « + »
  ['onPro', 'pro', 4.5], // « Pro » badge
  ['pro', 'surface', 3], // edge of a professional walk's card, its pin
  ['pro', 'background', 3],
  ['onDanger', 'danger', 4.5],
  ['danger', 'surface', 4.5],
  ['danger', 'background', 4.5],
  ['danger', 'dangerSoft', 4.5],
  ['warning', 'surfaceMuted', 4.5],
  ['warning', 'surface', 4.5],
  ['info', 'infoSoft', 4.5],
  ['success', 'surface', 4.5],
  ['success', 'background', 4.5],
  // Map markers by kind (ADR 0054): the glyph on its mark, the mark on the light or dark ground.
  ['onPinCarer', 'pinCarer', 4.5],
  ['onPinBusiness', 'pinBusiness', 4.5],
  ['onPinClub', 'pinClub', 4.5],
  ['onPinRequest', 'pinRequest', 4.5],
  ['pinCarer', 'surface', 3],
  ['pinCarer', 'background', 3],
  ['pinBusiness', 'surface', 3],
  ['pinBusiness', 'background', 3],
  ['pinClub', 'surface', 3],
  ['pinClub', 'background', 3],
  ['pinRequest', 'surface', 3],
  ['pinRequest', 'background', 3],
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s colors', (_name, colors) => {
  it.each(pairs)('%s on %s reaches %p:1', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });

  it('gives each kind of map marker its own colour, besides its own glyph (ADR 0054)', () => {
    const marks = [
      colors.primary,
      colors.pro,
      colors.pinCarer,
      colors.pinBusiness,
      colors.pinClub,
      colors.pinRequest,
    ];
    expect(new Set(marks).size).toBe(marks.length);
  });
});

import { withAlpha } from '../color';

describe('withAlpha', () => {
  it('adds an alpha channel to a six-digit colour', () => {
    expect(withAlpha('#1F1A17', 0.5)).toBe('#1F1A1780');
    expect(withAlpha('#1F1A17', 0.12)).toBe('#1F1A171f');
  });

  it('expands a three-digit colour', () => {
    expect(withAlpha('#fff', 1)).toBe('#ffffffff');
  });

  it('multiplies an alpha the colour already has', () => {
    expect(withAlpha('#00000080', 0.5)).toBe('#00000040');
  });

  it('keeps the alpha inside its range', () => {
    expect(withAlpha('#000000', 2)).toBe('#000000ff');
    expect(withAlpha('#000000', -1)).toBe('#00000000');
  });

  it('returns a colour in another format unchanged', () => {
    expect(withAlpha('transparent', 0.5)).toBe('transparent');
  });
});

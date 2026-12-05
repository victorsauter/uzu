import { clampOffset, clampScale, fittedSize, offsetAround, offsetLimit } from '../photoZoom';

describe('photoZoom', () => {
  it('fits a landscape photo to the width and a portrait one to the height', () => {
    const box = { width: 400, height: 800 };
    expect(fittedSize(box, { width: 2000, height: 1000 })).toEqual({ width: 400, height: 200 });
    expect(fittedSize(box, { width: 1000, height: 4000 })).toEqual({ width: 200, height: 800 });
  });

  it('allows no move while the photo is smaller than the box, and then only up to its edge', () => {
    expect(offsetLimit(1, 400, 400)).toBe(0);
    expect(offsetLimit(1, 800, 200)).toBe(0);
    // A 200 high photo at 4x is 800 high in a box of 400: it may move 200 either way.
    expect(offsetLimit(4, 400, 200)).toBe(200);
    expect(clampOffset(500, 200)).toBe(200);
    expect(clampOffset(-500, 200)).toBe(-200);
    expect(clampOffset(50, 200)).toBe(50);
    expect(clampOffset(50, 0)).toBe(0);
  });

  it('keeps the point under the fingers in place while the scale changes', () => {
    // At the centre nothing moves; at the right edge the photo slides left as it grows.
    expect(offsetAround(0, 0, 1, 2)).toBe(0);
    expect(offsetAround(100, 0, 1, 2)).toBe(-100);
    // Going back to 1 from 2, after that move, brings the offset back to 0.
    expect(offsetAround(100, -100, 2, 1)).toBe(0);
  });

  it('keeps the scale between the fitted photo and the maximum', () => {
    expect(clampScale(0.5, 4)).toBe(1);
    expect(clampScale(2, 4)).toBe(2);
    expect(clampScale(9, 4)).toBe(4);
  });
});

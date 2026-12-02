import { AGENDA_SOON_WINDOW_MS, startsWithin24Hours } from '../agendaSoon';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const at = (offsetMs: number, status = 'Scheduled') => ({
  startsAt: new Date(NOW.getTime() + offsetMs).toISOString(),
  status,
});

describe('startsWithin24Hours', () => {
  it('is false with nothing to come', () => {
    expect(startsWithin24Hours([], NOW)).toBe(false);
  });

  it('is true for an outing starting in an hour', () => {
    expect(startsWithin24Hours([at(HOUR)], NOW)).toBe(true);
  });

  it('is true just under 24 hours away', () => {
    expect(startsWithin24Hours([at(AGENDA_SOON_WINDOW_MS - 1_000)], NOW)).toBe(true);
  });

  it('is true exactly 24 hours away', () => {
    expect(startsWithin24Hours([at(AGENDA_SOON_WINDOW_MS)], NOW)).toBe(true);
  });

  it('is false just over 24 hours away', () => {
    expect(startsWithin24Hours([at(AGENDA_SOON_WINDOW_MS + 1_000)], NOW)).toBe(false);
  });

  it('is false for an outing that has already started', () => {
    expect(startsWithin24Hours([at(-HOUR)], NOW)).toBe(false);
    expect(startsWithin24Hours([at(0)], NOW)).toBe(false);
  });

  it('is false for a cancelled outing, even a close one', () => {
    expect(startsWithin24Hours([at(HOUR, 'Cancelled')], NOW)).toBe(false);
  });

  it('looks at every outing: one close one is enough, among far, past and cancelled ones', () => {
    expect(
      startsWithin24Hours(
        [at(-3 * HOUR), at(48 * HOUR), at(2 * HOUR, 'Cancelled'), at(5 * HOUR)],
        NOW,
      ),
    ).toBe(true);
  });

  it('uses the current time when none is given', () => {
    const soon = { startsAt: new Date(Date.now() + HOUR).toISOString(), status: 'Scheduled' };
    expect(startsWithin24Hours([soon])).toBe(true);
  });
});

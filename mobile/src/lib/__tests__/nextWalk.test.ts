import { nextWalk, type NextWalkCandidate } from '../nextWalk';

// Jest runs in TZ=Europe/Paris (jest.global-setup.js).
const now = new Date(2026, 11, 7, 9, 0); // lundi 7 décembre 2026, 09:00

const walk = (id: string, start: Date, overrides: Partial<NextWalkCandidate> = {}) => ({
  id,
  startsAt: start.toISOString(),
  durationMinutes: 90,
  status: 'Scheduled' as const,
  myRegistrations: [{ id: `r-${id}`, dogId: null, status: 'Accepted' as const }],
  ...overrides,
});

describe('the next walk of the Discussions tab', () => {
  it('is the nearest walk, whether I organise it or I am accepted on it', () => {
    const organized = [walk('organized', new Date(2026, 11, 12, 10, 0), { myRegistrations: [] })];
    const joined = [
      walk('late', new Date(2026, 11, 20, 10, 0)),
      walk('soon', new Date(2026, 11, 10, 18, 30)),
    ];
    expect(nextWalk(organized, joined, now)?.id).toBe('soon');
    expect(nextWalk(organized, [joined[0]!], now)?.id).toBe('organized');
  });

  it('skips a walk I only asked for, a cancelled one, and one that already started', () => {
    const joined = [
      walk('pending', new Date(2026, 11, 8, 10, 0), {
        myRegistrations: [{ id: 'p', dogId: null, status: 'Pending' }],
      }),
      walk('declined', new Date(2026, 11, 8, 11, 0), {
        myRegistrations: [{ id: 'd', dogId: null, status: 'Declined' }],
      }),
      walk('cancelled', new Date(2026, 11, 8, 12, 0), { status: 'Cancelled' }),
      walk('started', new Date(2026, 11, 7, 8, 30)),
    ];
    expect(nextWalk([], joined, now)).toBeNull();
  });

  it('is null without any walk', () => {
    expect(nextWalk([], [], now)).toBeNull();
  });
});

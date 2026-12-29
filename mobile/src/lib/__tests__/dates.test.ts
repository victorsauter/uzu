import {
  defaultWalkStart,
  endOfDay,
  formatDay,
  formatDuration,
  formatExactMoment,
  formatFieldDate,
  formatMonthYear,
  formatNextWalkStart,
  formatRelative,
  formatSentAt,
  formatShortWalkStart,
  formatSoonDay,
  formatTime,
  formatWalkStart,
  walkEnd,
  walkTiming,
} from '../dates';

// Jest runs in TZ=Europe/Paris (jest.global-setup.js): local days and UTC days differ here,
// and the clocks change on 29 March and 25 October 2026.
const now = new Date(2026, 10, 18, 9, 0); // mercredi 18 novembre 2026, 09:00

describe('walk dates in French', () => {
  it('names today, tomorrow and yesterday', () => {
    expect(formatDay(new Date(2026, 10, 18, 18, 0), now)).toBe('Aujourd’hui');
    expect(formatDay(new Date(2026, 10, 19, 8, 0), now)).toBe('Demain');
    expect(formatDay(new Date(2026, 10, 17, 8, 0), now)).toBe('Hier');
  });

  it('writes other days in full, with the year only when it differs', () => {
    expect(formatDay(new Date(2026, 10, 21, 10, 0), now)).toBe('samedi 21 novembre');
    expect(formatDay(new Date(2027, 0, 4, 10, 0), now)).toBe('lundi 4 janvier 2027');
  });

  it('formats the time on 24 hours and the start sentence', () => {
    expect(formatTime(new Date(2026, 10, 19, 9, 5))).toBe('09:05');
    expect(formatWalkStart(new Date(2026, 10, 19, 14, 30), now)).toBe('Demain à 14:30');
  });

  it('says when something was sent inside a sentence, in lower case', () => {
    expect(formatSentAt(new Date(2026, 10, 17, 18, 42), now)).toBe('hier à 18:42');
    expect(formatSentAt(new Date(2026, 10, 18, 8, 5), now)).toBe('aujourd’hui à 08:05');
    expect(formatSentAt(new Date(2026, 10, 10, 18, 42), now)).toBe('mardi 10 novembre à 18:42');
  });

  it('reads API instants (UTC) in the device time zone', () => {
    const instant = new Date(2026, 10, 19, 14, 30).toISOString();
    expect(formatWalkStart(instant, now)).toBe('Demain à 14:30');
  });

  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(90)).toBe('1 h 30');
    expect(formatDuration(135)).toBe('2 h 15');
  });

  it('tells upcoming, started and past walks apart', () => {
    const walk = { startsAt: new Date(2026, 10, 18, 10, 0).toISOString(), durationMinutes: 60 };
    expect(walkTiming(walk, new Date(2026, 10, 18, 9, 59))).toBe('upcoming');
    expect(walkTiming(walk, new Date(2026, 10, 18, 10, 30))).toBe('started');
    expect(walkTiming(walk, new Date(2026, 10, 18, 11, 1))).toBe('past');
  });

  it('gives the end of the day and the default start of a new walk', () => {
    expect(endOfDay(now)).toEqual(new Date(2026, 10, 18, 23, 59, 59, 999));
    expect(defaultWalkStart(now)).toEqual(new Date(2026, 10, 19, 10, 0, 0, 0));
  });
});

describe('the time zone of the tests', () => {
  it('is Europe/Paris: UTC+1 in winter, UTC+2 in summer', () => {
    expect(new Date('2026-01-15T12:00:00Z').getTimezoneOffset()).toBe(-60);
    expect(new Date('2026-07-15T12:00:00Z').getTimezoneOffset()).toBe(-120);
  });

  it('reads an API instant in local time, not in UTC', () => {
    expect(formatTime('2026-11-19T08:30:00Z')).toBe('09:30');
    expect(formatTime('2026-07-19T08:30:00Z')).toBe('10:30');
  });
});

// Clocks go forward on Sunday 29 March 2026 (02:00 becomes 03:00, a 23-hour day)
// and back on Sunday 25 October 2026 (03:00 becomes 02:00, a 25-hour day).
describe('around the change to summer time (29 March 2026)', () => {
  it('shows an instant on both sides of the change in the right local time', () => {
    expect(formatTime('2026-03-29T00:59:00Z')).toBe('01:59'); // CET
    expect(formatTime('2026-03-29T01:00:00Z')).toBe('03:00'); // CEST: 02:xx never exists
    expect(formatTime('2026-03-29T01:30:00Z')).toBe('03:30');
  });

  it('keeps « Demain » and « Aujourd’hui » by calendar day, not by 24 hours', () => {
    const lateEvening = new Date(2026, 2, 28, 23, 30); // Saturday, 23:30
    expect(formatDay(new Date(2026, 2, 29, 10, 0), lateEvening)).toBe('Demain');
    expect(formatDay(new Date(2026, 2, 29, 23, 59), new Date(2026, 2, 29, 0, 30))).toBe(
      'Aujourd’hui',
    );
    // 23 hours after Saturday 23:30 is already Monday 00:30 on the wall clock: still « Demain » for Sunday.
    expect(formatDay(new Date(2026, 2, 30, 0, 30), lateEvening)).not.toBe('Demain');
  });

  it('starts a new walk the next day at 10:00 local, 08:00 UTC after the change', () => {
    const start = defaultWalkStart(new Date(2026, 2, 28, 9, 0));
    expect(start.getHours()).toBe(10);
    expect(start.toISOString()).toBe('2026-03-29T08:00:00.000Z');
  });

  it('ends the day of the change at 23:59:59.999 local, after 22 hours of UTC', () => {
    const end = endOfDay(new Date(2026, 2, 29, 6, 0));
    expect(end.getHours()).toBe(23);
    expect(end.toISOString()).toBe('2026-03-29T21:59:59.999Z');
  });

  it('counts a walk across the change in real minutes', () => {
    // 01:30 CET, one hour long: it ends at 03:30 on the wall clock.
    const walk = { startsAt: '2026-03-29T00:30:00Z', durationMinutes: 60 };
    expect(walkEnd(walk).toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(formatTime(walkEnd(walk))).toBe('03:30');
    expect(walkTiming(walk, new Date('2026-03-29T01:29:00Z'))).toBe('started');
    expect(walkTiming(walk, new Date('2026-03-29T01:30:00Z'))).toBe('past');
  });
});

describe('around the change to winter time (25 October 2026)', () => {
  it('shows both passes of the repeated hour as 02:xx', () => {
    expect(formatTime('2026-10-25T00:30:00Z')).toBe('02:30'); // CEST
    expect(formatTime('2026-10-25T01:30:00Z')).toBe('02:30'); // CET, one hour later
    expect(formatTime('2026-10-25T02:00:00Z')).toBe('03:00');
  });

  it('keeps « Hier » and « Demain » by calendar day, not by 24 hours', () => {
    expect(formatDay(new Date(2026, 9, 25, 12, 0), new Date(2026, 9, 26, 0, 30))).toBe('Hier');
    expect(formatDay(new Date(2026, 9, 26, 8, 0), new Date(2026, 9, 25, 23, 30))).toBe('Demain');
  });

  it('starts a new walk the next day at 10:00 local, 09:00 UTC after the change', () => {
    const start = defaultWalkStart(new Date(2026, 9, 24, 9, 0));
    expect(start.getHours()).toBe(10);
    expect(start.toISOString()).toBe('2026-10-25T09:00:00.000Z');
  });

  it('ends the day of the change at 23:59:59.999 local, after 25 hours', () => {
    const end = endOfDay(new Date(2026, 9, 25, 6, 0));
    expect(end.getHours()).toBe(23);
    expect(end.toISOString()).toBe('2026-10-25T22:59:59.999Z');
  });

  it('counts a walk across the change in real minutes', () => {
    // 01:30 CEST (23:30Z the day before), two hours long: ends at 02:30 CET, 3 hours of wall clock.
    const walk = { startsAt: '2026-10-24T23:30:00Z', durationMinutes: 120 };
    expect(walkEnd(walk).toISOString()).toBe('2026-10-25T01:30:00.000Z');
    expect(formatTime(walkEnd(walk))).toBe('02:30');
    expect(walkTiming(walk, new Date('2026-10-25T01:29:00Z'))).toBe('started');
    expect(walkTiming(walk, new Date('2026-10-25T01:30:00Z'))).toBe('past');
  });
});

describe('formatMonthYear', () => {
  it('names the month of an API calendar date, whatever the time zone', () => {
    expect(formatMonthYear('2026-11-17')).toBe('novembre 2026');
    // The first and the last day of a month stay in their month (no UTC shift).
    expect(formatMonthYear('2026-01-01')).toBe('janvier 2026');
    expect(formatMonthYear('2026-12-31')).toBe('décembre 2026');
  });

  it('gives a malformed value back instead of failing', () => {
    expect(formatMonthYear('soon')).toBe('soon');
  });
});

describe('formatRelative', () => {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const minute = 60_000;
  const hour = 60 * minute;

  it('says « À l’instant », then minutes, then hours', () => {
    expect(formatRelative(ago(20_000), now)).toBe('À l’instant');
    expect(formatRelative(ago(5 * minute), now)).toBe('Il y a 5 min');
    expect(formatRelative(ago(59 * minute), now)).toBe('Il y a 59 min');
    expect(formatRelative(ago(3 * hour), now)).toBe('Il y a 3 h');
    expect(formatRelative(ago(9 * hour), now)).toBe('Il y a 9 h');
  });

  it('counts an instant in the future as now', () => {
    expect(formatRelative(new Date(now.getTime() + 5 * minute), now)).toBe('À l’instant');
  });

  it('says « Hier » for the day before, then days within the week, then the date', () => {
    expect(formatRelative(new Date(2026, 10, 17, 8, 0), now)).toBe('Hier');
    expect(formatRelative(new Date(2026, 10, 16, 20, 0), now)).toBe('Il y a 2 jours');
    expect(formatRelative(new Date(2026, 10, 12, 20, 0), now)).toBe('Il y a 6 jours');
    expect(formatRelative(new Date(2026, 10, 11, 20, 0), now)).toBe('11 novembre');
    expect(formatRelative(new Date(2025, 11, 24, 10, 0), now)).toBe('24 décembre 2025');
  });

  it('counts calendar days across the change to winter time', () => {
    const lateOctober = new Date(2026, 9, 27, 9, 0);
    expect(formatRelative(new Date(2026, 9, 24, 12, 0), lateOctober)).toBe('Il y a 3 jours');
  });
});

describe('formatExactMoment', () => {
  it('writes the weekday, the date and the time, never « Demain »', () => {
    expect(formatExactMoment(new Date(2026, 10, 19, 11, 15), now)).toBe(
      'jeudi 19 novembre à 11 h 15',
    );
    expect(formatExactMoment(new Date(2026, 11, 7, 9, 5), now)).toBe('lundi 7 décembre à 9 h 05');
  });

  it('drops the minutes on the hour and adds the year when it differs', () => {
    expect(formatExactMoment(new Date(2026, 11, 7, 18, 0), now)).toBe('lundi 7 décembre à 18 h');
    expect(formatExactMoment(new Date(2027, 0, 4, 0, 30), now)).toBe(
      'lundi 4 janvier 2027 à 0 h 30',
    );
  });
});

describe('formatNextWalkStart', () => {
  it('writes the weekday, the day and the short month, then the time', () => {
    expect(formatNextWalkStart(new Date(2026, 11, 10, 18, 30), now)).toBe('jeudi 10 déc. · 18:30');
  });

  it('names today and tomorrow', () => {
    expect(formatNextWalkStart(new Date(2026, 10, 18, 18, 30), now)).toBe('Aujourd’hui · 18:30');
    expect(formatNextWalkStart(new Date(2026, 10, 19, 8, 5), now)).toBe('Demain · 08:05');
  });
});

describe('formatShortWalkStart', () => {
  it('names the near days and writes the others short, with the time', () => {
    expect(formatShortWalkStart(new Date(2026, 10, 18, 18, 30), now)).toBe('Aujourd’hui à 18:30');
    expect(formatShortWalkStart(new Date(2026, 10, 19, 8, 0), now)).toBe('Demain à 08:00');
    // « ven. 20 nov. », never « vendredi 20 novembre »: the compact row has one line.
    expect(formatShortWalkStart(new Date(2026, 10, 20, 11, 0), now)).toBe('ven. 20 nov. à 11:00');
  });
});

describe('formatFieldDate', () => {
  it('writes the date in full, always with its year', () => {
    expect(formatFieldDate(new Date(2026, 10, 27))).toBe('27 novembre 2026');
    expect(formatFieldDate(new Date(2019, 2, 4))).toBe('4 mars 2019');
  });
});

describe('formatSoonDay', () => {
  it('says « aujourd’hui » and « demain » in lower case', () => {
    expect(formatSoonDay(new Date(2026, 10, 18, 18, 30), now)).toBe('aujourd’hui');
    expect(formatSoonDay(new Date(2026, 10, 19, 18, 30), now)).toBe('demain');
  });

  it('says the weekday alone within the coming week', () => {
    expect(formatSoonDay(new Date(2026, 10, 19 + 1, 18, 30), now)).toBe('vendredi');
    expect(formatSoonDay(new Date(2026, 10, 24, 18, 30), now)).toBe('mardi');
  });

  it('adds the date further on, where the weekday alone would be another day', () => {
    expect(formatSoonDay(new Date(2026, 10, 26, 18, 30), now)).toBe('jeudi 26 nov.');
    expect(formatSoonDay(new Date(2026, 10, 25, 18, 30), now)).toBe('mercredi 25 nov.');
  });
});

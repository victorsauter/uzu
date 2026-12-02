import {
  birthdayCardAge,
  birthdayIn,
  computeAge,
  formatAge,
  nearBirthday,
  nextBirthday,
  parseBirthDate,
  toApiDate,
} from '../age';

const now = new Date(2026, 10, 18); // 18 November 2026

describe('birth dates', () => {
  it('parses and formats API dates without time zone shifts', () => {
    const date = parseBirthDate('2022-03-15');
    expect(date).toEqual(new Date(2022, 2, 15));
    expect(toApiDate(date!)).toBe('2022-03-15');
    expect(toApiDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('rejects invalid dates', () => {
    expect(parseBirthDate('not a date')).toBeNull();
    expect(parseBirthDate('2022-02-31')).toBeNull();
  });
});

describe('computeAge', () => {
  it.each([
    ['2022-03-15', 4, 8],
    ['2022-11-18', 4, 0],
    ['2022-11-19', 3, 11], // birthday tomorrow
    ['2026-08-18', 0, 3],
    ['2026-11-18', 0, 0],
    ['2026-10-19', 0, 0], // one day short of a month
  ])('%s → %i years %i months', (birth, years, months) => {
    expect(computeAge(parseBirthDate(birth)!, now)).toEqual({ years, months });
  });

  it('never goes negative for a future date', () => {
    expect(computeAge(new Date(2027, 0, 1), now)).toEqual({ years: 0, months: 0 });
  });
});

describe('formatAge', () => {
  it.each([
    ['2022-03-15', '4 ans'],
    ['2025-11-18', '1 an'],
    ['2026-06-10', '5 mois'],
    ['2026-11-10', 'Moins d’un mois'],
  ])('%s → %s', (birth, label) => {
    expect(formatAge(birth, now)).toBe(label);
  });

  it('is null without a valid date', () => {
    expect(formatAge(null, now)).toBeNull();
    expect(formatAge(undefined, now)).toBeNull();
    expect(formatAge('garbage', now)).toBeNull();
  });
});

describe('birthdays', () => {
  const day = (year: number, month: number, date: number) =>
    new Date(year, month - 1, date, 14, 30);

  it('is today, with the age the dog reaches', () => {
    expect(nextBirthday('2022-11-18', now)).toEqual({ daysUntil: 0, turns: 4 });
  });

  it('counts the days to the next one, over a year end too', () => {
    expect(nextBirthday('2022-11-25', now)).toEqual({ daysUntil: 7, turns: 4 });
    expect(nextBirthday('2022-11-17', now)).toEqual({ daysUntil: 364, turns: 5 });
    expect(nextBirthday('2021-01-02', day(2026, 12, 28))).toEqual({ daysUntil: 5, turns: 6 });
  });

  it('is « near » today and up to 7 days ahead, not beyond', () => {
    expect(nearBirthday('2022-11-18', now)?.daysUntil).toBe(0);
    expect(nearBirthday('2022-11-25', now)?.daysUntil).toBe(7);
    expect(nearBirthday('2022-11-26', now)).toBeNull();
    expect(nearBirthday('2022-11-17', now)).toBeNull();
  });

  it('needs a valid date and a dog that reaches at least one year', () => {
    expect(nextBirthday(null, now)).toBeNull();
    expect(nextBirthday('not a date', now)).toBeNull();
    expect(nextBirthday('2026-11-18', now)).toBeNull(); // born today: no birthday yet
    expect(nextBirthday('2026-11-20', now)).toBeNull(); // in the future
    expect(nextBirthday('2025-11-20', now)).toEqual({ daysUntil: 2, turns: 1 });
  });

  describe('born on 29 February', () => {
    it('celebrates on the 28th in a year without a 29 February', () => {
      expect(birthdayIn(new Date(2020, 1, 29), 2027)).toEqual(new Date(2027, 1, 28));
      expect(birthdayIn(new Date(2020, 1, 29), 2100)).toEqual(new Date(2100, 1, 28));
      expect(birthdayIn(new Date(2020, 1, 29), 2028)).toEqual(new Date(2028, 1, 29));
      expect(birthdayIn(new Date(2020, 1, 29), 2000)).toEqual(new Date(2000, 1, 29));
    });

    it('is today on the 28th of a non-leap year, tomorrow on the 27th', () => {
      expect(nextBirthday('2020-02-29', day(2027, 2, 28))).toEqual({ daysUntil: 0, turns: 7 });
      expect(nextBirthday('2020-02-29', day(2027, 2, 27))).toEqual({ daysUntil: 1, turns: 7 });
    });

    it('is no longer today on 1 March of a non-leap year: the next one is a year ahead', () => {
      expect(nextBirthday('2020-02-29', day(2027, 3, 1))).toEqual({ daysUntil: 365, turns: 8 });
    });

    it('keeps the 29th in a leap year', () => {
      expect(nextBirthday('2020-02-29', day(2028, 2, 28))).toEqual({ daysUntil: 1, turns: 8 });
      expect(nextBirthday('2020-02-29', day(2028, 2, 29))).toEqual({ daysUntil: 0, turns: 8 });
    });
  });
});

describe('birthdayCardAge', () => {
  // Midnight, Paris time, of 18 November 2026 (UTC+1): the previous evening in UTC.
  const occurredAt = '2026-11-17T23:00:00Z';

  it('gives the age a dog turns on the day of the card', () => {
    expect(birthdayCardAge('2022-11-18', occurredAt)).toBe(4);
    expect(birthdayCardAge('2025-11-18', occurredAt)).toBe(1);
  });

  it('gives nothing when it is not the dog birthday, or the dog is under a year old', () => {
    expect(birthdayCardAge('2022-11-19', occurredAt)).toBeNull();
    expect(birthdayCardAge('2026-11-18', occurredAt)).toBeNull();
  });

  it('gives nothing without a valid birth date or card date', () => {
    expect(birthdayCardAge(null, occurredAt)).toBeNull();
    expect(birthdayCardAge('2022-11-18', 'not a date')).toBeNull();
  });

  it('celebrates a 29 February dog on the 28th of a non-leap year', () => {
    expect(birthdayCardAge('2020-02-29', '2027-02-27T23:00:00Z')).toBe(7);
  });
});

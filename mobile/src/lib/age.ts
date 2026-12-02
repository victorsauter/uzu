import { format, plural, t } from '@/strings';

/** Parses an API `birthDate` (`AAAA-MM-JJ`) as a local calendar date; `null` when invalid. */
export function parseBirthDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

/** `AAAA-MM-JJ` of a local date, as the API expects. */
export function toApiDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whole years and remaining whole months between a birth date and `now`. */
export function computeAge(birth: Date, now: Date = new Date()): { years: number; months: number } {
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (now.getDate() < birth.getDate()) months -= 1;
  months = Math.max(0, months);
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** « 3 ans », « 1 an », « 8 mois », « Moins d’un mois »; `null` when there is no valid date. */
export function formatAge(
  birthDate: string | null | undefined,
  now: Date = new Date(),
): string | null {
  const birth = birthDate ? parseBirthDate(birthDate) : null;
  if (!birth) return null;
  const { years, months } = computeAge(birth, now);
  if (years >= 1) {
    return plural(t.dog.ageYears, years);
  }
  if (months >= 1) return format(t.dog.ageMonths, { count: months });
  return t.dog.ageNewborn;
}

/** « Near » for the dog page: a birthday today or within this many days (« this week »). */
export const BIRTHDAY_NEAR_DAYS = 7;

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * The day a birthday is celebrated in `year`: the birth date's day and month, except for a dog
 * born on 29 February, which celebrates on the 28th in the years that have no 29 February
 * (the same rule as the `DogBirthday` feed item of the specification).
 */
export function birthdayIn(birth: Date, year: number): Date {
  const feb29 = birth.getMonth() === 1 && birth.getDate() === 29;
  const day = feb29 && !isLeapYear(year) ? 28 : birth.getDate();
  return new Date(year, birth.getMonth(), day);
}

export interface BirthdayInfo {
  /** Whole days from today to the next birthday: 0 when it is today. */
  daysUntil: number;
  /** The age the dog reaches on that birthday, in years. */
  turns: number;
}

/**
 * The next birthday (today included) of a birth date such as the API's `AAAA-MM-JJ`; `null`
 * when there is no valid date, when it is in the future, or when the dog is not a year old yet
 * (a birthday needs at least one year).
 */
export function nextBirthday(
  birthDate: string | null | undefined,
  now: Date = new Date(),
): BirthdayInfo | null {
  const birth = birthDate ? parseBirthDate(birthDate) : null;
  if (!birth) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let year = today.getFullYear();
  let next = birthdayIn(birth, year);
  if (next < today) {
    year += 1;
    next = birthdayIn(birth, year);
  }
  const turns = year - birth.getFullYear();
  if (turns < 1) return null;
  // Rounded: a daylight saving change makes a day 23 or 25 hours long.
  const daysUntil = Math.round((next.getTime() - today.getTime()) / 86_400_000);
  return { daysUntil, turns };
}

/** The birthday to highlight on the dog page: today or within `BIRTHDAY_NEAR_DAYS` days. */
export function nearBirthday(
  birthDate: string | null | undefined,
  now: Date = new Date(),
): BirthdayInfo | null {
  const info = nextBirthday(birthDate, now);
  return info && info.daysUntil <= BIRTHDAY_NEAR_DAYS ? info : null;
}

/**
 * The age a dog turns on its `DogBirthday` card of the feed, from its birth date and the card's
 * `occurredAt` (midnight, Paris time, of the day). The day is read at noon so that a device in any
 * time zone sees the same calendar date as Paris; `null` when the birth date is unknown or when
 * the card's day is not the dog's birthday (a dog under a year old never has one).
 */
export function birthdayCardAge(
  birthDate: string | null | undefined,
  occurredAt: string,
): number | null {
  const day = new Date(Date.parse(occurredAt) + 12 * 3_600_000);
  if (Number.isNaN(day.getTime())) return null;
  const info = nextBirthday(birthDate, day);
  return info && info.daysUntil === 0 ? info.turns : null;
}

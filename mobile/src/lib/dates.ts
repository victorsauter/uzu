import { format, plural, t } from '@/strings';

/**
 * Dates and times of walks, in French and in the device's time zone (the API
 * sends UTC instants; `Intl` converts them with the device settings).
 */

/** The language of the app, for `Intl`, the upper and lower case and the date pickers. */
export const LOCALE = 'fr-FR';

const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const dayWithYearFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const shortDayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const cardDayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** « 09:30 » */
export function formatTime(date: Date | string): string {
  return timeFormat.format(new Date(date));
}

/**
 * « Aujourd’hui », « Demain », « samedi 22 novembre », or with the year when it
 * is not the current one (« lundi 4 janvier 2027 »).
 */
export function formatDay(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  if (sameDay(value, now)) return t.dates.today;
  if (sameDay(value, addDays(now, 1))) return t.dates.tomorrow;
  if (sameDay(value, addDays(now, -1))) return t.dates.yesterday;
  return (value.getFullYear() === now.getFullYear() ? dayFormat : dayWithYearFormat).format(value);
}

/** « Demain à 09:30 » */
export function formatWalkStart(date: Date | string, now: Date = new Date()): string {
  return format(t.walk.when, { day: formatDay(date, now), time: formatTime(date) });
}

/** « hier à 18:42 », « mardi 22 décembre à 18:42 »: when something was sent, inside a sentence. */
export function formatSentAt(date: Date | string, now: Date = new Date()): string {
  return formatWalkStart(date, now).toLocaleLowerCase(LOCALE);
}

/**
 * « jeudi 10 décembre à 18:30 »: the start of the walk in the preview block of the walk form, which
 * always says the day (never « Demain »), as the mock-ups do.
 */
export function formatLongWalkStart(date: Date | string): string {
  const value = new Date(date);
  return format(t.walk.when, { day: dayFormat.format(value), time: formatTime(value) });
}

/**
 * « jeudi 10 déc. · 18:30 », « Aujourd’hui · 18:30 », « Demain · 18:30 »: the start of the walk in
 * the « Ta prochaine balade » block of the Discussions tab.
 */
export function formatNextWalkStart(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  const day = sameDay(value, now)
    ? t.dates.today
    : sameDay(value, addDays(now, 1))
      ? t.dates.tomorrow
      : cardDayFormat.format(value);
  return format(t.dates.dayDotTime, { day, time: formatTime(value) });
}

/**
 * « Demain à 09:30 », or « ven. 11 déc. à 11:00 » for a later day: the short form of the compact
 * rows of the map's panel.
 */
export function formatShortWalkStart(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  const near = [now, addDays(now, 1), addDays(now, -1)].some((day) => sameDay(value, day));
  return format(t.walk.when, {
    day: near ? formatDay(value, now) : formatShortDay(value),
    time: formatTime(value),
  });
}

/** « jeudi 10 déc. »: the day of the « Rendez-vous » block of a walk (the time is beside it). */
export function formatMeetingDay(date: Date | string): string {
  return cardDayFormat.format(new Date(date));
}

/** « jeudi »: the day of the week alone. */
export const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'long' });

/**
 * The day of the line « Tu y es ! On se retrouve jeudi à 18:30. » (mock-ups « Balade, inscrit »), in
 * lower case: « aujourd’hui », « demain », the weekday alone within the coming week, « jeudi 10 déc. »
 * further on (the weekday alone would then be another day).
 */
export function formatSoonDay(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  if (sameDay(value, now)) return t.dates.today.toLocaleLowerCase(LOCALE);
  if (sameDay(value, addDays(now, 1))) return t.dates.tomorrow.toLocaleLowerCase(LOCALE);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const withinWeek = value >= startOfToday && value < addDays(startOfToday, 7);
  return withinWeek ? weekdayFormat.format(value) : cardDayFormat.format(value);
}

/** « sam. 22 nov. » (compact, for form buttons). */
export function formatShortDay(date: Date | string): string {
  return shortDayFormat.format(new Date(date));
}

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' });
const dateWithYearFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** « 27 novembre », with the year when it is not the current one (« 4 janvier 2027 »). */
export function formatDate(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  return (value.getFullYear() === now.getFullYear() ? dateFormat : dateWithYearFormat).format(
    value,
  );
}

/**
 * « lundi 7 décembre à 11 h 15 », « à 11 h » on the hour, with the year when it is
 * not the current one. Never « Demain »: the text may be read days later.
 */
export function formatExactMoment(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  const day = (value.getFullYear() === now.getFullYear() ? dayFormat : dayWithYearFormat).format(
    value,
  );
  const hours = value.getHours();
  const minutes = value.getMinutes();
  const time =
    minutes === 0
      ? format(t.dates.hours, { hours })
      : format(t.dates.hoursMinutes, { hours, minutes: String(minutes).padStart(2, '0') });
  return format(t.dates.dayAtTime, { day, time });
}

/** « 45 min », « 1 h », « 1 h 30 » */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return format(t.dates.minutes, { minutes: rest });
  if (rest === 0) return format(t.dates.hours, { hours });
  return format(t.dates.hoursMinutes, { hours, minutes: String(rest).padStart(2, '0') });
}

/** End of the walk (start + duration). */
export function walkEnd(walk: { startsAt: string; durationMinutes: number }): Date {
  return new Date(new Date(walk.startsAt).getTime() + walk.durationMinutes * 60_000);
}

export type WalkTiming = 'upcoming' | 'started' | 'past';

/** Where `now` stands relative to the walk: registrations only happen while `upcoming`. */
export function walkTiming(
  walk: { startsAt: string; durationMinutes: number },
  now: Date = new Date(),
): WalkTiming {
  if (now.getTime() < new Date(walk.startsAt).getTime()) return 'upcoming';
  return now.getTime() < walkEnd(walk).getTime() ? 'started' : 'past';
}

/** Last instant of the local day of `now` (for the « Aujourd’hui » filter). */
export function endOfDay(now: Date = new Date()): Date {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return end;
}

/** Default start of a new walk: tomorrow at 10:00, local time. */
export function defaultWalkStart(now: Date = new Date()): Date {
  const start = addDays(now, 1);
  start.setHours(10, 0, 0, 0);
  return start;
}

/**
 * An instant as the API wants it: ISO 8601 in UTC with its explicit `Z`
 * (`2026-11-19T09:00:00.000Z`). The API refuses a date without an offset, so
 * every date or time sent in a body or a query goes through here, never through
 * a formatter that would drop the offset (`toLocaleString`, a `YYYY-MM-DD` slice).
 */
export function toApiDateTime(date: Date): string {
  return date.toISOString();
}

/** How far ahead a walk may start: one year (`WithinYears(1)` of the API). */
export const WALK_START_MAX_YEARS = 1;

/** Latest instant a walk may start at, from `now` (the API adds one year to the server clock). */
export function latestWalkStart(now: Date = new Date()): Date {
  const latest = new Date(now);
  latest.setFullYear(latest.getFullYear() + WALK_START_MAX_YEARS);
  return latest;
}

const longDateFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' });

/** « 27 novembre 2026 »: the date a form field holds, always with its year. */
export function formatFieldDate(date: Date): string {
  return longDateFormat.format(date);
}

const monthYearFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });

/**
 * « novembre 2026 » from an API calendar date (`2026-11-17`, no time, no zone):
 * read as written, so the device's time zone cannot move it to another month.
 */
export function formatMonthYear(date: string): string {
  const [year, month] = date.split('-').map(Number);
  if (!year || !month) return date;
  return monthYearFormat.format(new Date(year, month - 1, 1));
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

type Age =
  { unit: 'now' | 'yesterday' | 'date' } | { unit: 'minutes' | 'hours' | 'days'; count: number };

/**
 * The age of an instant, in the unit it is told in: hours within the day, « yesterday », days within
 * the week, then its date. An instant in the future counts as now.
 */
function ageOf(value: Date, now: Date): Age {
  const elapsed = Math.max(0, now.getTime() - value.getTime());
  if (elapsed < MINUTE_MS) return { unit: 'now' };
  if (elapsed < HOUR_MS) return { unit: 'minutes', count: Math.floor(elapsed / MINUTE_MS) };
  if (sameDay(value, now) || elapsed < 12 * HOUR_MS) {
    return { unit: 'hours', count: Math.floor(elapsed / HOUR_MS) };
  }
  if (sameDay(value, addDays(now, -1))) return { unit: 'yesterday' };
  const days = Math.round((startOfDay(now) - startOfDay(value)) / (24 * HOUR_MS));
  return days < 7 ? { unit: 'days', count: days } : { unit: 'date' };
}

/**
 * How long ago something was published, for a souvenir or a comment: « À l’instant », « Il y a 5 min »,
 * « Il y a 3 h » within the day, « Hier », « Il y a 4 jours » within the week, then the date
 * (« 27 novembre », with the year when it is not the current one). An instant in the future counts as now.
 */
export function formatRelative(date: Date | string, now: Date = new Date()): string {
  const age = ageOf(new Date(date), now);
  switch (age.unit) {
    case 'now':
      return t.dates.justNow;
    case 'minutes':
      return format(t.dates.minutesAgo, { minutes: age.count });
    case 'hours':
      return format(t.dates.hoursAgo, { hours: age.count });
    case 'yesterday':
      return t.dates.yesterday;
    case 'days':
      return format(t.dates.daysAgo, { days: age.count });
    case 'date':
      return formatDate(date, now);
  }
}

/**
 * The same age inside a sentence, in full words, as the administration writes it: « il y a 3 heures »,
 * « hier » (« hier à 19:05 » with `time`), « il y a 4 jours », « le 9 décembre ».
 */
export function formatSince(
  date: Date | string,
  { time = false, now = new Date() }: { time?: boolean; now?: Date } = {},
): string {
  const texts = t.adminOrganizations.since;
  const age = ageOf(new Date(date), now);
  switch (age.unit) {
    case 'now':
      return texts.now;
    case 'minutes':
      return plural(texts.minutes, age.count);
    case 'hours':
      return plural(texts.hours, age.count);
    case 'yesterday':
      return time ? format(texts.yesterdayAt, { time: formatTime(date) }) : texts.yesterday;
    case 'days':
      return plural(texts.days, age.count);
    case 'date':
      return format(texts.date, { date: formatDate(date, now) });
  }
}

/** « ce matin à 08:15 », then as `formatSentAt`: « aujourd’hui à 14:20 », « hier à 18:42 ». */
export function formatRequestedAt(date: Date | string, now: Date = new Date()): string {
  const value = new Date(date);
  return sameDay(value, now) && value.getHours() < 12
    ? format(t.walk.when, { day: t.adminOrganizations.since.thisMorning, time: formatTime(value) })
    : formatSentAt(value, now);
}

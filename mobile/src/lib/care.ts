import type { CareKind, CarePlace, MyCareRole } from '@/api/enums';
import type {
  Care,
  CareRequest,
  CareRequestSummary,
  CreateCareRequest,
  Dog,
  DogSummary,
  MyWalk,
} from '@/api/types';
import { format, t } from '@/strings';

import { formatDay, formatTime, formatWalkStart, toApiDateTime } from './dates';
import { dogRights } from './dogMembers';
import type { FieldErrors } from './forms';

/**
 * Care requests on the app side (spec V2 §4.11): the form's rules, which the API checks again
 * (`care.invalid_period`, in Paris time; the app reads them in the device's time zone), the texts of
 * a period and of a status, and the dated list of the Agenda.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Limits of the API for a request (`CareRules`). */
export const careLimits = {
  dogsMin: 1,
  dogsMax: 5,
  note: 1000,
  applicationMessage: 500,
  cancelReason: 500,
  walkMaxMinutes: 180,
  walkMinMinutes: 15,
  walkStepMinutes: 15,
  walkDefaultMinutes: 60,
  dayMaxMinutes: 14 * 60,
  dayMinMinutes: 60,
  dayStepMinutes: 30,
  dayDefaultMinutes: 4 * 60,
  nightsMin: 1,
  nightsMax: 30,
  /** A request starts at most 6 months ahead. */
  startMaxMonths: 6,
  /** Each occurrence of a weekly request lasts less than 7 days. */
  repeatMaxDays: 7,
} as const;

export interface CareRequestFormValues {
  dogIds: string[];
  kind: CareKind | null;
  startsAt: Date;
  /** Length of a walk or of a day care. */
  durationMinutes: number;
  /** End of a care with nights. */
  endsAt: Date;
  repeatWeekly: boolean;
  /** Last day of the repetition (optional): the series stops after it. */
  repeatUntil: Date | null;
  place: CarePlace;
  targetUserId: string | null;
  isPublished: boolean;
  note: string;
}

export type CareRequestField =
  | 'dogIds'
  | 'kind'
  | 'startsAt'
  | 'endsAt'
  | 'durationMinutes'
  | 'repeatUntil'
  | 'audience'
  | 'note';

/** Default start: tomorrow at 10:00, local time. */
function tomorrowAt(hour: number, now: Date): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + 1);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** An empty request: tomorrow at 10:00, for the given dog and person, nothing published yet. */
export function emptyCareRequestForm(
  options: { dogIds?: string[]; targetUserId?: string | null; now?: Date } = {},
): CareRequestFormValues {
  const now = options.now ?? new Date();
  const startsAt = tomorrowAt(10, now);
  const endsAt = new Date(startsAt);
  endsAt.setDate(endsAt.getDate() + 2);
  endsAt.setHours(18, 0, 0, 0);
  return {
    dogIds: options.dogIds ?? [],
    kind: null,
    startsAt,
    durationMinutes: careLimits.walkDefaultMinutes,
    endsAt,
    repeatWeekly: false,
    repeatUntil: null,
    place: 'OwnerHome',
    targetUserId: options.targetUserId ?? null,
    isPublished: false,
    note: '',
  };
}

/** The usual length of a kind, given when the kind is chosen. */
export function defaultDurationFor(kind: CareKind): number {
  return kind === 'DayCare' ? careLimits.dayDefaultMinutes : careLimits.walkDefaultMinutes;
}

/** Start and end of the request the form describes. */
export function carePeriod(values: CareRequestFormValues): { startsAt: Date; endsAt: Date } {
  if (values.kind === 'OvernightCare') return { startsAt: values.startsAt, endsAt: values.endsAt };
  return {
    startsAt: values.startsAt,
    endsAt: new Date(values.startsAt.getTime() + values.durationMinutes * MINUTE_MS),
  };
}

const sameLocalDate = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** Local end date minus local start date, in days: the number of nights. */
export function nightsBetween(startsAt: Date, endsAt: Date): number {
  const start = Date.UTC(startsAt.getFullYear(), startsAt.getMonth(), startsAt.getDate());
  const end = Date.UTC(endsAt.getFullYear(), endsAt.getMonth(), endsAt.getDate());
  return Math.round((end - start) / DAY_MS);
}

/** Latest start the API accepts: 6 months from now. */
export function latestCareStart(now: Date = new Date()): Date {
  const latest = new Date(now);
  latest.setMonth(latest.getMonth() + careLimits.startMaxMonths);
  return latest;
}

/** Last instant of the local day of `date`: a repetition « jusqu’au 12 mars » includes that day. */
export function endOfLocalDay(date: Date): Date {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
}

/**
 * The rules of a request, by kind (spec V2 §4.11): a walk lasts 3 h at most and starts from the
 * owner's home; a day care stays within one local date, 14 h at most; a care with nights lasts
 * from 1 to 30 nights; the start is in the future, at most 6 months ahead; a weekly request lasts
 * less than 7 days; 1 to 5 dogs; targeted and/or published.
 */
export function validateCareRequest(
  values: CareRequestFormValues,
  now: Date = new Date(),
): FieldErrors<CareRequestField> {
  const errors: FieldErrors<CareRequestField> = {};
  if (values.dogIds.length < careLimits.dogsMin) errors.dogIds = t.care.dogsRequired;
  else if (values.dogIds.length > careLimits.dogsMax) errors.dogIds = t.care.dogsTooMany;
  if (!values.kind) {
    errors.kind = t.common.required;
    return errors;
  }

  const { startsAt, endsAt } = carePeriod(values);
  if (startsAt.getTime() <= now.getTime()) errors.startsAt = t.care.startInPast;
  else if (startsAt.getTime() > latestCareStart(now).getTime())
    errors.startsAt = t.care.startTooFar;

  const minutes = (endsAt.getTime() - startsAt.getTime()) / MINUTE_MS;
  switch (values.kind) {
    case 'OneOffWalk':
      if (minutes <= 0) errors.durationMinutes = t.care.endBeforeStart;
      else if (minutes > careLimits.walkMaxMinutes) errors.durationMinutes = t.care.walkTooLong;
      break;
    case 'DayCare':
      if (minutes <= 0) errors.durationMinutes = t.care.endBeforeStart;
      else if (minutes > careLimits.dayMaxMinutes) errors.durationMinutes = t.care.dayTooLong;
      else if (!sameLocalDate(startsAt, endsAt)) errors.durationMinutes = t.care.daySameDate;
      break;
    case 'OvernightCare': {
      const nights = nightsBetween(startsAt, endsAt);
      if (minutes <= 0) errors.endsAt = t.care.endBeforeStart;
      else if (nights < careLimits.nightsMin || nights > careLimits.nightsMax) {
        errors.endsAt = t.care.nightsRange;
      }
      break;
    }
  }

  if (values.repeatWeekly) {
    if (minutes >= careLimits.repeatMaxDays * 24 * 60) {
      const field = values.kind === 'OvernightCare' ? 'endsAt' : 'durationMinutes';
      errors[field] ??= t.care.repeatTooLong;
    }
    if (values.repeatUntil && endOfLocalDay(values.repeatUntil).getTime() <= startsAt.getTime()) {
      errors.repeatUntil = t.care.repeatUntilBeforeStart;
    }
  }
  if (!values.targetUserId && !values.isPublished) errors.audience = t.care.audienceRequired;
  if (values.note.trim().length > careLimits.note) {
    errors.note = format(t.common.tooLong, { max: careLimits.note });
  }
  return errors;
}

/** The body of `POST /care-requests`: a walk always starts from the owner's home. */
export function toCreateCareRequest(values: CareRequestFormValues): CreateCareRequest {
  const kind = values.kind ?? 'OneOffWalk';
  const { startsAt, endsAt } = carePeriod(values);
  return {
    kind,
    place: kind === 'OneOffWalk' ? 'OwnerHome' : values.place,
    startsAt: toApiDateTime(startsAt),
    endsAt: toApiDateTime(endsAt),
    dogIds: values.dogIds,
    repeatWeekly: values.repeatWeekly,
    repeatUntil:
      values.repeatWeekly && values.repeatUntil
        ? toApiDateTime(endOfLocalDay(values.repeatUntil))
        : null,
    note: values.note.trim(),
    targetUserId: values.targetUserId,
    isPublished: values.isPublished,
  };
}

const weekdayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });

/** « Tous les jeudis »: the weekly repeat, named after the day of the start. */
export function repeatLabel(startsAt: Date): string {
  return format(t.care.repeat, { day: weekdayFormat.format(startsAt).toLocaleLowerCase('fr-FR') });
}

// ---- Texts of a request or a care

/**
 * « Demain, 09:00 → 12:00 » within one day, « Samedi 6 décembre à 10:00 → Lundi 8 décembre à
 * 18:00 » across days.
 */
export function formatCarePeriod(
  startsAt: string | Date,
  endsAt: string | Date,
  now: Date = new Date(),
): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (sameLocalDate(start, end)) {
    return format(t.care.periodSameDay, {
      day: formatDay(start, now),
      start: formatTime(start),
      end: formatTime(end),
    });
  }
  return format(t.care.period, {
    start: formatWalkStart(start, now),
    end: formatWalkStart(end, now),
  });
}

/** « À venir », « En cours » (`Scheduled` and started), « Terminée », « Annulée ». */
export function careStatusLabel(
  care: Pick<Care, 'status' | 'startsAt'>,
  now: Date = new Date(),
): string {
  switch (care.status) {
    case 'Scheduled':
      return new Date(care.startsAt).getTime() <= now.getTime()
        ? t.care.statusOngoing
        : t.care.statusUpcoming;
    case 'Completed':
      return t.enums.CareStatus.Completed;
    default:
      return t.enums.CareStatus.Cancelled;
  }
}

/** True when one of the dogs is of category 1 or 2: leash and muzzle are compulsory (task 43). */
export function hasLegalCategoryDog(dogs: readonly Pick<DogSummary, 'legalCategory'>[]): boolean {
  return dogs.some((dog) => dog.legalCategory !== 'None');
}

/** The names of the dogs of a request: « Biscotte », « Biscotte et Pixel ». */
export function dogNames(dogs: readonly Pick<DogSummary, 'name'>[]): string {
  const names = dogs.map((dog) => dog.name);
  if (names.length <= 1) return names[0] ?? '';
  return format(t.dog.listAnd, { names: names.slice(0, -1).join(', '), last: names.at(-1)! });
}

/** « Garde à la journée · Biscotte ». */
export function careTitle(item: Pick<CareRequestSummary, 'kind' | 'dogs'>): string {
  return format(t.care.cardTitle, {
    kind: t.enums.CareKind[item.kind],
    names: dogNames(item.dogs),
  });
}

// ---- Agenda

export type AgendaEntry =
  | { type: 'walk'; key: string; at: string; walk: MyWalk }
  | { type: 'care'; key: string; at: string; care: Care; role: MyCareRole }
  | { type: 'request'; key: string; at: string; request: CareRequest; role: MyCareRole };

export interface AgendaSources {
  walks?: readonly MyWalk[];
  cares?: readonly { role: MyCareRole; items: readonly Care[] }[];
  requests?: readonly { role: MyCareRole; items: readonly CareRequest[] }[];
}

/**
 * Whether a request has its own line in the Agenda. Upcoming: an open request (mine, or one I was
 * invited to or applied to and still waiting); once a carer is chosen, its cares take over.
 * Past: a request that expired without a carer (the others left their cares behind).
 */
export function showsRequestInAgenda(
  request: CareRequest,
  role: MyCareRole,
  when: 'Upcoming' | 'Past',
): boolean {
  if (when === 'Past') return request.status === 'Expired';
  if (request.status !== 'Open') return false;
  return role === 'Owner' || request.myApplication?.status === 'Pending';
}

/**
 * Walks, cares and open requests in one dated list: soonest first for what is upcoming, most recent
 * first for the past. A walk or a care listed by two sources (organised and joined, owner and carer)
 * shows once.
 */
export function buildAgenda(sources: AgendaSources, when: 'Upcoming' | 'Past'): AgendaEntry[] {
  const entries = new Map<string, AgendaEntry>();
  for (const walk of sources.walks ?? []) {
    const key = `walk:${walk.id}`;
    if (!entries.has(key)) entries.set(key, { type: 'walk', key, at: walk.startsAt, walk });
  }
  for (const { role, items } of sources.cares ?? []) {
    for (const care of items) {
      const key = `care:${care.id}`;
      if (!entries.has(key)) entries.set(key, { type: 'care', key, at: care.startsAt, care, role });
    }
  }
  for (const { role, items } of sources.requests ?? []) {
    for (const request of items) {
      const key = `request:${request.id}`;
      if (entries.has(key) || !showsRequestInAgenda(request, role, when)) continue;
      entries.set(key, { type: 'request', key, at: request.startsAt, request, role });
    }
  }
  const direction = when === 'Upcoming' ? 1 : -1;
  return [...entries.values()].sort(
    (a, b) => direction * (new Date(a.at).getTime() - new Date(b.at).getTime()),
  );
}

export type AgendaRow =
  { type: 'day'; key: string; label: string } | { type: 'entry'; key: string; entry: AgendaEntry };

/** The entries with a header before each new local day (« Aujourd’hui », « samedi 6 décembre »). */
export function agendaRows(entries: readonly AgendaEntry[], now: Date = new Date()): AgendaRow[] {
  const rows: AgendaRow[] = [];
  let lastDay: string | null = null;
  for (const entry of entries) {
    const date = new Date(entry.at);
    const day = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    if (day !== lastDay) {
      const label = formatDay(date, now);
      rows.push({
        type: 'day',
        key: `day:${day}`,
        label: label.charAt(0).toLocaleUpperCase('fr-FR') + label.slice(1),
      });
      lastDay = day;
    }
    rows.push({ type: 'entry', key: entry.key, entry });
  }
  return rows;
}

/**
 * What I may do in a care's journal (spec V2 §4.7, §4.11): the carer and the owners of one of the
 * care's dogs link souvenirs to it (the API refuses anyone else with `care.forbidden`). An owner
 * is read from my dogs, not from `createdBy`: the creator may no longer own the dogs. A cancelled
 * care takes no new entry. `taggableDogs` are the care's dogs I may tag: all of them for the
 * carer (during the care and 24 h after, which the API checks), those I own otherwise.
 */
export function journalRights(
  care: Pick<Care, 'carer' | 'dogs' | 'status'>,
  meId: string | null | undefined,
  myDogs: readonly Pick<Dog, 'id' | 'myRole'>[],
): { iAmCarer: boolean; iAmOwner: boolean; canAdd: boolean; taggableDogs: DogSummary[] } {
  const iAmCarer = !!meId && care.carer !== null && care.carer.id === meId;
  const roles = new Map(myDogs.map((dog) => [dog.id, dog.myRole]));
  const mine = care.dogs.filter((dog) => dogRights(roles.get(dog.id)).canRequestCare);
  const iAmOwner = mine.length > 0;
  return {
    iAmCarer,
    iAmOwner,
    canAdd: care.status !== 'Cancelled' && (iAmCarer || iAmOwner),
    taggableDogs: iAmCarer
      ? care.dogs
      : care.dogs.filter((dog) => dogRights(roles.get(dog.id)).canTag),
  };
}

/**
 * The dogs I look after during a care that covers the start of a walk, the ones I may register
 * for it as their one-off carer (spec V2 §4.10, §4.11): the care is `Scheduled` and the walk starts
 * between its start and its end, both included (`DogAccess.CanRegisterAsync`). `GET /me/dogs` does
 * not list them (they are in `GET /me/cares`), so the registration panel adds them. Each dog once.
 */
export function careDogsForWalk(
  caresAsCarer: readonly Pick<Care, 'status' | 'startsAt' | 'endsAt' | 'dogs'>[],
  walkStartsAt: string,
): DogSummary[] {
  const start = Date.parse(walkStartsAt);
  const dogs = new Map<string, DogSummary>();
  for (const care of caresAsCarer) {
    if (care.status !== 'Scheduled') continue;
    if (start < Date.parse(care.startsAt) || start > Date.parse(care.endsAt)) continue;
    for (const dog of care.dogs) if (!dogs.has(dog.id)) dogs.set(dog.id, dog);
  }
  return [...dogs.values()];
}

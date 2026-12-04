import type { Care, CareRequest, MyWalk } from '@/api/types';
import { t } from '@/strings';
import { careFixture, careRequestFixture, testUser, walkResult } from '@/test/fixtures';

import {
  agendaRows,
  buildAgenda,
  careDogsForWalk,
  careStatusLabel,
  carePeriod,
  emptyCareRequestForm,
  formatCarePeriod,
  hasLegalCategoryDog,
  journalRights,
  nightsBetween,
  repeatLabel,
  showsRequestInAgenda,
  toCreateCareRequest,
  validateCareRequest,
  type CareRequestFormValues,
} from '../care';

// Wednesday 2 December 2026, noon, local time.
const NOW = new Date(2026, 11, 2, 12, 0);
const at = (day: number, hour: number, minute = 0, month = 11) =>
  new Date(2026, month, day, hour, minute);

/** A valid walk request for one dog, targeted, starting tomorrow at 10:00. */
function form(overrides: Partial<CareRequestFormValues> = {}): CareRequestFormValues {
  return {
    ...emptyCareRequestForm({ dogIds: ['dog-1'], targetUserId: 'friend-1', now: NOW }),
    kind: 'OneOffWalk',
    ...overrides,
  };
}

describe('the form rules of a care request (spec V2 §4.11)', () => {
  it('starts tomorrow at 10:00, unpublished, for the dog and the person given', () => {
    const empty = emptyCareRequestForm({ dogIds: ['d'], targetUserId: 'u', now: NOW });
    expect(empty.startsAt).toEqual(at(3, 10));
    expect(empty.kind).toBeNull();
    expect(empty.isPublished).toBe(false);
    expect(empty).toMatchObject({ dogIds: ['d'], targetUserId: 'u' });
  });

  it('accepts a valid walk', () => {
    expect(validateCareRequest(form(), NOW)).toEqual({});
  });

  it('asks for the kind first', () => {
    expect(validateCareRequest(form({ kind: null }), NOW).kind).toBe(t.common.required);
  });

  it('wants 1 to 5 dogs', () => {
    expect(validateCareRequest(form({ dogIds: [] }), NOW).dogIds).toBe(t.care.dogsRequired);
    expect(validateCareRequest(form({ dogIds: ['a', 'b', 'c', 'd', 'e', 'f'] }), NOW).dogIds).toBe(
      t.care.dogsTooMany,
    );
    expect(validateCareRequest(form({ dogIds: ['a', 'b', 'c', 'd', 'e'] }), NOW).dogIds).toBe(
      undefined,
    );
  });

  it('starts in the future, at most 6 months ahead', () => {
    expect(validateCareRequest(form({ startsAt: at(2, 11) }), NOW).startsAt).toBe(
      t.care.startInPast,
    );
    expect(validateCareRequest(form({ startsAt: at(3, 10, 0, 17) }), NOW).startsAt).toBe(
      t.care.startTooFar,
    );
    expect(validateCareRequest(form({ startsAt: at(1, 10, 0, 17) }), NOW).startsAt).toBe(undefined);
  });

  it('keeps a walk to 3 hours at most', () => {
    expect(validateCareRequest(form({ durationMinutes: 180 }), NOW)).toEqual({});
    expect(validateCareRequest(form({ durationMinutes: 195 }), NOW).durationMinutes).toBe(
      t.care.walkTooLong,
    );
  });

  it('keeps a day care within one local date, 14 hours at most', () => {
    const day = (startsAt: Date, durationMinutes: number) =>
      validateCareRequest(form({ kind: 'DayCare', startsAt, durationMinutes }), NOW)
        .durationMinutes;
    expect(day(at(3, 8), 14 * 60)).toBeUndefined();
    expect(day(at(3, 8), 14 * 60 + 30)).toBe(t.care.dayTooLong);
    // 20:00 + 5 h ends after midnight: the next local date.
    expect(day(at(3, 20), 5 * 60)).toBe(t.care.daySameDate);
  });

  it('counts the nights of a care with nights: 1 to 30', () => {
    const nights = (endsAt: Date) =>
      validateCareRequest(form({ kind: 'OvernightCare', startsAt: at(5, 18), endsAt }), NOW).endsAt;
    expect(nightsBetween(at(5, 18), at(7, 10))).toBe(2);
    expect(nights(at(6, 10))).toBeUndefined();
    expect(nights(at(5, 23))).toBe(t.care.nightsRange);
    // Month 12 is January 2027: 4 January is 30 nights after 5 December, 5 January 31.
    expect(nights(at(4, 10, 0, 12))).toBeUndefined();
    expect(nights(at(5, 10, 0, 12))).toBe(t.care.nightsRange);
    expect(nights(at(5, 10))).toBe(t.care.endBeforeStart);
  });

  it('keeps each occurrence of a weekly request under 7 days, and its end after its start', () => {
    const weekly = (endsAt: Date) =>
      validateCareRequest(
        form({ kind: 'OvernightCare', startsAt: at(5, 9), endsAt, repeatWeekly: true }),
        NOW,
      );
    expect(weekly(at(11, 18)).endsAt).toBeUndefined();
    expect(weekly(at(12, 9)).endsAt).toBe(t.care.repeatTooLong);
    // The same long care without repetition is fine.
    expect(
      validateCareRequest(
        form({ kind: 'OvernightCare', startsAt: at(5, 9), endsAt: at(12, 9) }),
        NOW,
      ),
    ).toEqual({});
    expect(
      validateCareRequest(form({ repeatWeekly: true, repeatUntil: at(2, 0) }), NOW).repeatUntil,
    ).toBe(t.care.repeatUntilBeforeStart);
    // The last day counts whole: a repetition until the day of the start is accepted.
    expect(
      validateCareRequest(form({ repeatWeekly: true, repeatUntil: at(3, 0) }), NOW).repeatUntil,
    ).toBeUndefined();
  });

  it('is targeted, published, or both', () => {
    expect(validateCareRequest(form({ targetUserId: null }), NOW).audience).toBe(
      t.care.audienceRequired,
    );
    expect(validateCareRequest(form({ targetUserId: null, isPublished: true }), NOW)).toEqual({});
  });

  it('names the weekly repeat after the day of the start', () => {
    expect(repeatLabel(at(3, 10))).toBe('Tous les jeudis');
  });

  it('builds the body of POST /care-requests: a walk always starts from my home', () => {
    const body = toCreateCareRequest(
      form({ place: 'CarerHome', durationMinutes: 90, note: '  Il tire un peu.  ' }),
    );
    expect(body).toEqual({
      kind: 'OneOffWalk',
      place: 'OwnerHome',
      startsAt: at(3, 10).toISOString(),
      endsAt: at(3, 11, 30).toISOString(),
      dogIds: ['dog-1'],
      repeatWeekly: false,
      repeatUntil: null,
      note: 'Il tire un peu.',
      targetUserId: 'friend-1',
      isPublished: false,
    });
    const weekly = toCreateCareRequest(
      form({ kind: 'DayCare', place: 'CarerHome', repeatWeekly: true, repeatUntil: at(31, 0) }),
    );
    expect(weekly.place).toBe('CarerHome');
    expect(weekly.repeatUntil).toBe(new Date(2026, 11, 31, 23, 59, 59, 999).toISOString());
    expect(carePeriod(form({ kind: 'OvernightCare', endsAt: at(6, 18) })).endsAt).toEqual(
      at(6, 18),
    );
  });
});

describe('texts of a request or a care', () => {
  it('writes a period within a day, or across days', () => {
    expect(formatCarePeriod(at(3, 9), at(3, 17), NOW)).toBe('Demain, 09:00 → 17:00');
    expect(formatCarePeriod(at(3, 18), at(5, 10), NOW)).toBe(
      'Demain à 18:00 → samedi 5 décembre à 10:00',
    );
  });

  it('labels a care « À venir », « En cours », « Terminée », « Annulée »', () => {
    const care = (overrides: Partial<Care>) => careFixture(overrides);
    expect(careStatusLabel(care({ startsAt: at(3, 9).toISOString() }), NOW)).toBe('À venir');
    expect(careStatusLabel(care({ startsAt: at(2, 9).toISOString() }), NOW)).toBe('En cours');
    expect(careStatusLabel(care({ status: 'Completed' }), NOW)).toBe('Terminée');
    expect(careStatusLabel(care({ status: 'Cancelled' }), NOW)).toBe('Annulée');
  });

  it('tells when a dog of category 1 or 2 is part of it (leash and muzzle)', () => {
    expect(hasLegalCategoryDog([{ legalCategory: 'None' }])).toBe(false);
    expect(hasLegalCategoryDog([{ legalCategory: 'None' }, { legalCategory: 'Category2' }])).toBe(
      true,
    );
  });
});

describe('the Agenda list', () => {
  const walk = (id: string, startsAt: Date): MyWalk =>
    ({ ...walkResult({ id, startsAt: startsAt.toISOString() }), myRegistrations: [] }) as MyWalk;
  const care = (id: string, startsAt: Date) =>
    careFixture({ id, startsAt: startsAt.toISOString(), endsAt: at(28, 23).toISOString() });
  const request = (id: string, startsAt: Date, overrides: Partial<CareRequest> = {}) =>
    careRequestFixture({ id, startsAt: startsAt.toISOString(), ...overrides });

  it('mixes walks, cares and open requests by date, soonest first, each once', () => {
    const entries = buildAgenda(
      {
        walks: [walk('w1', at(5, 10)), walk('w2', at(3, 10)), walk('w1', at(5, 10))],
        cares: [
          { role: 'Owner', items: [care('c1', at(4, 9))] },
          { role: 'Carer', items: [care('c1', at(4, 9)), care('c2', at(6, 9))] },
        ],
        requests: [{ role: 'Owner', items: [request('r1', at(3, 8))] }],
      },
      'Upcoming',
    );
    expect(entries.map((entry) => entry.key)).toEqual([
      'request:r1',
      'walk:w2',
      'care:c1',
      'walk:w1',
      'care:c2',
    ]);
    // The care listed by both roles keeps the first one.
    expect(entries.find((entry) => entry.key === 'care:c1')).toMatchObject({ role: 'Owner' });
  });

  it('lists the past most recent first', () => {
    const entries = buildAgenda(
      { walks: [walk('w1', at(1, 10)), walk('w2', at(28, 10, 0, 10))], cares: [] },
      'Past',
    );
    expect(entries.map((entry) => entry.key)).toEqual(['walk:w1', 'walk:w2']);
  });

  it('shows a request only while it waits for a carer, or once it expired without one', () => {
    expect(showsRequestInAgenda(request('r', at(3, 9)), 'Owner', 'Upcoming')).toBe(true);
    expect(
      showsRequestInAgenda(request('r', at(3, 9), { status: 'Confirmed' }), 'Owner', 'Upcoming'),
    ).toBe(false);
    // As a carer: only while my invitation or application waits.
    expect(showsRequestInAgenda(request('r', at(3, 9)), 'Carer', 'Upcoming')).toBe(false);
    expect(
      showsRequestInAgenda(
        request('r', at(3, 9), {
          myApplication: {
            id: 'a',
            carer: {
              id: testUser.id,
              displayName: testUser.displayName,
              photoUrl: null,
              photoThumbnailUrl: null,
              photoPlaceholder: null,
            },
            origin: 'Invited',
            message: '',
            status: 'Pending',
            createdAt: NOW.toISOString(),
            conversationId: null,
          },
        }),
        'Carer',
        'Upcoming',
      ),
    ).toBe(true);
    expect(
      showsRequestInAgenda(request('r', at(1, 9), { status: 'Expired' }), 'Owner', 'Past'),
    ).toBe(true);
    expect(
      showsRequestInAgenda(request('r', at(1, 9), { status: 'Completed' }), 'Owner', 'Past'),
    ).toBe(false);
  });

  it('puts a header before each new day', () => {
    const entries = buildAgenda(
      { walks: [walk('w1', at(3, 10)), walk('w2', at(3, 15)), walk('w3', at(5, 10))] },
      'Upcoming',
    );
    expect(
      agendaRows(entries, NOW).map((row) => (row.type === 'day' ? row.label : row.key)),
    ).toEqual(['Demain', 'walk:w1', 'walk:w2', 'Samedi 5 décembre', 'walk:w3']);
  });
});

describe('the rights on a care journal (spec V2 §4.7, §4.11)', () => {
  const stranger = {
    id: 'stranger',
    displayName: 'Hugo',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  };
  const care = careFixture({ carer: stranger });
  const dog = care.dogs[0]!;

  it('lets the carer add entries and tag every dog of the care', () => {
    const rights = journalRights(care, stranger.id, []);
    expect(rights).toMatchObject({ iAmCarer: true, iAmOwner: false, canAdd: true });
    expect(rights.taggableDogs).toEqual(care.dogs);
  });

  it('lets an owner of one of the dogs add entries, tagging the dogs they own', () => {
    for (const myRole of ['PrimaryOwner', 'CoOwner'] as const) {
      const rights = journalRights(care, testUser.id, [{ id: dog.id, myRole }]);
      expect(rights).toMatchObject({ iAmCarer: false, iAmOwner: true, canAdd: true });
      expect(rights.taggableDogs).toEqual([dog]);
    }
  });

  it('offers nothing to a regular carer of the dog who is neither the carer of this care nor an owner', () => {
    const rights = journalRights(care, testUser.id, [{ id: dog.id, myRole: 'Carer' }]);
    expect(rights.canAdd).toBe(false);
  });

  it('offers nothing to someone with no link, nor on a cancelled care', () => {
    expect(journalRights(care, 'nobody', []).canAdd).toBe(false);
    expect(journalRights(care, undefined, []).canAdd).toBe(false);
    expect(journalRights({ ...care, status: 'Cancelled' }, stranger.id, []).canAdd).toBe(false);
    expect(
      journalRights({ ...care, status: 'Cancelled' }, testUser.id, [
        { id: dog.id, myRole: 'PrimaryOwner' },
      ]).canAdd,
    ).toBe(false);
  });

  it('keeps a completed care open to entries', () => {
    expect(journalRights({ ...care, status: 'Completed' }, stranger.id, []).canAdd).toBe(true);
  });
});

describe('careDogsForWalk', () => {
  const care = (overrides: Partial<Care> = {}) =>
    careFixture({
      startsAt: at(5, 9).toISOString(),
      endsAt: at(5, 17).toISOString(),
      ...overrides,
    });

  it('offers the dogs of a scheduled care that covers the start of the walk, bounds included', () => {
    const dogs = care().dogs;
    expect(careDogsForWalk([care()], at(5, 10).toISOString())).toEqual(dogs);
    expect(careDogsForWalk([care()], at(5, 9).toISOString())).toEqual(dogs);
    expect(careDogsForWalk([care()], at(5, 17).toISOString())).toEqual(dogs);
  });

  it('offers nothing before or after the care, nor for a cancelled or completed one', () => {
    expect(careDogsForWalk([care()], at(5, 8, 59).toISOString())).toEqual([]);
    expect(careDogsForWalk([care()], at(5, 17, 1).toISOString())).toEqual([]);
    expect(careDogsForWalk([care({ status: 'Cancelled' })], at(5, 10).toISOString())).toEqual([]);
    expect(careDogsForWalk([care({ status: 'Completed' })], at(5, 10).toISOString())).toEqual([]);
  });

  it('lists each dog once when two cares cover the walk', () => {
    const dogs = careDogsForWalk([care(), care({ id: 'care-2' })], at(5, 10).toISOString());
    expect(dogs).toHaveLength(1);
  });
});

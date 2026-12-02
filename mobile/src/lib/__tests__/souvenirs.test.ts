import type { MyWalk } from '@/api/types';
import { t } from '@/strings';
import { photoFixture, walkDetail, walkResult } from '@/test/fixtures';

import {
  attendedWalks,
  canShareSouvenirFromWalk,
  draftPhotoIds,
  publishBlocker,
  type PhotoDraft,
} from '../souvenirs';

const picked = { uri: 'file:///tmp/a.jpg', name: 'a.jpg', type: 'image/jpeg' };
const draft = (status: PhotoDraft['status'], n = 1): PhotoDraft => ({
  localId: `d${n}`,
  picked,
  status,
  photo: status === 'done' ? photoFixture(n) : undefined,
});

describe('publishBlocker', () => {
  it('needs at least one photo', () => {
    expect(publishBlocker([])).toBe(t.souvenir.publishNeedsPhoto);
  });

  it('waits for the uploads, then for the failed ones to be removed or sent again', () => {
    expect(publishBlocker([draft('done'), draft('uploading', 2)])).toBe(
      t.souvenir.publishWaitUploads,
    );
    expect(publishBlocker([draft('done'), draft('failed', 2)])).toBe(t.souvenir.publishFixPhotos);
  });

  it('lets a souvenir whose photos are all uploaded through', () => {
    expect(publishBlocker([draft('done'), draft('done', 2)])).toBeNull();
  });
});

describe('draftPhotoIds', () => {
  it('lists the uploaded drafts in the order the photos are shown', () => {
    expect(draftPhotoIds([draft('done', 2), draft('failed', 3), draft('done', 1)])).toEqual([
      photoFixture(2).id,
      photoFixture(1).id,
    ]);
  });
});

describe('attendedWalks', () => {
  const walk = (overrides: Partial<MyWalk>): MyWalk => {
    const { distanceMeters: _distance, ...base } = walkResult();
    return { ...base, myRegistrations: [], ...overrides };
  };

  it('keeps the walks I organized and those where a dog of mine was accepted, newest first', () => {
    const organized = [
      walk({ id: 'old', startsAt: '2026-11-01T09:00:00Z' }),
      walk({ id: 'new', startsAt: '2026-11-10T09:00:00Z' }),
    ];
    const joined = [
      walk({
        id: 'joined',
        startsAt: '2026-11-05T09:00:00Z',
        myRegistrations: [{ id: 'r', dogId: 'd', status: 'Accepted' }],
      }),
    ];
    expect(attendedWalks(organized, joined).map((w) => w.id)).toEqual(['new', 'joined', 'old']);
  });

  it('leaves out cancelled walks and registrations that are not accepted', () => {
    const joined = [
      walk({ id: 'pending', myRegistrations: [{ id: 'r1', dogId: 'd', status: 'Pending' }] }),
      walk({ id: 'declined', myRegistrations: [{ id: 'r2', dogId: 'd', status: 'Declined' }] }),
      walk({
        id: 'cancelled-registration',
        myRegistrations: [{ id: 'r3', dogId: 'd', status: 'Cancelled' }],
      }),
    ];
    expect(attendedWalks([walk({ id: 'off', status: 'Cancelled' })], joined)).toEqual([]);
  });

  it('lists a walk once when I organized it and joined it with a dog', () => {
    const both = walk({
      id: 'both',
      myRegistrations: [{ id: 'r', dogId: 'd', status: 'Accepted' }],
    });
    expect(attendedWalks([both], [both])).toHaveLength(1);
  });

  it('copes with lists that are not loaded yet', () => {
    expect(attendedWalks(undefined, undefined)).toEqual([]);
  });
});

describe('canShareSouvenirFromWalk', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const accepted = [{ id: 'r', dogId: 'd', status: 'Accepted' as const }];
  const walk = (overrides = {}) =>
    walkDetail({
      startsAt: '2026-11-19T09:00:00Z',
      durationMinutes: 60,
      myRegistrations: accepted,
      ...overrides,
    });

  it('is true once the walk has started, for someone who took part', () => {
    expect(canShareSouvenirFromWalk(walk(), now)).toBe(true);
    expect(canShareSouvenirFromWalk(walk({ myRegistrations: [], isOrganizer: true }), now)).toBe(
      true,
    );
    // Started, not over yet: the API only asks that it has started.
    expect(canShareSouvenirFromWalk(walk({ startsAt: '2026-11-20T11:30:00Z' }), now)).toBe(true);
  });

  it('is false before the start, without having taken part, and for a cancelled walk', () => {
    expect(canShareSouvenirFromWalk(walk({ startsAt: '2026-11-21T09:00:00Z' }), now)).toBe(false);
    expect(canShareSouvenirFromWalk(walk({ myRegistrations: [] }), now)).toBe(false);
    expect(
      canShareSouvenirFromWalk(
        walk({ myRegistrations: [{ id: 'r', dogId: 'd', status: 'Pending' }] }),
        now,
      ),
    ).toBe(false);
    expect(canShareSouvenirFromWalk(walk({ status: 'Cancelled' }), now)).toBe(false);
  });
});

import { Image } from 'expo-image';

import { souvenir, photoFixture, otherUser, testDog, dogSummary } from '@/test/fixtures';

import { inboxPhotoUrls } from '../conversations';
import { feedPhotoUrls } from '../feed';
import { forgetPrefetchedPhotos, prefetchPhotos, PREFETCH_PHOTO_LIMIT } from '../photo';
import type { ConversationPage, FeedPage } from '../types';

const prefetch = jest.mocked(Image.prefetch);
const urlsOf = (call: number) => prefetch.mock.calls[call]![0] as string[];

describe('prefetchPhotos', () => {
  it('prefetches into the memory and disk cache, with absolute URLs', () => {
    prefetchPhotos(['/photos/a.jpg', 'https://cdn.test/b.jpg']);

    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(urlsOf(0)).toEqual([
      expect.stringMatching(/^https?:\/\/.+\/photos\/a\.jpg$/),
      'https://cdn.test/b.jpg',
    ]);
    expect(prefetch.mock.calls[0]![1]).toBe('memory-disk');
  });

  it('leaves out duplicates, missing photos and local files', () => {
    prefetchPhotos([
      '/photos/a.jpg',
      '/photos/a.jpg',
      null,
      undefined,
      '',
      'file:///var/mobile/picked.jpg',
      'content://media/1',
    ]);

    expect(urlsOf(0)).toHaveLength(1);
  });

  it('does not ask again for a photo it already prefetched, but takes the new ones', () => {
    prefetchPhotos(['/photos/a.jpg']);
    prefetchPhotos(['/photos/a.jpg']);
    expect(prefetch).toHaveBeenCalledTimes(1);

    prefetchPhotos(['/photos/a.jpg', '/photos/b.jpg']);
    expect(prefetch).toHaveBeenCalledTimes(2);
    expect(urlsOf(1)).toEqual([expect.stringMatching(/b\.jpg$/)]);
  });

  it('caps a batch, and the rest is taken by the next call', () => {
    const many = Array.from({ length: 45 }, (_, n) => `/photos/${n}.jpg`);

    prefetchPhotos(many);
    expect(urlsOf(0)).toHaveLength(PREFETCH_PHOTO_LIMIT);
    expect(urlsOf(0)[0]).toMatch(/\/photos\/0\.jpg$/);

    prefetchPhotos(many);
    expect(urlsOf(1)).toHaveLength(15);
    expect(urlsOf(1)[0]).toMatch(/\/photos\/30\.jpg$/);

    prefetchPhotos(['/photos/x.jpg', '/photos/y.jpg', '/photos/z.jpg'], 2);
    expect(urlsOf(2)).toHaveLength(2);
  });

  it('calls nothing when there is nothing to prefetch', () => {
    prefetchPhotos([]);
    prefetchPhotos([null]);

    expect(prefetch).not.toHaveBeenCalled();
  });

  it('never throws: a synchronous error, a rejection and a failed download are ignored', async () => {
    prefetch.mockImplementationOnce(() => {
      throw new Error('native module missing');
    });
    expect(() => prefetchPhotos(['/photos/sync.jpg'])).not.toThrow();

    prefetch.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    expect(() => prefetchPhotos(['/photos/rejected.jpg'])).not.toThrow();

    prefetch.mockImplementationOnce(async () => false);
    expect(() => prefetchPhotos(['/photos/failed.jpg'])).not.toThrow();
    await new Promise<void>((resolve) => setImmediate(resolve));
  });

  it('tries a photo again after a failure', async () => {
    prefetch.mockImplementationOnce(async () => false);
    prefetchPhotos(['/photos/a.jpg']);
    await new Promise<void>((resolve) => setImmediate(resolve));

    prefetchPhotos(['/photos/a.jpg']);

    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it('forgets what it prefetched on request', () => {
    prefetchPhotos(['/photos/a.jpg']);
    forgetPrefetchedPhotos();
    prefetchPhotos(['/photos/a.jpg']);

    expect(prefetch).toHaveBeenCalledTimes(2);
  });
});

describe('feedPhotoUrls', () => {
  it('lists the avatar and the thumbnails of a souvenir, the photo of a dog, a care request dog', () => {
    const withPhoto = { ...otherUser, photoUrl: '/photos/author.jpg' };
    const dog = { ...dogSummary(testDog), photoUrl: '/photos/dog.jpg' };
    const page = {
      next: null,
      items: [
        {
          kind: 'Souvenir',
          occurredAt: '2026-12-03T10:00:00Z',
          souvenir: souvenir({ author: withPhoto, photos: [photoFixture(1), photoFixture(2)] }),
          walk: null,
          dog: null,
          areaLabel: null,
          careRequest: null,
        },
        {
          kind: 'NewDog',
          occurredAt: '2026-12-03T09:00:00Z',
          souvenir: null,
          walk: null,
          dog,
          areaLabel: null,
          careRequest: null,
        },
        {
          kind: 'CareRequest',
          occurredAt: '2026-12-03T08:00:00Z',
          souvenir: null,
          walk: null,
          dog: null,
          areaLabel: null,
          careRequest: { dogs: [{ ...dog, photoUrl: '/photos/request-dog.jpg' }] },
        },
        // A kind this version does not know: nothing to draw, nothing to prefetch.
        { kind: 'Mystery', occurredAt: '2026-12-03T07:00:00Z', souvenir: null, dog },
      ],
    } as unknown as FeedPage;

    expect(feedPhotoUrls(page)).toEqual([
      '/photos/author.jpg',
      '/photos/thumb-1.jpg',
      '/photos/thumb-2.jpg',
      '/photos/dog.jpg',
      '/photos/request-dog.jpg',
    ]);
    expect(feedPhotoUrls(undefined)).toEqual([]);
  });
});

describe('inboxPhotoUrls', () => {
  it('lists the avatar of the other person, never one for a walk discussion', () => {
    const page = {
      next: null,
      items: [
        { kind: 'Walk', avatars: [{ ...otherUser, photoUrl: '/photos/walk-user.jpg' }] },
        { kind: 'Direct', avatars: [{ ...otherUser, photoUrl: '/photos/direct.jpg' }] },
        { kind: 'Care', avatars: [{ ...otherUser, photoUrl: null }] },
        { kind: 'Direct', avatars: [] },
      ],
    } as unknown as ConversationPage;

    expect(inboxPhotoUrls(page)).toEqual(['/photos/direct.jpg']);
    expect(inboxPhotoUrls(undefined)).toEqual([]);
  });
});

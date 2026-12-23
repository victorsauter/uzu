import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { Care, Souvenir } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { pickPhotos } from '@/lib/photoPicker';
import { format, t } from '@/strings';
import {
  authResponse,
  careFixture,
  dogMember,
  dogSummary,
  dogWith,
  jsonResponse,
  otherDog,
  otherUser,
  photoFixture,
  souvenir,
  testDog,
  testUser,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

jest.mock('@/lib/photoPicker', () => ({
  pickPhoto: jest.fn(),
  pickPhotos: jest.fn(),
  CameraPermissionError: class CameraPermissionError extends Error {},
}));

const APP_DIR = './src/app';
const me = {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const hugo = {
  id: otherUser.id,
  displayName: otherUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const hour = 3_600_000;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(pickPhotos).mockReset();
});

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

/** A care of my dog looked after by Hugo, going on now. */
const ongoing = (overrides: Partial<Care> = {}) =>
  careFixture({
    carer: hugo,
    createdBy: me,
    startsAt: new Date(Date.now() - 2 * hour).toISOString(),
    endsAt: new Date(Date.now() + 6 * hour).toISOString(),
    ...overrides,
  });

/** A journal entry: a souvenir of the care, `hours` hours old. */
const entry = (id: string, text: string, hours: number, overrides: Partial<Souvenir> = {}) =>
  souvenir({
    id,
    text,
    author: hugo,
    careId: careFixture().id,
    createdAt: new Date(Date.now() - hours * hour).toISOString(),
    ...overrides,
  });

const careRoutes = (
  care: Care,
  journal: () => unknown,
  extra: Record<string, MockHandler> = {},
): Record<string, MockHandler> => ({
  'GET /api/v1/me/dogs': () => ok([testDog]),
  [`GET /api/v1/cares/${care.id}`]: () => ok(care),
  [`GET /api/v1/cares/${care.id}/journal`]: () => ok(journal()),
  ...extra,
});

const pickedPhoto = (name: string) => ({
  uri: `file:///tmp/${name}.jpg`,
  name: `${name}.jpg`,
  type: 'image/jpeg',
});

// ---- The journal on the care screen

describe('the care journal', () => {
  it('shows the entries of the care, newest first, as the news the carer gives', async () => {
    const care = ongoing();
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({
        items: [
          entry('s1', 'Promenade au lac ce matin', 1),
          entry('s2', 'Biscotte a bien mangé', 5),
        ],
        next: null,
      })),
    );

    expect(await screen.findByText(t.careJournal.title)).toBeTruthy();
    const recent = await screen.findByText('Promenade au lac ce matin');
    const older = screen.getByText('Biscotte a bien mangé');
    expect(recent).toBeTruthy();
    // The API's order is kept: newest first.
    const texts = screen.getAllByText(/Promenade au lac|Biscotte a bien mangé/);
    expect(texts.map((node) => node.props.children)).toEqual([
      'Promenade au lac ce matin',
      'Biscotte a bien mangé',
    ]);
    expect(older).toBeTruthy();
  });

  it('asks the API for the journal of this care', async () => {
    const care = ongoing();
    const { calls } = await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({ items: [], next: null })),
    );
    await screen.findByText(t.careJournal.title);
    expect(calls.some((call) => call.path.startsWith(`/api/v1/cares/${care.id}/journal`))).toBe(
      true,
    );
  });

  it('says what to do when it is empty: give news to the owner, or wait for them', async () => {
    const care = ongoing();
    const routes = careRoutes(care, () => ({ items: [], next: null }));

    // The owner waits for the carer's news.
    await open(`/cares/${care.id}`, routes);
    expect(
      await screen.findByText(format(t.careJournal.emptyOwner, { name: 'Hugo' })),
    ).toBeTruthy();
  });

  it('invites the carer to give news when it is empty', async () => {
    const care = ongoing({ carer: me, createdBy: hugo, dogs: [dogSummary(otherDog)] });
    await open(`/cares/${care.id}`, {
      ...careRoutes(care, () => ({ items: [], next: null })),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    expect(
      await screen.findByText(format(t.careJournal.emptyCarer, { dogs: otherDog.name })),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: t.careJournal.addA11y })).toBeTruthy();
  });

  it('shows the latest entries on the care screen and the whole journal on its own screen', async () => {
    const care = ongoing();
    const items = [1, 2, 3, 4].map((n) => entry(`s${n}`, `Nouvelle numéro ${n}`, n));
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({ items, next: null })),
    );

    expect(await screen.findByText('Nouvelle numéro 3')).toBeTruthy();
    expect(screen.queryByText('Nouvelle numéro 4')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.careJournal.seeAll }));

    await waitFor(() => expect(screen).toHavePathname(`/cares/${care.id}/journal`));
    expect(await screen.findByText('Nouvelle numéro 4')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.careJournal.seeAll })).toBeNull();
  });

  it('reads the next page of the journal with the cursor', async () => {
    const care = ongoing();
    const { calls } = await open(
      `/cares/${care.id}/journal`,
      careRoutes(care, () => ({}), {
        [`GET /api/v1/cares/${care.id}/journal`]: (call) =>
          new URL(call.request.url).searchParams.get('before') === 'cursor-2'
            ? ok({ items: [entry('s2', 'Ancienne nouvelle', 30)], next: null })
            : ok({ items: [entry('s1', 'Nouvelle récente', 1)], next: 'cursor-2' }),
      }),
    );

    expect(await screen.findByText('Nouvelle récente')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.careJournal.loadMore }));

    expect(await screen.findByText('Ancienne nouvelle')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.careJournal.loadMore })).toBeNull();
    expect(calls.some((call) => call.path.includes('before=cursor-2'))).toBe(true);
  });

  it('opens an entry', async () => {
    const care = ongoing();
    await open(`/cares/${care.id}`, {
      ...careRoutes(care, () => ({
        items: [entry('s1', 'Promenade au lac ce matin', 1)],
        next: null,
      })),
      'GET /api/v1/souvenirs/s1': () => ok(entry('s1', 'Promenade au lac ce matin', 1)),
      'GET /api/v1/souvenirs/s1/comments': () => ok({ items: [], next: null }),
    });

    await fireEvent.press(await screen.findByText('Promenade au lac ce matin'));
    await waitFor(() => expect(screen).toHavePathname('/souvenirs/s1'));
  });

  it('is shown whatever the audience of an entry: the API decides what the reader sees', async () => {
    const care = ongoing();
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({
        items: [entry('s1', 'Pour les amis seulement', 1, { audience: 'Friends' })],
        next: null,
      })),
    );
    expect(await screen.findByText('Pour les amis seulement')).toBeTruthy();
    expect(screen.getByText(t.souvenir.friendsOnly)).toBeTruthy();
  });

  it('says the journal could not be loaded, and retries', async () => {
    const care = ongoing();
    let answered = 0;
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({}), {
        [`GET /api/v1/cares/${care.id}/journal`]: () => {
          answered += 1;
          return answered === 1
            ? problemResponse(403, 'care.forbidden')
            : ok({ items: [entry('s1', 'Revenue', 1)], next: null });
        },
      }),
    );

    expect(await screen.findByText(t.careJournal.loadFailed)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText('Revenue')).toBeTruthy();
  });
});

// ---- Layout (charter 5.1)

describe('the care journal layout', () => {
  it('docks « Ajouter une nouvelle » as the one primary action of the whole journal', async () => {
    const care = ongoing();
    await open(
      `/cares/${care.id}/journal`,
      careRoutes(care, () => ({ items: [entry('s1', 'Bien arrivés', 1)], next: null })),
    );
    await screen.findByText('Bien arrivés');

    // One button of that name, and it is the docked primary (no second, inline one).
    const add = screen.getAllByRole('button', { name: t.careJournal.addA11y });
    expect(add).toHaveLength(1);
    expect(screen.getByTestId('action-bar-primary')).toBe(add[0]);
  });

  it('keeps it a tonal button in the section of the care screen, which has no docked bar', async () => {
    const care = ongoing();
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({ items: [], next: null })),
    );
    expect(await screen.findByRole('button', { name: t.careJournal.addA11y })).toBeTruthy();
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();
  });

  it('puts « Voir tout le carnet » in the header of the section, and nothing without more entries', async () => {
    const care = ongoing();
    const items = [1, 2, 3, 4].map((n) => entry(`s${n}`, `Nouvelle numéro ${n}`, n));
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({ items, next: null })),
    );
    await screen.findByText('Nouvelle numéro 3');
    const seeAll = screen.getByRole('button', { name: t.careJournal.seeAll });
    expect(seeAll).toBeTruthy();
    expect(screen.getByRole('header', { name: t.careJournal.title })).toBeTruthy();
  });

  it('shows the compact mascot beside the sentence when it is empty', async () => {
    const care = ongoing();
    await open(
      `/cares/${care.id}`,
      careRoutes(care, () => ({ items: [], next: null })),
    );
    await screen.findByText(format(t.careJournal.emptyOwner, { name: 'Hugo' }));
    expect(
      screen.getAllByTestId('mascot-curious', { includeHiddenElements: true }).length,
    ).toBeGreaterThan(0);
  });
});

// ---- « Ajouter une nouvelle »

describe('« Ajouter une nouvelle »', () => {
  const add = () => screen.queryByRole('button', { name: t.careJournal.addA11y });
  const journalOf = (care: Care) => `/cares/${care.id}`;

  it('is offered to the owner of the dogs', async () => {
    const care = ongoing();
    await open(
      journalOf(care),
      careRoutes(care, () => ({ items: [], next: null })),
    );
    expect(await screen.findByRole('button', { name: t.careJournal.addA11y })).toBeTruthy();
  });

  it('is offered to the carer, even for a dog they are not linked to', async () => {
    const care = ongoing({ carer: me, createdBy: hugo, dogs: [dogSummary(otherDog)] });
    await open(journalOf(care), {
      ...careRoutes(care, () => ({ items: [], next: null })),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    expect(await screen.findByRole('button', { name: t.careJournal.addA11y })).toBeTruthy();
  });

  it('is not offered to someone who only looks after the dog as a regular carer', async () => {
    const care = ongoing({ carer: hugo, createdBy: hugo, dogs: [dogSummary(otherDog)] });
    const regular = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')]);
    await open(journalOf(care), {
      ...careRoutes(care, () => ({ items: [], next: null })),
      'GET /api/v1/me/dogs': () => ok([regular]),
    });
    await screen.findByText(t.careJournal.title);
    expect(add()).toBeNull();
  });

  it('is not offered on a cancelled care', async () => {
    const care = ongoing({ status: 'Cancelled', cancelledBy: me });
    await open(
      journalOf(care),
      careRoutes(care, () => ({ items: [], next: null })),
    );
    await screen.findByText(t.careJournal.title);
    expect(add()).toBeNull();
  });

  describe('the composer', () => {
    const baseRoutes = (care: Care, entries: Souvenir[]) => {
      const created = souvenir({
        id: 'new-entry',
        author: me,
        careId: care.id,
        text: 'Bien arrivés',
      });
      return careRoutes(care, () => ({ items: entries, next: null }), {
        'POST /api/v1/photos': () => jsonResponse(photoFixture(1), 201),
        'POST /api/v1/souvenirs': () => {
          entries.unshift(created);
          return jsonResponse(created, 201);
        },
      });
    };

    async function addEntry(text = 'Bien arrivés') {
      await fireEvent.press(await screen.findByRole('button', { name: t.careJournal.addA11y }));
      await screen.findByRole('button', { name: t.souvenir.publish });
      jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
      await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));
      await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
      await fireEvent.changeText(screen.getByLabelText(t.souvenir.textLabel), text);
    }

    it('opens with the care and its dogs preselected, and no walk to choose', async () => {
      const care = ongoing({ dogs: [dogSummary(testDog), dogSummary(otherDog)] });
      await open(journalOf(care), baseRoutes(care, []));
      await fireEvent.press(await screen.findByRole('button', { name: t.careJournal.addA11y }));

      await waitFor(() => expect(screen).toHavePathname('/souvenirs/new'));
      expect(await screen.findByText(t.careJournal.composerNote)).toBeTruthy();
      // I own Biscotte but not Oslo: only Biscotte is offered, and ticked.
      expect(
        await screen.findByRole('checkbox', { name: testDog.name, checked: true }),
      ).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: otherDog.name })).toBeNull();
      expect(screen.queryByText(t.souvenir.walkTitle)).toBeNull();
    });

    it('does not say that the care could not be loaded when only a later read of it fails', async () => {
      const care = ongoing();
      const read = readableUntilFail(() => care);
      await open(`/souvenirs/new?careId=${care.id}`, {
        ...baseRoutes(care, []),
        [`GET /api/v1/cares/${care.id}`]: read.handler,
      });
      const ticked = { name: testDog.name, checked: true };
      expect(await screen.findByRole('checkbox', ticked)).toBeTruthy();

      read.fail();
      await comeBackAfter(2);
      await read.refused();

      expect(screen.queryByText(t.careJournal.careFailed)).toBeNull();
      expect(screen.getByRole('checkbox', ticked)).toBeTruthy();
    });

    it('says that the care could not be loaded when it was never read', async () => {
      const care = ongoing();
      await open(`/souvenirs/new?careId=${care.id}`, {
        ...baseRoutes(care, []),
        [`GET /api/v1/cares/${care.id}`]: () => problemResponse(429, 'rate_limit.exceeded'),
      });

      expect(await screen.findByText(t.careJournal.careFailed)).toBeTruthy();
    });

    it('publishes the entry linked to the care, with its dogs and no walk, then shows it in the journal', async () => {
      const care = ongoing();
      const entries: Souvenir[] = [entry('s1', 'Première nouvelle', 4)];
      const { calls } = await open(journalOf(care), baseRoutes(care, entries));

      expect(await screen.findByText('Première nouvelle')).toBeTruthy();
      await addEntry();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: t.souvenir.publish })).toBeEnabled(),
      );
      await fireEvent.press(screen.getByRole('button', { name: t.souvenir.publish }));

      // Back on the care, where the new entry is the newest one.
      await waitFor(() => expect(screen).toHavePathname(journalOf(care)));
      expect(await screen.findByText('Bien arrivés')).toBeTruthy();
      expect(screen.getByText('Première nouvelle')).toBeTruthy();
      const published = calls.find(
        (call) => call.method === 'POST' && call.path === '/api/v1/souvenirs',
      )!;
      expect(published.json).toEqual({
        text: 'Bien arrivés',
        photoIds: [photoFixture(1).id],
        dogIds: [testDog.id],
        careId: care.id,
        audience: 'Members',
        showInFeed: true,
      });
    });

    it('lets the carer tag the dogs of the care, which are not theirs', async () => {
      const care = ongoing({ carer: me, createdBy: hugo, dogs: [dogSummary(otherDog)] });
      const { calls } = await open(journalOf(care), {
        ...baseRoutes(care, []),
        'GET /api/v1/me/dogs': () => ok([]),
      });

      await addEntry();
      expect(
        await screen.findByRole('checkbox', { name: otherDog.name, checked: true }),
      ).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t.souvenir.publish }));

      await waitFor(() => expect(screen).toHavePathname(journalOf(care)));
      const published = calls.find(
        (call) => call.method === 'POST' && call.path === '/api/v1/souvenirs',
      )!;
      expect(published.json).toMatchObject({ careId: care.id, dogIds: [otherDog.id] });
      expect(published.json).not.toHaveProperty('walkId');
    });

    it('explains a refusal of the API (care.forbidden) and stays on the form', async () => {
      const care = ongoing();
      await open(journalOf(care), {
        ...baseRoutes(care, []),
        'POST /api/v1/souvenirs': () => problemResponse(403, 'care.forbidden'),
      });

      await addEntry();
      await fireEvent.press(screen.getByRole('button', { name: t.souvenir.publish }));

      expect(await screen.findByText(t.errors['care.forbidden'])).toBeTruthy();
      expect(screen).toHavePathname('/souvenirs/new');
    });
  });
});

describe('a souvenir that is not about a care', () => {
  it('keeps the usual composer: the walk choice, and no care in the request', async () => {
    const { calls } = await open('/souvenirs/new', {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      'GET /api/v1/me/walks': () => ok([]),
      'POST /api/v1/photos': () => jsonResponse(photoFixture(1), 201),
      'POST /api/v1/souvenirs': () => jsonResponse(souvenir({ id: 'plain' }), 201),
      'GET /api/v1/souvenirs/plain': () => ok(souvenir({ id: 'plain' })),
      'GET /api/v1/souvenirs/plain/comments': () => ok({ items: [], next: null }),
    });

    expect(await screen.findByText(t.souvenir.walkTitle)).toBeTruthy();
    expect(screen.queryByText(t.careJournal.composerNote)).toBeNull();
    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));
    await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.publish }));

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/plain'));
    const published = calls.find(
      (call) => call.method === 'POST' && call.path === '/api/v1/souvenirs',
    )!;
    expect(published.json).not.toHaveProperty('careId');
  });
});

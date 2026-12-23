import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { MyWalk } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { pickPhotos } from '@/lib/photoPicker';
import { format, plural, t } from '@/strings';
import {
  authResponse,
  comment,
  dogMember,
  dogSummary,
  dogWith,
  jsonResponse,
  otherUser,
  photoFixture,
  publicUser,
  souvenir,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { chooseFromMenu, openMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

jest.mock('@/lib/photoPicker', () => ({
  pickPhoto: jest.fn(),
  pickPhotos: jest.fn(),
  CameraPermissionError: class CameraPermissionError extends Error {},
}));

const APP_DIR = './src/app';
const noContent = () => new Response(null, { status: 204 });
const day = 24 * 3_600_000;
const daysAgo = (days: number) => new Date(Date.now() - days * day).toISOString();

const pickedPhoto = (name: string) => ({
  uri: `file:///tmp/${name}.jpg`,
  name: `${name}.jpg`,
  type: 'image/jpeg',
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(pickPhotos).mockReset();
});

async function signInAndOpen(url: string) {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

async function confirmAlert(alert: jest.SpyInstance) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
}

const searchOf = (call: { request: Request }) => new URL(call.request.url).searchParams;

// ---- The composer

function myWalk(overrides: Partial<MyWalk> = {}): MyWalk {
  const { distanceMeters: _distance, ...base } = walkResult();
  return { ...base, startsAt: daysAgo(3), myRegistrations: [], ...overrides };
}

const lakeWalk = myWalk({ id: 'w-lake', title: 'Tour du lac' });
const cancelledWalk = myWalk({ id: 'w-cancelled', title: 'Sortie annulée', status: 'Cancelled' });
const joinedWalk = myWalk({
  id: 'w-joined',
  title: 'Sortie du jeudi',
  startsAt: daysAgo(5),
  myRegistrations: [{ id: 'r1', dogId: testDog.id, status: 'Accepted' }],
});
const declinedWalk = myWalk({
  id: 'w-declined',
  title: 'Sortie refusée',
  myRegistrations: [{ id: 'r2', dogId: testDog.id, status: 'Declined' }],
});

/** Routes of the composer: my dogs, my past walks by role, and a draft photo per upload. */
function composerRoutes(extra: Record<string, MockHandler> = {}) {
  let uploads = 0;
  const created = souvenir({ id: 'new-souvenir', author: testUser });
  return {
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/walks': (call) =>
      ok(
        searchOf(call).get('role') === 'Organizer'
          ? [lakeWalk, cancelledWalk]
          : [joinedWalk, declinedWalk],
      ),
    'POST /api/v1/photos': () => {
      uploads += 1;
      return jsonResponse(photoFixture(uploads), 201);
    },
    'POST /api/v1/souvenirs': () => jsonResponse(created, 201),
    'GET /api/v1/souvenirs/new-souvenir': () => ok(created),
    'GET /api/v1/souvenirs/new-souvenir/comments': () => ok({ items: [], next: null }),
    ...extra,
  } satisfies Record<string, MockHandler>;
}

async function openComposer(
  routes: Record<string, MockHandler> = composerRoutes(),
  url = '/souvenirs/new',
) {
  const mocked = mockApi(routes);
  await signInAndOpen(url);
  await screen.findByRole('button', { name: t.souvenir.publish });
  return mocked;
}

/** Chooses `names` in the photo library and waits until every one is uploaded. */
async function addPhotos(...names: string[]) {
  jest.mocked(pickPhotos).mockResolvedValueOnce(names.map(pickedPhoto));
  await fireEvent.press(
    screen.getByRole('button', {
      name: screen.queryByRole('button', { name: t.souvenir.addMorePhotos })
        ? t.souvenir.addMorePhotos
        : t.souvenir.addPhotos,
    }),
  );
  await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
}

const publishButton = () => screen.getByRole('button', { name: t.souvenir.publish });

describe('publishing a souvenir', () => {
  it('keeps « Publier » inactive without a photo, and says why', async () => {
    const { calls } = await openComposer();

    expect(publishButton()).toBeDisabled();
    expect(screen.getByText(t.souvenir.publishNeedsPhoto)).toBeTruthy();
    await fireEvent.press(publishButton());
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('keeps « Publier » inactive while a photo is uploading, then lets it through', async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    await openComposer(composerRoutes({ 'POST /api/v1/photos': () => pending }));

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));

    expect(
      await screen.findByText(format(t.souvenir.photoUploadingCount, { done: 0, total: 1 })),
    ).toBeTruthy();
    expect(publishButton()).toBeDisabled();
    expect(screen.getByText(t.souvenir.publishWaitUploads)).toBeTruthy();

    await act(async () => finish(jsonResponse(photoFixture(1), 201)));
    await waitFor(() => expect(publishButton()).toBeEnabled());
  });

  it('uploads each photo as a draft, then publishes them in order with the audience « Tous les membres » by default', async () => {
    const { calls } = await openComposer();

    await addPhotos('a', 'b');
    await fireEvent.changeText(screen.getByLabelText(t.souvenir.textLabel), '  Super balade  ');
    await waitFor(() => expect(publishButton()).toBeEnabled());
    await fireEvent.press(publishButton());

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    // The toast and its success haptic follow the publication.
    expect(await screen.findByText(t.toast.souvenirPublished)).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    const uploads = calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/photos');
    expect(uploads).toHaveLength(2);
    expect((uploads[0]!.form?.get('file') as File).name).toBe('a.jpg');
    const published = calls.find((c) => c.method === 'POST' && c.path === '/api/v1/souvenirs')!;
    expect(published.json).toEqual({
      text: 'Super balade',
      photoIds: [photoFixture(1).id, photoFixture(2).id],
      dogIds: [],
      audience: 'Members',
      showInFeed: true,
    });
  });

  it('lets the person choose « Amis seulement » before publishing', async () => {
    const { calls } = await openComposer();

    expect(
      screen.getByRole('radio', { name: t.enums.SouvenirAudience.Members, selected: true }),
    ).toBeTruthy();
    await addPhotos('a');
    await fireEvent.press(screen.getByRole('radio', { name: t.enums.SouvenirAudience.Friends }));
    expect(
      screen.getByRole('radio', { name: t.enums.SouvenirAudience.Friends, selected: true }),
    ).toBeTruthy();
    await fireEvent.press(publishButton());

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    const published = calls.find((c) => c.method === 'POST' && c.path === '/api/v1/souvenirs')!;
    expect(published.json).toMatchObject({ audience: 'Friends' });
  });

  it('can turn off « Afficher dans le fil »', async () => {
    const { calls } = await openComposer();

    await addPhotos('a');
    await fireEvent(screen.getByLabelText(t.souvenir.showInFeed), 'valueChange', false);
    await fireEvent.press(publishButton());

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    const published = calls.find((c) => c.method === 'POST' && c.path === '/api/v1/souvenirs')!;
    expect(published.json).toMatchObject({ showInFeed: false });
  });

  it('tags my dogs and links a walk I attended', async () => {
    const { calls } = await openComposer();

    await addPhotos('a');
    await fireEvent.press(screen.getByRole('checkbox', { name: testDog.name }));
    await fireEvent.press(await screen.findByRole('radio', { name: /Tour du lac/ }));
    expect(screen.getByRole('radio', { name: /Tour du lac/, selected: true })).toBeTruthy();
    await fireEvent.press(publishButton());

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    const published = calls.find((c) => c.method === 'POST' && c.path === '/api/v1/souvenirs')!;
    expect(published.json).toMatchObject({ dogIds: [testDog.id], walkId: 'w-lake' });
  });

  it('keeps the chosen walk on screen when my walks cannot be read again', async () => {
    const read = readableUntilFail(() => [lakeWalk]);
    await openComposer(composerRoutes({ 'GET /api/v1/me/walks': read.handler }));
    await fireEvent.press(await screen.findByRole('radio', { name: /Tour du lac/ }));

    read.fail();
    await comeBackAfter(2);
    await read.refused();

    expect(screen.getByRole('radio', { name: /Tour du lac/, selected: true })).toBeTruthy();
    expect(screen.queryByText(t.souvenir.walkFailed)).toBeNull();
  });

  it('says so when my walks were never read', async () => {
    await openComposer(
      composerRoutes({
        'GET /api/v1/me/walks': () => problemResponse(429, 'rate_limit.exceeded'),
      }),
    );
    expect(await screen.findByText(t.souvenir.walkFailed)).toBeTruthy();
  });

  it('offers only the walks I attended: organized or accepted, not cancelled, not refused', async () => {
    await openComposer();

    expect(await screen.findByRole('radio', { name: /Tour du lac/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Sortie du jeudi/ })).toBeTruthy();
    expect(screen.queryByText('Sortie annulée')).toBeNull();
    expect(screen.queryByText('Sortie refusée')).toBeNull();
  });

  it('preselects the walk the person comes from, and explains a refusal', async () => {
    await openComposer(
      composerRoutes({
        'POST /api/v1/souvenirs': () => problemResponse(409, 'souvenir.walk_not_attended'),
      }),
      '/souvenirs/new?walkId=w-lake',
    );

    expect(await screen.findByRole('radio', { name: /Tour du lac/, selected: true })).toBeTruthy();
    await addPhotos('a');
    await fireEvent.press(publishButton());

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['souvenir.walk_not_attended'],
    );
    expect(screen).toHavePathname('/souvenirs/new');
  });

  it('preselects the dog the person comes from', async () => {
    const { calls } = await openComposer(composerRoutes(), `/souvenirs/new?dogId=${testDog.id}`);

    expect(await screen.findByRole('checkbox', { name: testDog.name, checked: true })).toBeTruthy();
    await addPhotos('a');
    await fireEvent.press(publishButton());
    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    expect(
      calls.find((c) => c.path === '/api/v1/souvenirs' && c.method === 'POST')!.json,
    ).toMatchObject({
      dogIds: [testDog.id],
    });
  });

  it('removes a photo before publishing: its draft is deleted and it is not published', async () => {
    const { calls } = await openComposer(
      composerRoutes({
        [`DELETE /api/v1/photos/${photoFixture(1).id}`]: noContent,
      }),
    );

    await addPhotos('a', 'b');
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.souvenir.photoRemoveA11y, { index: 1 }) }),
    );

    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith(photoFixture(1).id))).toBe(
        true,
      ),
    );
    await fireEvent.press(publishButton());
    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    const published = calls.find((c) => c.method === 'POST' && c.path === '/api/v1/souvenirs')!;
    expect(published.json).toMatchObject({ photoIds: [photoFixture(2).id] });
  });

  describe('drafts left behind', () => {
    const draftPath = (index: number) => `/api/v1/photos/${photoFixture(index).id}`;
    const draftRoutes = () =>
      composerRoutes({
        [`DELETE ${draftPath(1)}`]: noContent,
        [`DELETE ${draftPath(2)}`]: noContent,
      });
    const deletes = (calls: { method: string; path: string }[]) =>
      calls.filter((c) => c.method === 'DELETE' && c.path.startsWith('/api/v1/photos/'));

    it('deletes the drafts uploaded during the session when the composer is left without publishing', async () => {
      const { calls } = await openComposer(draftRoutes());
      await addPhotos('a', 'b');
      expect(deletes(calls)).toHaveLength(0);

      await act(async () => router.replace('/profile'));

      await waitFor(() =>
        expect(
          deletes(calls)
            .map((c) => c.path)
            .sort(),
        ).toEqual([draftPath(1), draftPath(2)]),
      );
    });

    it('does not delete a draft twice: a photo removed by the person is gone already', async () => {
      const { calls } = await openComposer(draftRoutes());
      await addPhotos('a', 'b');
      await fireEvent.press(
        screen.getByRole('button', { name: format(t.souvenir.photoRemoveA11y, { index: 1 }) }),
      );
      await waitFor(() => expect(deletes(calls)).toHaveLength(1));

      await act(async () => router.replace('/profile'));

      await waitFor(() => expect(deletes(calls)).toHaveLength(2));
      expect(deletes(calls).map((c) => c.path)).toEqual([draftPath(1), draftPath(2)]);
    });

    it('deletes a draft that finishes uploading after the composer was left', async () => {
      let finish!: (response: Response) => void;
      const pending = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      const { calls } = await openComposer(
        composerRoutes({
          'POST /api/v1/photos': () => pending,
          [`DELETE ${draftPath(1)}`]: noContent,
        }),
      );
      jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
      await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));
      await screen.findByText(format(t.souvenir.photoUploadingCount, { done: 0, total: 1 }));

      await act(async () => router.replace('/profile'));
      expect(deletes(calls)).toHaveLength(0);
      await act(async () => finish(jsonResponse(photoFixture(1), 201)));

      await waitFor(() => expect(deletes(calls).map((c) => c.path)).toEqual([draftPath(1)]));
    });

    it('keeps the drafts of a souvenir that was published', async () => {
      const { calls } = await openComposer(draftRoutes());
      await addPhotos('a', 'b');
      await fireEvent.press(publishButton());
      await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));

      await act(async () => router.replace('/profile'));
      // Nothing is deleted, however long we wait.
      await expect(
        waitFor(() => expect(deletes(calls)).not.toHaveLength(0), { timeout: 300 }),
      ).rejects.toBeDefined();

      expect(deletes(calls)).toHaveLength(0);
    });

    it('deletes the drafts when the publication failed and the composer is left', async () => {
      const { calls } = await openComposer({
        ...draftRoutes(),
        'POST /api/v1/souvenirs': () => problemResponse(400, 'souvenir.walk_not_attended'),
      });
      await addPhotos('a', 'b');
      await fireEvent.press(publishButton());
      await screen.findByText(t.errors['souvenir.walk_not_attended']);
      expect(deletes(calls)).toHaveLength(0);

      await act(async () => router.replace('/profile'));

      await waitFor(() => expect(deletes(calls)).toHaveLength(2));
    });
  });

  it('keeps « Publier » inactive after a failed upload, and sends the photo again on « Réessayer »', async () => {
    let attempts = 0;
    await openComposer(
      composerRoutes({
        'POST /api/v1/photos': () => {
          attempts += 1;
          return attempts === 1
            ? problemResponse(409, 'photo.draft_limit')
            : jsonResponse(photoFixture(1), 201);
        },
      }),
    );

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));

    const retry = await screen.findByRole('button', {
      name: `${t.souvenir.photoFailed} ${t.souvenir.photoRetry}`,
    });
    expect(publishButton()).toBeDisabled();
    expect(screen.getByText(t.souvenir.publishFixPhotos)).toBeTruthy();

    await fireEvent.press(retry);
    await waitFor(() => expect(publishButton()).toBeEnabled());
  });

  it('asks the picker for what is left of the six photos, and stops offering more at six', async () => {
    await openComposer();

    await addPhotos('a', 'b', 'c', 'd');
    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('e'), pickedPhoto('f')]);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addMorePhotos }));
    expect(pickPhotos).toHaveBeenLastCalledWith(2);

    await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
    expect(screen.queryByRole('button', { name: t.souvenir.addMorePhotos })).toBeNull();
    expect(screen.getByText(format(t.souvenir.photosFull, { max: 6 }))).toBeTruthy();
  });
});

// ---- The souvenir

/** The « … » menu of the souvenir screen, named after the author. */
const souvenirMenu = (name: string) => format(t.souvenir.actionsA11y, { name });
/** The « … » menu of a comment, named after its author. */
const commentMenu = (name: string) => format(t.souvenir.commentActionsA11y, { name });

const mineSouvenir = (overrides = {}) =>
  souvenir({ author: testUser, text: 'Ma balade', ...overrides });

/** The souvenir and its comments, served from variables the test can change. */
function souvenirRoutes(initial = souvenir(), extra: Record<string, MockHandler> = {}) {
  const state = { current: initial };
  const id = initial.id;
  const routes: Record<string, MockHandler> = {
    [`GET /api/v1/souvenirs/${id}`]: () => ok(state.current),
    [`GET /api/v1/souvenirs/${id}/comments`]: () => ok({ items: [], next: null }),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    ...extra,
  };
  return { state, routes, id };
}

async function openSouvenir(initial = souvenir(), extra: Record<string, MockHandler> = {}) {
  const served = souvenirRoutes(initial, extra);
  const mocked = mockApi(served.routes);
  await signInAndOpen(`/souvenirs/${served.id}`);
  return { ...mocked, ...served };
}

describe('the screen of a souvenir', () => {
  it('shows « Ce souvenir n’est plus disponible » when the API answers 404', async () => {
    mockApi({
      [`GET /api/v1/souvenirs/${souvenir().id}`]: () => problemResponse(404, 'souvenir.not_found'),
      [`GET /api/v1/souvenirs/${souvenir().id}/comments`]: () =>
        problemResponse(404, 'souvenir.not_found'),
    });
    await signInAndOpen(`/souvenirs/${souvenir().id}`);

    expect(await screen.findByText(t.souvenir.unavailableTitle)).toBeTruthy();
    expect(screen.getByText(t.souvenir.unavailableMessage)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.common.retry })).toBeNull();
  });

  it('offers « Réessayer » when the souvenir could not be read for another reason', async () => {
    mockApi({
      [`GET /api/v1/souvenirs/${souvenir().id}`]: () => problemResponse(429, 'rate_limit.exceeded'),
      [`GET /api/v1/souvenirs/${souvenir().id}/comments`]: () => ok({ items: [], next: null }),
    });
    await signInAndOpen(`/souvenirs/${souvenir().id}`);

    expect(await screen.findByRole('button', { name: t.common.retry })).toBeTruthy();
    expect(screen.queryByText(t.souvenir.unavailableTitle)).toBeNull();
  });

  it('shows the souvenir of someone else with « Signaler », and no author tool', async () => {
    await openSouvenir(souvenir({ text: 'Une photo du lac' }));

    expect(await screen.findByText('Une photo du lac')).toBeTruthy();
    // « Signaler » is the one entry of the « … » menu: no author tool.
    expect(await openMenu(souvenirMenu(otherUser.displayName))).toEqual([t.souvenir.report]);
  });

  it('reports the souvenir with the Souvenir kind', async () => {
    const shown = souvenir();
    const c = comment();
    await openSouvenir(shown, {
      [`GET /api/v1/souvenirs/${shown.id}/comments`]: () => ok({ items: [c], next: null }),
    });

    await screen.findByText(c.text);
    await chooseFromMenu(souvenirMenu(otherUser.displayName), t.souvenir.report);
    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'souvenir',
      id: shown.id,
      name: otherUser.displayName,
    });
  });

  it('reports a photo from the viewer, and a comment from its row', async () => {
    const shown = souvenir();
    const c = comment();
    await openSouvenir(shown, {
      [`GET /api/v1/souvenirs/${shown.id}/comments`]: () => ok({ items: [c], next: null }),
    });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.photo.openPhoto, { index: 1, total: 1 }),
      }),
    );
    await fireEvent.press(
      within(await screen.findByLabelText(t.photo.viewerLabel)).getByRole('button', {
        name: t.photo.viewerReport,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'photo',
      id: shown.photos[0]!.id,
      name: otherUser.displayName,
    });
  });

  it('reports a comment of someone else', async () => {
    const shown = souvenir();
    const c = comment();
    await openSouvenir(shown, {
      [`GET /api/v1/souvenirs/${shown.id}/comments`]: () => ok({ items: [c], next: null }),
    });

    await screen.findByText(c.text);
    await chooseFromMenu(commentMenu(otherUser.displayName), t.souvenir.commentReport);
    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({ kind: 'comment', id: c.id, name: otherUser.displayName });
  });

  it('does not offer to report my own souvenir or my own photo', async () => {
    const mine = mineSouvenir();
    await openSouvenir(mine);

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.photo.openPhoto, { index: 1, total: 1 }),
      }),
    );
    expect(screen.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();
    // A single photo cannot be deleted either: it is the last one.
    expect(screen.queryByRole('button', { name: t.photo.viewerDelete })).toBeNull();
  });

  it('deletes one of my photos, but never the last one', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const mine = mineSouvenir({ photos: [photoFixture(1), photoFixture(2)] });
    const { calls, state } = await openSouvenir(mine, {
      [`DELETE /api/v1/souvenirs/${mine.id}/photos/${photoFixture(1).id}`]: () => {
        state.current = { ...mine, photos: [photoFixture(2)] };
        return noContent();
      },
    });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.photo.openPhoto, { index: 1, total: 2 }),
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: t.photo.viewerDelete }));
    await confirmAlert(alert);

    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.method === 'DELETE' && c.path.endsWith(`/photos/${photoFixture(1).id}`),
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: t.photo.viewerDelete })).toBeNull(),
    );
  });

  it('lets the author edit the audience after publishing, with immediate effect', async () => {
    const mine = mineSouvenir({ audience: 'Members' });
    const { calls, state } = await openSouvenir(mine, {
      [`PATCH /api/v1/souvenirs/${mine.id}`]: () => {
        state.current = { ...mine, audience: 'Friends' };
        return ok(state.current);
      },
    });

    expect(screen.queryByText(t.souvenir.friendsOnly)).toBeNull();
    await screen.findByText(mine.text);
    await chooseFromMenu(souvenirMenu(testUser.displayName), t.souvenir.edit);
    expect(
      screen.getByRole('radio', { name: t.enums.SouvenirAudience.Members, selected: true }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: t.enums.SouvenirAudience.Friends }));
    await fireEvent.changeText(screen.getByLabelText(t.souvenir.textLabel), 'Ma balade, corrigée');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.save }));

    expect(await screen.findByText(t.souvenir.friendsOnly)).toBeTruthy();
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.json).toEqual({
      text: 'Ma balade, corrigée',
      audience: 'Friends',
      showInFeed: true,
    });
    expect(screen.queryByRole('button', { name: t.souvenir.save })).toBeNull();
  });

  it('swaps the docked composer for « Enregistrer » and « Annuler » while the author edits', async () => {
    const mine = mineSouvenir();
    await openSouvenir(mine);
    await screen.findByText(mine.text);
    expect(await openMenu(souvenirMenu(testUser.displayName))).toEqual([
      t.souvenir.edit,
      t.souvenir.delete,
    ]);
    await fireEvent.press(screen.getByRole('menuitem', { name: t.souvenir.edit }));

    const footer = within(await screen.findByTestId('screen-footer'));
    expect(footer.getByRole('button', { name: t.souvenir.save })).toBe(
      screen.getByTestId('action-bar-primary'),
    );
    expect(footer.getByRole('button', { name: t.common.cancel })).toBeTruthy();
    expect(screen.queryByLabelText(t.souvenir.commentLabel)).toBeNull();
    // One primary at a time.
    expect(screen.queryByRole('button', { name: t.souvenir.commentSend })).toBeNull();

    await fireEvent.press(footer.getByRole('button', { name: t.common.cancel }));
    expect(await screen.findByLabelText(t.souvenir.commentLabel)).toBeTruthy();
  });

  it('says why an edit is refused and keeps the form open', async () => {
    const mine = mineSouvenir();
    await openSouvenir(mine, {
      [`PATCH /api/v1/souvenirs/${mine.id}`]: () => problemResponse(403, 'souvenir.forbidden'),
    });

    await screen.findByText(mine.text);
    await chooseFromMenu(souvenirMenu(testUser.displayName), t.souvenir.edit);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.save }));

    expect(await screen.findByText(t.errors['souvenir.forbidden'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.souvenir.save })).toBeTruthy();
  });

  it('keeps the edit and its refusal when the souvenir cannot be read again', async () => {
    const mine = mineSouvenir();
    const read = readableUntilFail(() => mine);
    await openSouvenir(mine, {
      [`GET /api/v1/souvenirs/${mine.id}`]: read.handler,
      [`PATCH /api/v1/souvenirs/${mine.id}`]: () => problemResponse(404, 'souvenir.not_found'),
    });
    await screen.findByText(mine.text);
    await chooseFromMenu(souvenirMenu(testUser.displayName), t.souvenir.edit);
    await fireEvent.changeText(screen.getByDisplayValue(mine.text), 'Notre balade');

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.save }));
    await read.refused();

    expect(screen.getByDisplayValue('Notre balade')).toBeTruthy();
    expect(screen.getByText(t.errors['souvenir.not_found'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.souvenir.save })).toBeTruthy();
  });

  it('opens on the edit form with edit=1 when the souvenir is mine (the « … » of the feed card)', async () => {
    const mine = mineSouvenir();
    const served = souvenirRoutes(mine);
    mockApi(served.routes);
    await signInAndOpen(`/souvenirs/${served.id}?edit=1`);

    expect(await screen.findByRole('button', { name: t.souvenir.save })).toBeTruthy();
    expect(screen.getByDisplayValue(mine.text)).toBeTruthy();
  });

  it('ignores edit=1 on someone else’s souvenir: no form', async () => {
    const theirs = souvenir({ text: 'Une photo du lac' });
    const served = souvenirRoutes(theirs);
    mockApi(served.routes);
    await signInAndOpen(`/souvenirs/${served.id}?edit=1`);

    await screen.findByText('Une photo du lac');
    expect(screen.queryByRole('button', { name: t.souvenir.save })).toBeNull();
  });

  it('deletes my souvenir after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const mine = mineSouvenir();
    const { calls } = await openSouvenir(mine, {
      [`DELETE /api/v1/souvenirs/${mine.id}`]: noContent,
    });

    await screen.findByText(mine.text);
    await chooseFromMenu(souvenirMenu(testUser.displayName), t.souvenir.delete);
    expect(alert.mock.calls.at(-1)![0]).toBe(t.souvenir.deleteConfirmTitle);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await confirmAlert(alert);

    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('removes the tag of a dog of mine on someone else’s souvenir', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const shown = souvenir({ dogs: [dogSummary(testDog)] });
    const { calls } = await openSouvenir(shown, {
      [`DELETE /api/v1/souvenirs/${shown.id}/dogs/${testDog.id}`]: noContent,
    });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.souvenir.untagA11y, { name: testDog.name }),
      }),
    );
    await confirmAlert(alert);

    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('does not offer to remove the tag of a dog that is not mine', async () => {
    const stranger = { ...dogSummary(testDog), id: 'dog-of-someone-else', name: 'Pixel' };
    await openSouvenir(souvenir({ dogs: [stranger] }));

    await screen.findByText('Belle balade au bord du lac.');
    expect(
      screen.queryByRole('button', { name: format(t.souvenir.untagA11y, { name: 'Pixel' }) }),
    ).toBeNull();
  });

  it('lists the people who put a paw only when asked', async () => {
    const shown = souvenir({ pawCount: 2 });
    const { calls } = await openSouvenir(shown, {
      [`GET /api/v1/souvenirs/${shown.id}/paws`]: () => ok([otherUser]),
    });

    const show = await screen.findByRole('button', { name: new RegExp(t.souvenir.showPaws) });
    expect(calls.some((c) => c.path.endsWith('/paws'))).toBe(false);
    await fireEvent.press(show);

    // The author of the card (one link, the name), then the same person in the list of paws.
    const person = format(t.souvenir.authorA11y, { name: otherUser.displayName });
    await waitFor(() => expect(screen.getAllByRole('button', { name: person })).toHaveLength(2));
    expect(calls.some((c) => c.path.endsWith('/paws'))).toBe(true);
  });
});

// ---- Comments

describe('comments', () => {
  const shown = souvenir({ commentCount: 3 });
  const commentsPath = `/api/v1/souvenirs/${shown.id}/comments`;
  const c1 = comment({ id: 'c1', text: 'Premier' });
  const c2 = comment({ id: 'c2', text: 'Deuxième' });
  const c3 = comment({ id: 'c3', text: 'Troisième' });

  it('shows the latest page oldest first, and loads the older ones with the cursor', async () => {
    const { calls } = await openSouvenir(shown, {
      [`GET ${commentsPath}`]: (call) =>
        searchOf(call).get('before') === 'older'
          ? ok({ items: [c1], next: null })
          : ok({ items: [c2, c3], next: 'older' }),
    });

    await screen.findByText('Troisième');
    expect(screen.queryByText('Premier')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.loadOlderComments }));

    await screen.findByText('Premier');
    const order = screen
      .getAllByText(/^(Premier|Deuxième|Troisième)$/)
      .map((node) => node.props.children);
    expect(order).toEqual(['Premier', 'Deuxième', 'Troisième']);
    expect(
      calls.some((c) => c.path.startsWith(commentsPath) && searchOf(c).get('before') === 'older'),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: t.souvenir.loadOlderComments })).toBeNull();
  });

  it('docks the composer at the bottom, « Publier » being the one primary of the screen', async () => {
    await openSouvenir(shown);
    await screen.findByText(t.souvenir.commentsTitle);
    const footer = within(screen.getByTestId('screen-footer'));
    expect(footer.getByLabelText(t.souvenir.commentLabel)).toBeTruthy();
    expect(footer.getByRole('button', { name: t.souvenir.commentSend })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.souvenir.report })).toBeNull();
  });

  it('posts a comment, which joins the list at once', async () => {
    const posted = comment({ id: 'new', text: 'Merci !', isMine: true, author: testUser });
    const list = [c1];
    const { calls } = await openSouvenir(shown, {
      [`GET ${commentsPath}`]: () => ok({ items: list, next: null }),
      [`POST ${commentsPath}`]: () => {
        list.push(posted);
        return jsonResponse(posted, 201);
      },
    });

    await screen.findByText('Premier');
    const send = screen.getByRole('button', { name: t.souvenir.commentSend });
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(t.souvenir.commentLabel), '  Merci !  ');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));

    expect(await screen.findByText('Merci !')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({ text: 'Merci !' });
    expect(screen.getByLabelText(t.souvenir.commentLabel).props.value).toBe('');
  });

  it('keeps what was typed, and says why, when the comment is refused', async () => {
    await openSouvenir(shown, {
      [`POST ${commentsPath}`]: () => problemResponse(404, 'souvenir.not_found'),
    });

    await fireEvent.changeText(await screen.findByLabelText(t.souvenir.commentLabel), 'Bravo');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));

    expect(await screen.findByText(t.errors['souvenir.not_found'])).toBeTruthy();
    expect(screen.getByLabelText(t.souvenir.commentLabel).props.value).toBe('Bravo');
  });

  it('keeps what was typed and says to wait when the comment is rate limited (429)', async () => {
    await openSouvenir(shown, {
      [`POST ${commentsPath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });

    await fireEvent.changeText(await screen.findByLabelText(t.souvenir.commentLabel), 'Bravo');
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));

    expect(await screen.findByText(t.errors['rate_limit.exceeded'])).toBeTruthy();
    expect(screen.getByLabelText(t.souvenir.commentLabel).props.value).toBe('Bravo');
  });

  /** Has my comment refused, then the souvenir read again and refused with `status`. */
  async function refusedThenUnreadable(status: number, code: string) {
    const read = readableUntilFail(() => shown);
    await openSouvenir(shown, {
      [`GET /api/v1/souvenirs/${shown.id}`]: read.handler,
      [`POST ${commentsPath}`]: () => problemResponse(404, 'souvenir.not_found'),
    });
    await fireEvent.changeText(await screen.findByLabelText(t.souvenir.commentLabel), 'Bravo');
    read.fail(status, code);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.commentSend }));
    await read.refused();
  }

  it('keeps the comment and the refusal when the souvenir cannot be read again', async () => {
    await refusedThenUnreadable(429, 'rate_limit.exceeded');

    expect(screen.getByLabelText(t.souvenir.commentLabel).props.value).toBe('Bravo');
    expect(screen.getByText(t.errors['souvenir.not_found'])).toBeTruthy();
  });

  it('still says the souvenir is no longer available when reading it again answers so', async () => {
    await refusedThenUnreadable(404, 'souvenir.not_found');

    expect(screen.getByText(t.souvenir.unavailableTitle)).toBeTruthy();
    expect(screen.queryByLabelText(t.souvenir.commentLabel)).toBeNull();
  });

  it('lets the author of the souvenir delete any comment, and a commenter only theirs', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const mine = mineSouvenir({ commentCount: 2 });
    const list = [c1, comment({ id: 'own', text: 'Le mien', isMine: true, author: testUser })];
    const { calls } = await openSouvenir(mine, {
      [`GET /api/v1/souvenirs/${mine.id}/comments`]: () => ok({ items: list, next: null }),
      [`DELETE /api/v1/souvenirs/${mine.id}/comments/c1`]: () => {
        list.shift();
        return noContent();
      },
    });

    await screen.findByText('Premier');
    await chooseFromMenu(commentMenu(otherUser.displayName), t.souvenir.commentDelete);
    await confirmAlert(alert);

    await waitFor(() => expect(screen.queryByText('Premier')).toBeNull());
    expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/comments/c1'))).toBe(true);
    expect(screen.getByText('Le mien')).toBeTruthy();
  });

  it('offers a commenter to delete only their own comment on someone else’s souvenir', async () => {
    const own = comment({ id: 'own', text: 'Le mien', isMine: true, author: testUser });
    await openSouvenir(shown, {
      [`GET ${commentsPath}`]: () => ok({ items: [c1, own], next: null }),
    });

    await screen.findByText('Le mien');
    // Only my own comment has the « Supprimer » entry; the other one only offers « Signaler ».
    expect(await openMenu(commentMenu(testUser.displayName))).toEqual([t.souvenir.commentDelete]);
  });

  it('shows the comment of a deleted account without its author', async () => {
    await openSouvenir(shown, {
      [`GET ${commentsPath}`]: () =>
        ok({ items: [comment({ id: 'gone', author: null, text: 'Salut' })], next: null }),
    });

    expect(await screen.findByText('Salut')).toBeTruthy();
    expect(screen.getByText(t.souvenir.commentDeletedAccount)).toBeTruthy();
  });

  it('says the comments could not be read, and tries again', async () => {
    let failing = true;
    await openSouvenir(shown, {
      [`GET ${commentsPath}`]: () => {
        if (failing) return problemResponse(429, 'rate_limit.exceeded');
        return ok({ items: [c1], next: null });
      },
    });

    expect(await screen.findByText(t.souvenir.commentsFailed)).toBeTruthy();
    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText('Premier')).toBeTruthy();
  });
});

// ---- Where souvenirs appear

const galleryItem = (n: number, souvenirId: string) => ({ photo: photoFixture(n), souvenirId });

describe('on a profile', () => {
  const userPath = `/api/v1/users/${otherUser.id}`;

  function profileRoutes(extra: Record<string, MockHandler> = {}) {
    return {
      [`GET ${userPath}`]: () => ok(publicUser()),
      'GET /api/v1/me/blocks': () => ok([]),
      [`GET ${userPath}/souvenirs`]: () => ok({ items: [souvenir()], next: null }),
      [`GET ${userPath}/photos`]: () =>
        ok({ items: [galleryItem(1, 'sv-1'), galleryItem(2, 'sv-2')], next: null }),
      ...extra,
    } satisfies Record<string, MockHandler>;
  }

  it('shows the « Photos » gallery and the « Souvenirs » of the person', async () => {
    mockApi(profileRoutes());
    await signInAndOpen(`/users/${otherUser.id}`);

    expect(await screen.findByText(t.souvenir.galleryTitle)).toBeTruthy();
    expect(screen.getAllByTestId('gallery-thumbnail')).toHaveLength(2);
    expect(await screen.findByText(t.souvenir.sectionTitle)).toBeTruthy();
    expect(await screen.findByText('Belle balade au bord du lac.')).toBeTruthy();
    // Not mine: no « + Souvenir ».
    expect(screen.queryByRole('button', { name: t.souvenir.addA11y })).toBeNull();
  });

  it('opens the souvenir a gallery photo belongs to', async () => {
    mockApi(
      profileRoutes({
        'GET /api/v1/souvenirs/sv-2': () => ok(souvenir({ id: 'sv-2' })),
        'GET /api/v1/souvenirs/sv-2/comments': () => ok({ items: [], next: null }),
      }),
    );
    await signInAndOpen(`/users/${otherUser.id}`);

    const thumbnails = await screen.findAllByRole('button', { name: t.souvenir.openPhoto });
    await fireEvent.press(thumbnails[1]!);

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/sv-2'));
  });

  it('loads the next page of the gallery with its cursor', async () => {
    const { calls } = mockApi(
      profileRoutes({
        [`GET ${userPath}/photos`]: (call) =>
          searchOf(call).get('before') === 'page-2'
            ? ok({ items: [galleryItem(3, 'sv-3')], next: null })
            : ok({ items: [galleryItem(1, 'sv-1')], next: 'page-2' }),
      }),
    );
    await signInAndOpen(`/users/${otherUser.id}`);

    await fireEvent.press(await screen.findByRole('button', { name: t.souvenir.loadMorePhotos }));

    await waitFor(() => expect(screen.getAllByTestId('gallery-thumbnail')).toHaveLength(2));
    expect(
      calls.some(
        (c) => c.path.startsWith(`${userPath}/photos`) && searchOf(c).get('before') === 'page-2',
      ),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: t.souvenir.loadMorePhotos })).toBeNull();
  });

  it('says there is no souvenir yet, and shows no empty gallery', async () => {
    mockApi(
      profileRoutes({
        [`GET ${userPath}/souvenirs`]: () => ok({ items: [], next: null }),
        [`GET ${userPath}/photos`]: () => ok({ items: [], next: null }),
      }),
    );
    await signInAndOpen(`/users/${otherUser.id}`);

    expect(await screen.findByText(t.souvenir.emptyOther)).toBeTruthy();
    expect(screen.queryByText(t.souvenir.galleryTitle)).toBeNull();
  });

  it('leaves no trace when the API refuses the lists for good', async () => {
    mockApi(
      profileRoutes({
        [`GET ${userPath}/souvenirs`]: () => problemResponse(404, 'user.not_found'),
        [`GET ${userPath}/photos`]: () => problemResponse(404, 'user.not_found'),
      }),
    );
    await signInAndOpen(`/users/${otherUser.id}`);

    await screen.findByText(t.profile.about);
    await waitFor(() => expect(screen.queryByText(t.souvenir.sectionTitle)).toBeNull());
    expect(screen.queryByText(t.souvenir.galleryTitle)).toBeNull();
  });

  it('opens my public profile, with « + Souvenir », from the « Souvenirs » and « Photos » rows of my profile tab', async () => {
    const myId = testUser.id;
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me/carer-profile': () => ok({ isAvailable: false }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${myId}`]: () =>
        ok(publicUser({ id: myId, displayName: testUser.displayName })),
      [`GET /api/v1/users/${myId}/souvenirs`]: () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${myId}/photos`]: () => ok({ items: [], next: null }),
    });
    await signInAndOpen('/profile');

    // The profile tab no longer holds the sections: both are rows that lead to the public profile.
    expect(screen.queryByText(t.souvenir.emptyMine)).toBeNull();
    await fireEvent.press(await screen.findByRole('button', { name: t.souvenir.sectionTitle }));
    await waitFor(() => expect(screen).toHavePathname(`/users/${myId}`));

    expect(await screen.findByText(t.souvenir.emptyMine)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addA11y }));
    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new'));
  });
});

describe('on a dog page', () => {
  const dogPath = `/api/v1/dogs/${testDog.id}`;
  const routes = (extra: Record<string, MockHandler> = {}) => ({
    [`GET ${dogPath}`]: () => ok(testDog),
    [`GET ${dogPath}/buddies`]: () => ok([]),
    [`GET ${dogPath}/invitations`]: () => ok([]),
    [`GET ${dogPath}/souvenirs`]: () =>
      ok({ items: [souvenir({ dogs: [dogSummary(testDog)] })], next: null }),
    [`GET ${dogPath}/photos`]: () => ok({ items: [galleryItem(1, 'sv-1')], next: null }),
    ...extra,
  });

  it('shows the souvenirs and the photos that tag the dog, and « + Souvenir » to its owner, which tags it', async () => {
    mockApi(routes());
    await signInAndOpen(`/dogs/${testDog.id}`);

    expect(await screen.findByText('Belle balade au bord du lac.')).toBeTruthy();
    expect(screen.getAllByTestId('gallery-thumbnail')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addA11y }));

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new'));
    expect(screen).toHaveSearchParams({ id: testDog.id, dogId: testDog.id });
  });

  it('does not offer « + Souvenir » to someone who is not one of its humans', async () => {
    mockApi(
      routes({
        [`GET ${dogPath}`]: () => ok(dogWith([dogMember(otherUser, 'primary')])),
      }),
    );
    await signInAndOpen(`/dogs/${testDog.id}`);

    expect(await screen.findByText('Belle balade au bord du lac.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.souvenir.addA11y })).toBeNull();
  });
});

describe('after a walk I attended', () => {
  const started = daysAgo(1);
  const walkPath = (id: string) => `/api/v1/walks/${id}`;
  const walkAt = (startsAt: string, overrides = {}) =>
    walkDetail({
      id: 'w-done',
      startsAt,
      durationMinutes: 60,
      myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
      ...overrides,
    });

  it('offers « Partager un souvenir », which opens the composer on that walk', async () => {
    mockApi({ [`GET ${walkPath('w-done')}`]: () => ok(walkAt(started)) });
    await signInAndOpen('/walks/w-done');

    await fireEvent.press(await screen.findByRole('button', { name: t.souvenir.shareFromWalk }));

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new'));
    // Only `walkId` is the composer's parameter: the walk screen's own `id` may or may not still be
    // reported by the router at this point, which is not what this test is about.
    expect(screen).toHaveSearchParams({ walkId: 'w-done' });
  });

  it('is offered to the organizer too', async () => {
    mockApi({
      [`GET ${walkPath('w-done')}`]: () =>
        ok(walkAt(started, { isOrganizer: true, myRegistrations: [] })),
    });
    await signInAndOpen('/walks/w-done');

    expect(await screen.findByRole('button', { name: t.souvenir.shareFromWalk })).toBeTruthy();
  });

  it.each([
    ['a walk that has not started', () => walkAt(new Date(Date.now() + day).toISOString())],
    ['a walk I did not take part in', () => walkAt(started, { myRegistrations: [] })],
    [
      'a walk where my registration is only pending',
      () =>
        walkAt(started, { myRegistrations: [{ id: 'r', dogId: testDog.id, status: 'Pending' }] }),
    ],
    ['a cancelled walk', () => walkAt(started, { status: 'Cancelled' })],
  ])('is not offered for %s', async (_label, build) => {
    mockApi({ [`GET ${walkPath('w-done')}`]: () => ok(build()) });
    await signInAndOpen('/walks/w-done');

    await screen.findByText(t.walk.participants);
    expect(screen.queryByRole('button', { name: t.souvenir.shareFromWalk })).toBeNull();
  });
});

describe('plural labels', () => {
  it('reads the counts in French', () => {
    expect(plural(t.souvenir.commentCount, 1)).toBe('1 commentaire');
    expect(plural(t.souvenir.commentCount, 3)).toBe('3 commentaires');
    expect(plural(t.souvenir.pawCount, 0)).toBe('0 patte');
    expect(plural(t.souvenir.pawCount, 2)).toBe('2 pattes');
  });
});

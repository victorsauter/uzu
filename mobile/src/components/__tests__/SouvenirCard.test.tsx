import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { StyleSheet, Text } from 'react-native';
import * as Haptics from 'expo-haptics';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { photoUri } from '@/api/photo';
import type { Souvenir } from '@/api/types';
import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import { format, plural, t } from '@/strings';
import { ThemeProvider, motion } from '@/theme';
import {
  authResponse,
  dogSummary,
  otherDog,
  otherUser,
  photoFixture,
  souvenir,
  testDog,
} from '@/test/fixtures';
import { mockApi, problemResponse } from '@/test/mockApi';

import { SouvenirCard } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});
afterEach(async () => {
  client.clear();
  await act(() => sessionStore.clear());
});

/** The card inside the providers it needs, and a few screens to land on. */
async function renderCard(card: Souvenir, onOpen?: () => void) {
  await sessionStore.set(authResponse());
  return renderRouter(
    {
      index: function Home(): ReactElement {
        return (
          <QueryClientProvider client={client}>
            <SessionProvider>
              <ThemeProvider scheme="light">
                <SafeAreaProvider initialMetrics={metrics}>
                  <SouvenirCard souvenir={card} onOpen={onOpen} />
                </SafeAreaProvider>
              </ThemeProvider>
            </SessionProvider>
          </QueryClientProvider>
        );
      },
      'users/[id]': () => <Text>profile screen</Text>,
      'dogs/[id]': () => <Text>dog screen</Text>,
      'walks/[id]': () => <Text>walk screen</Text>,
    },
    { initialUrl: '/' },
  );
}

const pawLabel = (count: number) => format(t.souvenir.pawA11y, { count });
const pawedLabel = (count: number) => format(t.souvenir.pawedA11y, { count });

/** A response the test settles when it wants. */
function deferred() {
  let settle!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe('SouvenirCard header and menu (mock-up M-Fil)', () => {
  it('draws the « … » menu when the card opens the souvenir, named after the author', async () => {
    await renderCard(souvenir({ author: otherUser }), () => {});
    expect(
      screen.getByRole('button', {
        name: format(t.souvenir.actionsA11y, { name: otherUser.displayName }),
      }),
    ).toBeTruthy();
  });

  it('has no menu on the own screen of the souvenir, which draws its own above the card', async () => {
    await renderCard(souvenir({ author: otherUser }));
    expect(screen.queryByTestId('souvenir-card-menu')).toBeNull();
    expect(
      screen.queryByRole('button', {
        name: format(t.souvenir.actionsA11y, { name: otherUser.displayName }),
      }),
    ).toBeNull();
    // The header keeps its 16 padding on both sides, without the button.
    expect(StyleSheet.flatten(screen.getByTestId('souvenir-header').props.style)).toMatchObject({
      minHeight: 68,
      paddingLeft: 16,
      paddingRight: 16,
    });
  });

  it('puts the dog tags at the right of the row of reactions, one row for all', async () => {
    await renderCard(souvenir({ dogs: [dogSummary(testDog), dogSummary(otherDog)] }), () => {});
    const row = screen.getByTestId('souvenir-reactions');
    const dogs = screen.getByTestId('souvenir-dogs');
    expect(dogs.parent).toBe(row);
    expect(StyleSheet.flatten(dogs.props.style)).toMatchObject({
      flex: 1,
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
    });
  });

  it('draws no dog row when there is no dog tagged', async () => {
    await renderCard(souvenir({ dogs: [] }), () => {});
    expect(screen.queryByTestId('souvenir-dogs')).toBeNull();
  });
});

describe('SouvenirCard', () => {
  it('shows the author, how long ago, the linked walk, the text, the dogs and the counts', async () => {
    await renderCard(
      souvenir({
        author: otherUser,
        walk: { id: 'w1', title: 'Tour du lac', startsAt: '2026-11-20T09:00:00Z' },
        dogs: [dogSummary(testDog), dogSummary(otherDog)],
        pawCount: 3,
        commentCount: 2,
        createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      }),
    );

    expect(screen.getByText(otherUser.displayName)).toBeTruthy();
    expect(screen.getByText('Il y a 5 min')).toBeTruthy();
    expect(screen.getByText(format(t.souvenir.onWalk, { title: 'Tour du lac' }))).toBeTruthy();
    expect(screen.getByText('Belle balade au bord du lac.')).toBeTruthy();
    expect(screen.getByRole('button', { name: testDog.name })).toBeTruthy();
    expect(screen.getByRole('button', { name: otherDog.name })).toBeTruthy();
    expect(screen.getByRole('button', { name: pawLabel(3) })).toBeTruthy();
    expect(screen.getByLabelText(plural(t.souvenir.commentCount, 2))).toBeTruthy();
  });

  it('shows one photo large and several in a grid', async () => {
    await renderCard(souvenir({ photos: [photoFixture(1)] }));
    expect(screen.getAllByTestId('photo-thumbnail')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: format(t.photo.openPhoto, { index: 1, total: 1 }) }),
    ).toBeTruthy();
    screen.unmount();

    await renderCard(souvenir({ photos: [photoFixture(1), photoFixture(2), photoFixture(3)] }));
    expect(screen.getAllByTestId('photo-thumbnail')).toHaveLength(3);
  });

  it('requests the 640 px thumbnail for one photo and the 384 px variant for a grid, with the preview', async () => {
    const withVariants = (n: number) => ({
      ...photoFixture(n),
      smallThumbnailUrl: `/photos/small-${n}.webp`,
      placeholder: `HASH${n}`,
    });
    await renderCard(souvenir({ photos: [withVariants(1)] }));
    const single = screen.getByTestId('photo-thumbnail');
    expect(single.props.source.uri).toBe(photoUri('/photos/thumb-1.jpg'));
    expect(single.props.placeholder).toEqual({ thumbhash: 'HASH1' });
    screen.unmount();

    await renderCard(souvenir({ photos: [withVariants(1), withVariants(2)] }));
    const tiles = screen.getAllByTestId('photo-thumbnail');
    expect(tiles.map((tile) => tile.props.source.uri)).toEqual([
      photoUri('/photos/small-1.webp'),
      photoUri('/photos/small-2.webp'),
    ]);
    expect(tiles[1]!.props.placeholder).toEqual({ thumbhash: 'HASH2' });
  });

  it('flags a « Amis seulement » souvenir, and says nothing for one open to every member', async () => {
    await renderCard(souvenir({ audience: 'Friends' }));
    expect(screen.getByText(t.souvenir.friendsOnly)).toBeTruthy();
    screen.unmount();

    await renderCard(souvenir({ audience: 'Members' }));
    expect(screen.queryByText(t.souvenir.friendsOnly)).toBeNull();
  });

  it('opens the page of a tagged dog when its chip is pressed', async () => {
    await renderCard(souvenir({ dogs: [dogSummary(testDog)] }));

    await fireEvent.press(screen.getByRole('button', { name: testDog.name }));
    expect(screen).toHavePathname(`/dogs/${testDog.id}`);
  });

  it('opens the linked walk when its title is pressed', async () => {
    await renderCard(
      souvenir({ walk: { id: 'w1', title: 'Tour du lac', startsAt: '2026-11-20T09:00:00Z' } }),
    );

    await fireEvent.press(
      screen.getByRole('button', {
        name: format(t.souvenir.openWalkA11y, { title: 'Tour du lac' }),
      }),
    );
    expect(screen).toHavePathname('/walks/w1');
  });

  it('opens the profile of its author', async () => {
    await renderCard(souvenir());
    // One link for a screen reader: the name. The avatar opens the profile too, hidden from it.
    const avatar = screen.getByTestId('souvenir-avatar', { includeHiddenElements: true });
    expect(avatar.props.accessible).toBe(false);
    expect(avatar.props.accessibilityElementsHidden).toBe(true);
    await fireEvent.press(
      screen.getByRole('button', {
        name: format(t.souvenir.authorA11y, { name: otherUser.displayName }),
      }),
    );
    expect(screen).toHavePathname(`/users/${otherUser.id}`);
  });

  it('opens the souvenir from its text and its comments count, when it can be opened', async () => {
    const onOpen = jest.fn();
    await renderCard(souvenir({ commentCount: 4 }), onOpen);

    await fireEvent.press(screen.getByText('Belle balade au bord du lac.'));
    await fireEvent.press(
      screen.getByRole('button', {
        name: `${plural(t.souvenir.commentCount, 4)}. ${t.souvenir.openComments}`,
      }),
    );
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('opens the souvenir from anywhere on the card, without grouping its controls', async () => {
    const onOpen = jest.fn();
    await renderCard(souvenir({ dogs: [dogSummary(testDog)], photos: [photoFixture(1)] }), onOpen);

    await fireEvent.press(screen.getByTestId('souvenir-card'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    // The card is not one button: the controls inside stay reachable one by one.
    expect(screen.getByRole('button', { name: testDog.name })).toBeTruthy();
    expect(screen.getByRole('button', { name: pawLabel(0) })).toBeTruthy();

    // A control of its own does what it says, not « open the souvenir ».
    await fireEvent.press(screen.getByRole('button', { name: testDog.name }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('is not a target on the own screen of the souvenir (no onOpen)', async () => {
    await renderCard(souvenir());
    await fireEvent.press(screen.getByTestId('souvenir-card'));
    expect(screen).toHavePathname('/');
  });

  it('draws its photos edge to edge: no corner radius on the single photo', async () => {
    await renderCard(souvenir({ photos: [photoFixture(1)] }));
    const target = screen.getByRole('button', {
      name: format(t.photo.openPhoto, { index: 1, total: 1 }),
    });
    expect(StyleSheet.flatten(target.props.style as never).borderRadius).toBeUndefined();
  });

  describe('the paw', () => {
    const path = `/api/v1/souvenirs/${souvenir().id}/paw`;

    it('shows at once, before the server answers, and stays once it did', async () => {
      const answer = deferred();
      const { calls } = mockApi({ [`PUT ${path}`]: () => answer.promise });
      await renderCard(souvenir({ pawCount: 2 }));

      await fireEvent.press(screen.getByRole('button', { name: pawLabel(2) }));

      // The request has not been answered: the paw and the count are already there.
      expect(screen.getByRole('button', { name: pawedLabel(3) })).toBeTruthy();
      await waitFor(() => expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1));

      await act(async () => answer.settle(new Response(null, { status: 204 })));
      expect(screen.getByRole('button', { name: pawedLabel(3) })).toBeTruthy();
      expect(screen.queryByText(t.errors.server)).toBeNull();
    });

    it('rolls back and says why when the server refuses', async () => {
      const answer = deferred();
      mockApi({ [`PUT ${path}`]: () => answer.promise });
      await renderCard(souvenir({ pawCount: 2 }));

      await fireEvent.press(screen.getByRole('button', { name: pawLabel(2) }));
      expect(screen.getByRole('button', { name: pawedLabel(3) })).toBeTruthy();

      await act(async () => answer.settle(problemResponse(500, 'server.error')));

      expect(await screen.findByRole('button', { name: pawLabel(2) })).toBeTruthy();
      expect(screen.getByText(t.errors.server)).toBeTruthy();
    });

    it('takes the paw back with DELETE, and rolls that back too on an error', async () => {
      const answer = deferred();
      const { calls } = mockApi({ [`DELETE ${path}`]: () => answer.promise });
      await renderCard(souvenir({ pawCount: 3, pawedByMe: true }));

      await fireEvent.press(screen.getByRole('button', { name: pawedLabel(3) }));
      expect(screen.getByRole('button', { name: pawLabel(2) })).toBeTruthy();
      await waitFor(() => expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1));

      await act(async () => answer.settle(problemResponse(404, 'souvenir.not_found')));
      expect(await screen.findByRole('button', { name: pawedLabel(3) })).toBeTruthy();
      expect(screen.getByText(t.errors['souvenir.not_found'])).toBeTruthy();
    });

    it('ignores a second tap while the first request is under way', async () => {
      const answer = deferred();
      const { calls } = mockApi({ [`PUT ${path}`]: () => answer.promise });
      await renderCard(souvenir({ pawCount: 0 }));

      await fireEvent.press(screen.getByRole('button', { name: pawLabel(0) }));
      await fireEvent.press(screen.getByRole('button', { name: pawedLabel(1) }));
      await act(async () => answer.settle(new Response(null, { status: 204 })));

      expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    });

    describe('on a photo', () => {
      const openLabel = (index: number, total: number) =>
        format(t.photo.openPhoto, { index, total });
      const doubleTap = async (name: string) => {
        const photo = screen.getByRole('button', { name });
        await fireEvent.press(photo);
        await fireEvent.press(photo);
      };
      // Decoration for a screen reader: hidden from it, but there.
      const stamps = () => screen.queryAllByTestId('paw-stamp', { includeHiddenElements: true });
      const given = () =>
        jest.mocked(Haptics.impactAsync).mock.calls.filter(([k]) => k === 'medium');

      beforeEach(() => {
        jest.mocked(Haptics.impactAsync).mockClear();
        jest.mocked(Haptics.selectionAsync).mockClear();
      });

      it('gives the paw with a double tap: stamp, count at once, request, medium impact', async () => {
        const { calls } = mockApi({ [`PUT ${path}`]: () => new Response(null, { status: 204 }) });
        await renderCard(souvenir({ pawCount: 2, photos: [photoFixture(1)] }));

        await doubleTap(openLabel(1, 1));

        expect(stamps()).toHaveLength(1);
        expect(screen.getByRole('button', { name: pawedLabel(3) })).toBeTruthy();
        expect(given()).toHaveLength(1);
        await waitFor(() => expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1));
        // A double tap is not a tap: the viewer stays closed.
        const start = Date.now();
        await waitFor(() =>
          expect(Date.now() - start).toBeGreaterThanOrEqual(motion.doubleTapWindow + 50),
        );
        expect(screen.queryByLabelText(t.photo.viewerLabel)).toBeNull();
      });

      it('works on a photo of a grid, and stamps that photo only', async () => {
        mockApi({ [`PUT ${path}`]: () => new Response(null, { status: 204 }) });
        await renderCard(souvenir({ pawCount: 0, photos: [photoFixture(1), photoFixture(2)] }));

        await doubleTap(openLabel(2, 2));

        expect(stamps()).toHaveLength(1);
        expect(screen.getByRole('button', { name: pawedLabel(1) })).toBeTruthy();
      });

      it('stamps again on a photo already pawed, without taking the paw back', async () => {
        const { calls } = mockApi({});
        await renderCard(souvenir({ pawCount: 3, pawedByMe: true, photos: [photoFixture(1)] }));

        await doubleTap(openLabel(1, 1));

        expect(stamps()).toHaveLength(1);
        expect(screen.getByRole('button', { name: pawedLabel(3) })).toBeTruthy();
        expect(given()).toHaveLength(1);
        expect(calls).toHaveLength(0);
      });

      it('takes the stamp off after a moment', async () => {
        mockApi({ [`PUT ${path}`]: () => new Response(null, { status: 204 }) });
        await renderCard(souvenir({ photos: [photoFixture(1)] }));
        await doubleTap(openLabel(1, 1));
        expect(stamps()).toHaveLength(1);

        await waitFor(() => expect(stamps()).toHaveLength(0), {
          timeout: motion.pawStamp.hold + motion.durations.fade + 1500,
        });
      });

      it('keeps a single tap opening the viewer, with no paw', async () => {
        const { calls } = mockApi({});
        await renderCard(souvenir({ photos: [photoFixture(1)] }));

        await fireEvent.press(screen.getByRole('button', { name: openLabel(1, 1) }));

        expect(await screen.findByLabelText(t.photo.viewerLabel)).toBeTruthy();
        expect(stamps()).toHaveLength(0);
        expect(calls).toHaveLength(0);
        expect(given()).toHaveLength(0);
      });

      it('shows the failure of the request next to the paw button, as for a tap on it', async () => {
        mockApi({ [`PUT ${path}`]: () => problemResponse(500, 'server.error') });
        await renderCard(souvenir({ pawCount: 2, photos: [photoFixture(1)] }));

        await doubleTap(openLabel(1, 1));

        expect(await screen.findByText(t.errors.server)).toBeTruthy();
        expect(screen.getByRole('button', { name: pawLabel(2) })).toBeTruthy();
      });
    });

    it('asks for a medium impact when the button gives the paw, a selection when it takes it back', async () => {
      mockApi({
        [`PUT ${path}`]: () => new Response(null, { status: 204 }),
        [`DELETE ${path}`]: () => new Response(null, { status: 204 }),
      });
      jest.mocked(Haptics.impactAsync).mockClear();
      jest.mocked(Haptics.selectionAsync).mockClear();
      await renderCard(souvenir({ pawCount: 0 }));

      await fireEvent.press(screen.getByRole('button', { name: pawLabel(0) }));
      expect(Haptics.impactAsync).toHaveBeenLastCalledWith('medium');
      expect(Haptics.selectionAsync).not.toHaveBeenCalled();

      // Once the request is answered the button takes the next tap.
      await fireEvent.press(
        await screen.findByRole('button', { name: pawedLabel(1), busy: false }),
      );
      await waitFor(() => expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1));
    });

    it('draws the count in tabular digits, so that it does not shift when it changes', async () => {
      await renderCard(souvenir({ pawCount: 8 }));
      const count = screen.getByText('8');
      expect(StyleSheet.flatten(count.props.style as never).fontVariant).toEqual(['tabular-nums']);
    });
  });
});

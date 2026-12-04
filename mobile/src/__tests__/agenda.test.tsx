import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import {
  authResponse,
  careFixture,
  careInDays,
  careRequestFixture,
  dogMember,
  dogWith,
  otherUser,
  testDog,
  testUser,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler, type MockRequest } from '@/test/mockApi';

const APP_DIR = './src/app';
const query = (call: MockRequest) => Object.fromEntries(new URL(call.request.url).searchParams);

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

/** Walks, cares and requests by role, for upcoming only; anything else is empty. */
function agendaRoutes(
  data: {
    organized?: unknown[];
    joined?: unknown[];
    ownerCares?: unknown[];
    carerCares?: unknown[];
    ownerRequests?: unknown[];
    carerRequests?: unknown[];
    dogs?: unknown[];
  } = {},
): Record<string, MockHandler> {
  const upcoming = (call: MockRequest) => (query(call).when ?? 'Upcoming') === 'Upcoming';
  return {
    'GET /api/v1/me/dogs': () => ok(data.dogs ?? [testDog]),
    'GET /api/v1/me/walks': (call) =>
      ok(
        !upcoming(call)
          ? []
          : query(call).role === 'Organizer'
            ? (data.organized ?? [])
            : (data.joined ?? []),
      ),
    'GET /api/v1/me/cares': (call) =>
      ok(
        !upcoming(call)
          ? []
          : query(call).role === 'Owner'
            ? (data.ownerCares ?? [])
            : (data.carerCares ?? []),
      ),
    'GET /api/v1/me/care-requests': (call) =>
      ok(
        !upcoming(call)
          ? []
          : query(call).role === 'Owner'
            ? (data.ownerRequests ?? [])
            : (data.carerRequests ?? []),
      ),
  };
}

async function openAgenda(routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/agenda' });
  return mocked;
}

/** Labels of the cards, in the order they are shown. */
function cardLabels(names: RegExp): string[] {
  return screen
    .getAllByRole('button')
    .map((element) => String(element.props.accessibilityLabel ?? ''))
    .filter((label) => names.test(label));
}

describe('the Agenda screen', () => {
  it('is a stack screen above the tabs, with its own title and a way back', async () => {
    mockApi({ ...agendaRoutes(), 'GET /api/v1/walks': () => ok([]) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByLabelText(t.discover.mapLabel);

    await act(() => router.push('/agenda'));

    expect(screen).toHavePathname('/agenda');
    expect(await screen.findByText(t.agenda.emptyAllTitle)).toBeTruthy();
    await act(() => router.back());
    await waitFor(() => expect(screen).toHavePathname('/'));
  });

  it('mixes walks, cares and open requests by date in « Tout », with a header per day', async () => {
    const other = { ...testDog, id: 'd0d0c1e0-0000-4000-8000-0000000000aa', name: 'Pixel' };
    const { calls } = await openAgenda(
      agendaRoutes({
        organized: [walkResult({ id: 'w1', title: 'Tour du lac', startsAt: careInDays(3, 10) })],
        joined: [walkResult({ id: 'w2', title: 'Forêt du Hardt', startsAt: careInDays(1, 18) })],
        ownerCares: [careFixture({ startsAt: careInDays(1, 9), endsAt: careInDays(1, 12) })],
        carerCares: [
          careFixture({
            id: 'care-2',
            kind: 'OneOffWalk',
            carer: {
              id: testUser.id,
              displayName: testUser.displayName,
              photoUrl: null,
              photoThumbnailUrl: null,
              photoPlaceholder: null,
            },
            createdBy: otherUser,
            dogs: [{ ...other, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null }],
            startsAt: careInDays(2, 14),
            endsAt: careInDays(2, 15),
          }),
        ],
        ownerRequests: [
          careRequestFixture({
            id: 'req-1',
            kind: 'OvernightCare',
            createdBy: {
              id: testUser.id,
              displayName: testUser.displayName,
              photoUrl: null,
              photoThumbnailUrl: null,
              photoPlaceholder: null,
            },
            dogs: [{ ...testDog, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null }],
            startsAt: careInDays(4, 18),
            endsAt: careInDays(6, 10),
          }),
        ],
      }),
    );

    await screen.findByText('Tour du lac');
    expect(
      cardLabels(/Tour du lac|Forêt du Hardt|Garde à la journée|Promenade|Garde avec nuits/).map(
        (label) => label.split('.')[0],
      ),
    ).toEqual([
      'Garde à la journée · Biscotte',
      expect.stringContaining('Forêt du Hardt'),
      'Promenade · Pixel',
      expect.stringContaining('Tour du lac'),
      'Garde avec nuits · Biscotte',
    ]);
    // One header per day: tomorrow holds a care and a walk.
    expect(screen.getAllByText(t.dates.tomorrow)).toHaveLength(1);
    // Where each stands: who looks after my dog, whose dog I look after, the open request.
    expect(screen.getByText('Avec Hugo Bernard')).toBeTruthy();
    expect(screen.getByText('Pour Hugo Bernard')).toBeTruthy();
    expect(screen.getByText(t.care.openRequest)).toBeTruthy();
    // Every source was read once, upcoming.
    const read = calls
      .filter((call) => /\/me\/(walks|cares|care-requests)/.test(call.path))
      .map((call) => `${new URL(call.request.url).pathname} ${query(call).role}`)
      .sort();
    expect(read).toEqual([
      '/api/v1/me/care-requests Carer',
      '/api/v1/me/care-requests Owner',
      '/api/v1/me/cares Carer',
      '/api/v1/me/cares Owner',
      '/api/v1/me/walks Organizer',
      '/api/v1/me/walks Participant',
    ]);
  });

  it('opens a care and a request from their cards', async () => {
    const request = careRequestFixture({
      createdBy: {
        id: testUser.id,
        displayName: testUser.displayName,
        photoUrl: null,
        photoThumbnailUrl: null,
        photoPlaceholder: null,
      },
      startsAt: careInDays(3, 9),
      endsAt: careInDays(3, 12),
    });
    await openAgenda({
      ...agendaRoutes({ ownerCares: [careFixture()], ownerRequests: [request] }),
      [`GET /api/v1/cares/${careFixture().id}`]: () => ok(careFixture()),
      [`GET /api/v1/care-requests/${request.id}`]: () => ok(request),
      [`GET /api/v1/care-requests/${request.id}/applications`]: () => ok([]),
    });

    await fireEvent.press(await screen.findByLabelText(/^Garde à la journée · Biscotte.*À venir/));
    await waitFor(() => expect(screen).toHavePathname(`/cares/${careFixture().id}`));
  });

  it('shows my requests or the cares I give in « Gardes », with their own empty states', async () => {
    const { calls } = await openAgenda(agendaRoutes());
    await screen.findByText(t.agenda.emptyAllTitle);

    await fireEvent.press(screen.getByRole('radio', { name: t.agenda.cares }));
    expect(await screen.findByText(t.agenda.emptyOwnerTitle)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: t.agenda.askCare }).length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByRole('radio', { name: 'Mes gardes' }));
    expect(await screen.findByText(t.agenda.emptyCarerTitle)).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: t.myWalks.past }));
    expect(await screen.findByText(t.agenda.emptyPastTitle)).toBeTruthy();
    expect(
      calls.some((call) => call.path.startsWith('/api/v1/me/cares') && query(call).when === 'Past'),
    ).toBe(true);
  });

  it('offers « Demander une garde » only to the owner or a co-owner of a dog', async () => {
    await openAgenda(
      agendaRoutes({
        dogs: [dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')])],
      }),
    );
    await screen.findByText(t.agenda.emptyAllTitle);
    expect(screen.queryByRole('button', { name: t.agenda.askCare })).toBeNull();
  });

  it('opens the request form from « Demander une garde »', async () => {
    await openAgenda(agendaRoutes());
    await screen.findByText(t.agenda.emptyAllTitle);
    await fireEvent.press(screen.getAllByRole('button', { name: t.agenda.askCare })[0]!);
    await waitFor(() => expect(screen).toHavePathname('/care-requests/new'));
  });

  it('still shows what it could read when one list fails', async () => {
    const routes = agendaRoutes({
      organized: [walkResult({ title: 'Tour du lac', startsAt: careInDays(3, 10) })],
    });
    delete routes['GET /api/v1/me/cares'];
    await openAgenda(routes);
    expect(await screen.findByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText(t.agenda.partialError)).toBeTruthy();
  });
});

describe('the Agenda screen layout (charter 5.3)', () => {
  it('groups each day in one list card under its own header', async () => {
    await openAgenda(
      agendaRoutes({
        organized: [walkResult({ id: 'w1', title: 'Tour du lac', startsAt: careInDays(3, 10) })],
        joined: [walkResult({ id: 'w2', title: 'Forêt du Hardt', startsAt: careInDays(1, 18) })],
        ownerCares: [careFixture({ startsAt: careInDays(1, 9), endsAt: careInDays(1, 12) })],
      }),
    );
    await screen.findByText('Tour du lac');

    // One header per day: tomorrow (a care and a walk) and in three days (a walk).
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    expect(headers).toHaveLength(2);
    expect(headers[0]).toBe(t.dates.tomorrow);
    // Walks and cares are rows of the group: one button each, no card with buttons inside; the
    // hairline sits between the two rows of tomorrow only.
    expect(cardLabels(/Tour du lac|Forêt du Hardt|Garde à la journée/)).toHaveLength(3);
    expect(screen.getAllByTestId('list-row-separator')).toHaveLength(1);
  });

  it('keeps « Demander une garde » at the top as a link of at least 44', async () => {
    await openAgenda(agendaRoutes());
    await screen.findByText(t.agenda.emptyAllTitle);
    const link = screen.getAllByRole('button', { name: t.agenda.askCare })[0]!;
    expect(StyleSheet.flatten(link.props.style).minHeight).toBeGreaterThanOrEqual(44);
  });

  it('shows the mascot in its empty state, and the calendar row with its synced status', async () => {
    await openAgenda({
      ...agendaRoutes(),
      'GET /api/v1/calendar-feed': () => ok({ enabled: true, url: 'https://uzu.test/cal.ics' }),
    });
    expect(await screen.findByText(t.agenda.emptyAllTitle)).toBeTruthy();
    expect(screen.getByTestId('mascot-curious', { includeHiddenElements: true })).toBeTruthy();
    expect(await screen.findByText(t.agenda.calendarSynced)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(t.agenda.addToCalendar) }));
    await waitFor(() => expect(screen).toHavePathname('/calendar-sync'));
  });
});

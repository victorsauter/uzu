import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import { authResponse, carerProfile, careFixture, testUser, walkResult } from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';
import { borderWidths, lightColors, radii, statusDot } from '@/theme/tokens';

const APP_DIR = './src/app';
const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const roleOf = (call: { request: Request }) => new URL(call.request.url).searchParams.get('role');

afterEach(async () => {
  await act(() => sessionStore.clear());
});

function routes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    'GET /api/v1/walks': () => ok([]),
    'GET /api/v1/feed': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
    'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
    ...extra,
  };
}

async function openAt(url: string, extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi(routes(extra));
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const button = () => screen.findByTestId('agenda-button');

describe.each([
  ['Carte', '/'],
  ['Fil', '/feed'],
  ['Discussions', '/inbox'],
  ['Profil', '/profile'],
])('the calendar button on %s', (_tab, url) => {
  it('is named « Agenda », has no dot with nothing soon, and opens the Agenda', async () => {
    await openAt(url);
    const agenda = await button();

    expect(agenda).toHaveAccessibleName(t.agenda.buttonA11y);
    expect(agenda.props.accessibilityRole).toBe('button');
    expect(screen.queryByTestId('agenda-dot')).toBeNull();
    await fireEvent.press(agenda);
    await waitFor(() => expect(screen).toHavePathname('/agenda'));
  });

  it('shows a dot and says so when a walk starts within 24 hours', async () => {
    await openAt(url, {
      'GET /api/v1/me/walks': (call) =>
        ok(roleOf(call) === 'Organizer' ? [walkResult({ startsAt: inHours(5) })] : []),
    });

    expect(await screen.findByLabelText(t.agenda.soonA11y)).toBeTruthy();
    expect(screen.getByTestId('agenda-dot')).toBeTruthy();
  });
});

describe('the dot of the calendar button', () => {
  it('follows the 24-hour rule for a care too: shown for one in 3 hours', async () => {
    await openAt('/feed', {
      'GET /api/v1/me/cares': (call) =>
        ok(
          roleOf(call) === 'Owner'
            ? [careFixture({ startsAt: inHours(3), endsAt: inHours(6) })]
            : [],
        ),
    });
    expect(await screen.findByLabelText(t.agenda.soonA11y)).toBeTruthy();
  });

  it.each([
    ['a walk in two days', { startsAt: inHours(48) }],
    ['a walk already started', { startsAt: inHours(-2) }],
    ['a cancelled walk in an hour', { startsAt: inHours(1), status: 'Cancelled' as const }],
  ])('is absent for %s', async (_name, walk) => {
    const { calls } = await openAt('/feed', {
      'GET /api/v1/me/walks': () => ok([walkResult(walk)]),
    });
    const agenda = await button();
    await waitFor(() =>
      expect(calls.filter((call) => call.path.startsWith('/api/v1/me/walks')).length).toBe(2),
    );
    expect(agenda).toHaveAccessibleName(t.agenda.buttonA11y);
    expect(screen.queryByTestId('agenda-dot')).toBeNull();
  });

  it('reads the Agenda queries once: one request per list', async () => {
    const { calls } = await openAt('/');
    await button();
    await act(async () => {});
    const asked = (path: string) => calls.filter((call) => call.path.startsWith(path)).length;
    expect(asked('/api/v1/me/walks')).toBe(2);
    expect(asked('/api/v1/me/cares')).toBe(2);
  });
});

describe('the look of the calendar button', () => {
  it('is a round tonal button in a header (feed), on the primarySoft circle', async () => {
    await openAt('/feed');
    const face = await screen.findByTestId('agenda-button-face');

    const circle = StyleSheet.flatten(
      (face.children[0] as unknown as ReactTestInstance).props.style,
    );
    expect(circle.backgroundColor).toBe(lightColors.primarySoft);
    expect(circle.borderRadius).toBe(circle.width / 2);
    expect(circle.width).toBeGreaterThanOrEqual(44);
  });

  it('keeps the dot on the tokens: size, ring and corner', async () => {
    await openAt('/feed', {
      'GET /api/v1/me/walks': (call) =>
        ok(roleOf(call) === 'Organizer' ? [walkResult({ startsAt: inHours(5) })] : []),
    });
    const dot = StyleSheet.flatten((await screen.findByTestId('agenda-dot')).props.style);

    expect(dot).toMatchObject({
      width: statusDot.size,
      height: statusDot.size,
      top: statusDot.inset,
      right: statusDot.inset,
      borderWidth: borderWidths.control,
      borderRadius: radii.pill,
    });
  });
});

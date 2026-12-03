import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { formatExactMoment } from '@/lib/dates';
import { isFreeSigningBuild } from '@/lib/freeSigning';
import { EXPIRY_REMINDER_ID } from '@/notifications/expiryReminder';
import { format, t } from '@/strings';
import { authResponse, carerProfile, testDog, testUser } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';
import { provisioningProfile } from '@/test/provisioningProfile';

jest.mock('@/lib/config', () => ({
  config: {
    apiUrl: 'http://api.test',
    demo: true,
    devLogin: true,
    defaultCenter: { latitude: 47.5339, longitude: 7.1844 },
  },
}));

jest.mock('@/lib/freeSigning', () => ({ isFreeSigningBuild: jest.fn(() => true) }));

const mockBundle: { profile: Uint8Array | null; opened: number } = { profile: null, opened: 0 };
jest.mock('expo-file-system', () => ({
  Paths: { bundle: 'file:///Uzu.app' },
  File: class {
    constructor() {
      mockBundle.opened += 1;
    }
    get exists() {
      return mockBundle.profile !== null;
    }
    async bytes() {
      return mockBundle.profile;
    }
  },
}));

type NotificationsMock = typeof import('expo-notifications') & {
  __reset(): void;
  __state: { scheduled: Map<string, unknown> };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the mock of jest.setup.ts
const notifications = require('expo-notifications') as NotificationsMock;

const APP_DIR = './src/app';
const HOUR = 60 * 60 * 1000;

/** A profile expiring in `hours` hours from now (whole seconds, as in a real one). */
function expiresIn(hours: number): Date {
  const expiry = new Date(Math.floor((Date.now() + hours * HOUR) / 1000) * 1000);
  mockBundle.profile = provisioningProfile(
    `<date>${expiry.toISOString().replace('.000Z', 'Z')}</date>`,
  );
  return expiry;
}

const bannerText = (expiry: Date) =>
  format(t.signingExpiry.bannerMessage, { when: formatExactMoment(expiry) });
const signInLine = (expiry: Date) =>
  format(t.signingExpiry.signInLine, { when: formatExactMoment(expiry) });

function routes() {
  return mockApi({
    'GET /api/v1/dev/demo-data': () => ok({ present: false }),
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
  });
}

beforeEach(() => {
  notifications.__reset();
  jest.mocked(isFreeSigningBuild).mockReturnValue(true);
  mockBundle.profile = null;
  mockBundle.opened = 0;
});

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe('a free-signing build', () => {
  it('writes on the sign-in screen until when it works, and schedules the reminder', async () => {
    const expiry = expiresIn(6 * 24);
    routes();
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    expect(await screen.findByText(signInLine(expiry))).toBeTruthy();
    expect(screen.queryByTestId('signing-expiry-banner')).toBeNull();
    await waitFor(() =>
      expect([...notifications.__state.scheduled.keys()]).toEqual([EXPIRY_REMINDER_ID]),
    );
  });

  it('shows the banner on the sign-in screen in the last two days, and dismisses it', async () => {
    const expiry = expiresIn(30);
    routes();
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    expect(await screen.findByText(bannerText(expiry))).toBeTruthy();
    expect(screen.getByText(signInLine(expiry))).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.signingExpiry.dismiss }));
    expect(screen.queryByText(bannerText(expiry))).toBeNull();
    // The permanent line is not part of the banner.
    expect(screen.getByText(signInLine(expiry))).toBeTruthy();
  });

  it('shows the banner when signed in, with the tab bar still there', async () => {
    const expiry = expiresIn(30);
    routes();
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    expect(await screen.findByText(bannerText(expiry))).toBeTruthy();
    expect(screen.getByTestId('create-tab-button')).toBeTruthy();
  });

  it('shows the banner inside a screen presented as a modal sheet too', async () => {
    const expiry = expiresIn(30);
    routes();
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/edit-profile' });
    // The one of the root layout, and the one of the sheet that covers it.
    await waitFor(() =>
      expect(screen.getAllByText(bannerText(expiry), { includeHiddenElements: true })).toHaveLength(
        2,
      ),
    );
  });

  it('keeps silent without a profile (simulator, Expo Go)', async () => {
    routes();
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    await screen.findByText(t.auth.devLoginSection);
    await waitFor(() => expect(mockBundle.opened).toBe(1));
    await act(async () => undefined);
    expect(screen.queryByTestId('signing-expiry-banner')).toBeNull();
    expect(screen.queryByText(/Application utilisable/)).toBeNull();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('any other build', () => {
  it('reads no profile, shows nothing and asks nothing', async () => {
    jest.mocked(isFreeSigningBuild).mockReturnValue(false);
    expiresIn(30);
    routes();
    await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    await screen.findByText(t.auth.devLoginSection);
    await act(async () => undefined);
    expect(mockBundle.opened).toBe(0);
    expect(screen.queryByTestId('signing-expiry-banner')).toBeNull();
    expect(screen.queryByText(/Application utilisable/)).toBeNull();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

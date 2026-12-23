import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, Linking, Platform, Share } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import { authResponse, jsonResponse, problemResponse, testUser } from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

const APP_DIR = './src/app';
const FEED = '/api/v1/calendar-feed';
const RESET = '/api/v1/calendar-feed/reset';

const TOKEN = 'TOKEN-PLACEHOLDER';
const httpsUrl = `https://api.uzu.test/api/v1/calendar/${TOKEN}.ics`;
const webcalUrl = `webcal://api.uzu.test/api/v1/calendar/${TOKEN}.ics`;
const googleUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`;
const createdAt = '2026-11-20T09:00:00Z';

const off = { enabled: false, url: null, webcalUrl: null, createdAt: null };
const on = { enabled: true, url: httpsUrl, webcalUrl, createdAt };
const rotatedUrl = `https://api.uzu.test/api/v1/calendar/NEW-${TOKEN}.ics`;
const rotated = { ...on, url: rotatedUrl, webcalUrl: rotatedUrl.replace('https:', 'webcal:') };

function routes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    ...extra,
  };
}

async function openAt(url: string, extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi(routes(extra));
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const button = (name: string) => screen.getByRole('button', { name });
const feedCalls = (calls: { method: string; path: string }[], method: string, path = FEED) =>
  calls.filter((call) => call.method === method && call.path === path).length;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('the Agenda entry', () => {
  it('is shown, with no status while the feed is off, and opens the screen', async () => {
    await openAt('/agenda', { [`GET ${FEED}`]: () => ok(off) });

    const entry = await screen.findByRole('button', { name: t.agenda.addToCalendar });
    expect(screen.queryByText(t.agenda.calendarSynced)).toBeNull();
    await fireEvent.press(entry);

    await waitFor(() => expect(screen).toHavePathname('/calendar-sync'));
    expect(await screen.findByText(t.calendarSync.intro)).toBeTruthy();
  });

  it('shows the status line when the feed is on', async () => {
    await openAt('/agenda', { [`GET ${FEED}`]: () => ok(on) });
    expect(await screen.findByText(t.agenda.calendarSynced)).toBeTruthy();
    // The row is one element: the status is read with its title.
    expect(button(`${t.agenda.addToCalendar}, ${t.agenda.calendarSynced}`)).toBeTruthy();
  });

  it('stays usable when the feed cannot be read', async () => {
    await openAt('/agenda', { [`GET ${FEED}`]: () => problemResponse(500, 'boom') });
    expect(await screen.findByRole('button', { name: t.agenda.addToCalendar })).toBeTruthy();
    expect(screen.queryByText(t.agenda.calendarSynced)).toBeNull();
  });
});

describe('the Calendar screen', () => {
  it('explains what appears in the calendar and keeps the link private', async () => {
    await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(off) });

    expect(await screen.findByText(t.calendarSync.intro)).toBeTruthy();
    for (const point of t.calendarSync.points) expect(screen.getByText(point)).toBeTruthy();
    expect(screen.getByText(t.calendarSync.privacyNote)).toBeTruthy();
    // Nothing to reset or stop while the feed is off.
    expect(screen.queryByRole('button', { name: t.calendarSync.reset })).toBeNull();
    expect(screen.queryByRole('button', { name: t.calendarSync.stop })).toBeNull();
    expect(screen.queryByText(/Synchronisation activée/)).toBeNull();
  });

  it('shows a loading state, then an error with a retry', async () => {
    let failing = true;
    await openAt('/calendar-sync', {
      [`GET ${FEED}`]: () => (failing ? problemResponse(408, 'timeout') : ok(off)),
    });
    expect(await screen.findByRole('button', { name: t.common.retry })).toBeTruthy();

    failing = false;
    await press(t.common.retry);
    expect(await screen.findByText(t.calendarSync.intro)).toBeTruthy();
  });

  describe('on iOS', () => {
    it('enables the feed, then opens the webcal address', async () => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
      const { calls } = await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(off),
        [`POST ${FEED}`]: () => ok(on),
      });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.subscribeApple);

      await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
      expect(open).toHaveBeenCalledWith(webcalUrl);
      expect(feedCalls(calls, 'POST')).toBe(1);
      // Now on: the date and both destructive actions appear.
      expect(await screen.findByText('Synchronisation activée le 20 novembre.')).toBeTruthy();
    });

    it('does not enable again when the feed is already on', async () => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
      const { calls } = await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.subscribeApple);

      await waitFor(() => expect(open).toHaveBeenCalledWith(webcalUrl));
      expect(feedCalls(calls, 'POST')).toBe(0);
    });

    it('offers the Google address as a second action', async () => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
      await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.addGoogle);

      await waitFor(() => expect(open).toHaveBeenCalledWith(googleUrl));
    });

    it('falls back to « Partager le lien » when the address cannot be opened', async () => {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no app'));
      const share = jest
        .spyOn(Share, 'share')
        .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
      await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.subscribeApple);

      expect(await screen.findByText(t.calendarSync.openFailed)).toBeTruthy();
      // Two « Partager le lien » now: the permanent one and the one of the notice.
      expect(screen.getAllByRole('button', { name: t.calendarSync.share })).toHaveLength(2);
      await fireEvent.press(screen.getAllByRole('button', { name: t.calendarSync.share })[1]!);
      await waitFor(() => expect(share).toHaveBeenCalledWith({ message: httpsUrl }));
    });
  });

  describe('on Android', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });

    it('enables the feed, then opens the Google Calendar page with the encoded address', async () => {
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
      const { calls } = await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(off),
        [`POST ${FEED}`]: () => ok(on),
      });
      await screen.findByText(t.calendarSync.intro);
      expect(screen.queryByRole('button', { name: t.calendarSync.subscribeApple })).toBeNull();

      await press(t.calendarSync.addGoogle);

      await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
      expect(open).toHaveBeenCalledWith(googleUrl);
      expect(googleUrl).toBe(
        'https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fapi.uzu.test%2Fapi%2Fv1%2Fcalendar%2FTOKEN-PLACEHOLDER.ics',
      );
      expect(feedCalls(calls, 'POST')).toBe(1);
    });

    it('shows the fallback when Google Calendar cannot be opened', async () => {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
      await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.addGoogle);

      expect(await screen.findByText(t.calendarSync.openFailed)).toBeTruthy();
    });
  });

  describe('sharing', () => {
    it('shares the https address, turning the feed on first when needed', async () => {
      const share = jest
        .spyOn(Share, 'share')
        .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
      const { calls } = await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(off),
        [`POST ${FEED}`]: () => ok(on),
      });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.share);

      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect(share).toHaveBeenCalledWith({ message: httpsUrl });
      expect(feedCalls(calls, 'POST')).toBe(1);
    });

    it('says so when the share sheet cannot open', async () => {
      jest.spyOn(Share, 'share').mockRejectedValue(new Error('nope'));
      await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.share);

      expect(await screen.findByText(t.calendarSync.shareFailed)).toBeTruthy();
    });
  });

  describe('when the feed is on', () => {
    it('shows the date and the two destructive actions', async () => {
      await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });

      expect(await screen.findByText('Synchronisation activée le 20 novembre.')).toBeTruthy();
      expect(button(t.calendarSync.reset)).toBeTruthy();
      expect(button(t.calendarSync.stop)).toBeTruthy();
    });

    it('asks before resetting, calls reset, and stays with the new state', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
      let current = on;
      const { calls } = await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(current),
        [`POST ${RESET}`]: () => {
          current = rotated;
          return ok(rotated);
        },
      });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.reset);
      expect(alert).toHaveBeenCalledWith(
        t.calendarSync.resetConfirmTitle,
        t.calendarSync.resetConfirmMessage,
        expect.any(Array),
      );
      expect(feedCalls(calls, 'POST', RESET)).toBe(0);

      const buttons = alert.mock.calls[0]![2]!;
      expect(buttons.map((b) => b.text)).toEqual([t.common.cancel, t.calendarSync.resetConfirm]);
      await act(async () => buttons[1]!.onPress?.());

      await waitFor(() => expect(feedCalls(calls, 'POST', RESET)).toBe(1));
      expect(screen).toHavePathname('/calendar-sync');
      // The new address is the one handed to the system next.
      await press(t.calendarSync.subscribeApple);
      await waitFor(() => expect(open).toHaveBeenCalledWith(rotated.webcalUrl));
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { calls } = await openAt('/calendar-sync', { [`GET ${FEED}`]: () => ok(on) });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.stop);
      expect(alert.mock.calls[0]![0]).toBe(t.calendarSync.stopConfirmTitle);
      expect(alert.mock.calls[0]![1]).toBe(t.calendarSync.stopConfirmMessage);
      expect(feedCalls(calls, 'DELETE')).toBe(0);
    });

    it('asks before stopping, calls DELETE and shows the disabled state', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { calls } = await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(on),
        [`DELETE ${FEED}`]: () => new Response(null, { status: 204 }),
      });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.stop);
      expect(feedCalls(calls, 'DELETE')).toBe(0);
      await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());

      await waitFor(() => expect(feedCalls(calls, 'DELETE')).toBe(1));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: t.calendarSync.stop })).toBeNull(),
      );
      expect(screen.queryByRole('button', { name: t.calendarSync.reset })).toBeNull();
      expect(screen.queryByText(/Synchronisation activée/)).toBeNull();
    });

    it('explains a 409 on reset (the feed was turned off elsewhere) and shows the real state', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      let current: typeof on | typeof off = on;
      await openAt('/calendar-sync', {
        [`GET ${FEED}`]: () => ok(current),
        [`POST ${RESET}`]: () => {
          current = off;
          return problemResponse(409, 'calendar_feed.not_enabled');
        },
      });
      await screen.findByText(t.calendarSync.intro);

      await press(t.calendarSync.reset);
      await act(async () => alert.mock.calls[0]![2]![1]!.onPress?.());

      expect(await screen.findByText(t.errors['calendar_feed.not_enabled'])).toBeTruthy();
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: t.calendarSync.reset })).toBeNull(),
      );
    });
  });

  it('shows the suspended-account message when a write is refused (403)', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const { calls } = await openAt('/calendar-sync', {
      [`GET ${FEED}`]: () => ok(off),
      [`POST ${FEED}`]: () => problemResponse(403, 'account.suspended'),
    });
    await screen.findByText(t.calendarSync.intro);

    await press(t.calendarSync.subscribeApple);

    expect(await screen.findByText(t.errors['account.suspended'])).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(feedCalls(calls, 'POST')).toBe(1);
  });

  it('disables the buttons while a request is pending and ignores a second press', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { calls } = await openAt('/calendar-sync', {
      [`GET ${FEED}`]: () => ok(off),
      [`POST ${FEED}`]: async () => {
        await gate;
        return jsonResponse(on);
      },
    });
    await screen.findByText(t.calendarSync.intro);

    await press(t.calendarSync.subscribeApple);
    await press(t.calendarSync.subscribeApple);
    await press(t.calendarSync.share);

    for (const name of [t.calendarSync.addGoogle, t.calendarSync.share]) {
      expect(button(name).props.accessibilityState).toMatchObject({ disabled: true });
    }
    expect(feedCalls(calls, 'POST')).toBe(1);

    await act(async () => release());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(webcalUrl));
    await waitFor(() =>
      expect(button(t.calendarSync.share).props.accessibilityState).toMatchObject({
        disabled: false,
      }),
    );
    expect(feedCalls(calls, 'POST')).toBe(1);
  });
});

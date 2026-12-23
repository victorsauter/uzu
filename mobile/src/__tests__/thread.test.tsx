import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, FlatList } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { newestOthersMessageId, threadPollInterval, withDayHeaders } from '@/lib/thread';
import { format, t } from '@/strings';
import { authResponse, otherUser, testDog, testUser, walkDetail } from '@/test/fixtures';
import { jsonResponse, mockApi, ok, problemResponse, screenCalls } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const walkId = 'a1a1a1a1-0000-4000-8000-000000000001';
const walkPath = `/api/v1/walks/${walkId}`;
const messagesPath = `${walkPath}/messages`;

const organizerWalk = (overrides = {}) =>
  walkDetail({
    isOrganizer: true,
    organizer: {
      id: testUser.id,
      displayName: testUser.displayName,
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    },
    ...overrides,
  });
const participantWalk = (overrides = {}) =>
  walkDetail({
    myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
    ...overrides,
  });

const at = (daysAgo: number, hour = 9, minute = 0) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

function message(id: string, text: string, createdAt: string, overrides = {}) {
  return {
    id,
    text,
    createdAt,
    author: {
      id: otherUser.id,
      displayName: otherUser.displayName,
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    },
    isMine: false,
    removed: false,
    hidden: false,
    ...overrides,
  };
}

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function openThread() {
  await sessionStore.set(authResponse());
  return renderRouter(APP_DIR, { initialUrl: `/walks/${walkId}/messages` });
}

describe('thread rendering', () => {
  it('groups the messages by day and tells mine from the others', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({
          hasMore: false,
          items: [
            message('m1', 'Rendez-vous à 9 h', at(1, 18)),
            message('m2', 'Parfait !', at(0, 8), {
              isMine: true,
              author: { ...otherUser, id: testUser.id },
            }),
            message('m3', 'Je suis en route', at(0, 9)),
            message('m4', 'Ancien compte', at(0, 10), { author: null }),
          ],
        }),
    });
    await openThread();

    expect(await screen.findByText('Rendez-vous à 9 h')).toBeTruthy();
    expect(screen.getByText(t.dates.yesterday)).toBeTruthy();
    expect(screen.getByText(t.dates.today)).toBeTruthy();
    expect(screen.getAllByText(otherUser.displayName)).toHaveLength(2);
    expect(screen.getByText(t.thread.deletedAccount)).toBeTruthy();
    expect(screen.getByLabelText(new RegExp(`^${t.thread.mine}, .*Parfait`))).toBeTruthy();
    expect(screen.queryByText(t.thread.loadOlder)).toBeNull();
  });

  it('opens the profile of an author, but not of a deleted account', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({
          hasMore: false,
          items: [
            message('m1', 'Salut', at(0, 8)),
            message('m2', 'Hello', at(0, 9), { author: null }),
          ],
        }),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok({ ...otherUser, bio: '', dogs: [] }),
    });
    await openThread();
    await screen.findByText('Salut');

    expect(screen.queryByLabelText(`Voir le profil de ${t.thread.deletedAccount}`)).toBeNull();
    await fireEvent.press(
      screen.getAllByLabelText(`Voir le profil de ${otherUser.displayName}`)[0]!,
    );
    await waitFor(() => expect(screen).toHavePathname(`/users/${otherUser.id}`));
  });

  it('shows an empty state', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
    });
    await openThread();
    expect(await screen.findByText(t.thread.emptyTitle)).toBeTruthy();
  });

  it('builds day headers in order', () => {
    const rows = withDayHeaders(
      [message('a', 'x', at(2)), message('b', 'y', at(2, 12)), message('c', 'z', at(0))],
      new Date(),
    );
    expect(rows.map((row) => row.kind)).toEqual(['day', 'message', 'message', 'day', 'message']);
  });
});

describe('staying on the newest message', () => {
  const farFromBottom = {
    nativeEvent: {
      contentOffset: { x: 0, y: 0 },
      contentSize: { width: 400, height: 3000 },
      layoutMeasurement: { width: 400, height: 600 },
      zoomScale: 1,
    },
  };

  async function openLongThread() {
    const scrollToEnd = jest.fn();
    jest
      .spyOn(FlatList.prototype, 'getNativeScrollRef')
      .mockReturnValue({ scrollToEnd } as unknown as ReturnType<FlatList['getNativeScrollRef']>);
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({
          hasMore: false,
          items: Array.from({ length: 30 }, (_, i) =>
            message(`m${i}`, `Message ${i}`, at(0, 8, i)),
          ),
        }),
    });
    await openThread();
    await screen.findByText('Message 0');
    return { scrollToEnd, list: screen.getByTestId('thread-list') };
  }

  it('keeps following the newest message while the pages lay out', async () => {
    const { scrollToEnd, list } = await openLongThread();
    // Scroll events not made by the person (layout, kept position), far from the bottom.
    await fireEvent.scroll(list, farFromBottom);
    scrollToEnd.mockClear();
    await fireEvent(list, 'contentSizeChange', 400, 3400);
    expect(scrollToEnd).toHaveBeenCalled();
  });

  it('scrolls again on the next frame, once the scroll view knows the new height (Android)', async () => {
    const { scrollToEnd, list } = await openLongThread();
    scrollToEnd.mockClear();
    await fireEvent(list, 'contentSizeChange', 400, 3400);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(scrollToEnd).toHaveBeenCalledTimes(2));
  });

  it('stops following once the person scrolls up to read', async () => {
    const { scrollToEnd, list } = await openLongThread();
    await fireEvent(list, 'scrollEndDrag', farFromBottom);
    scrollToEnd.mockClear();
    await fireEvent(list, 'contentSizeChange', 400, 3400);
    expect(scrollToEnd).not.toHaveBeenCalled();
  });
});

describe('removed and hidden messages', () => {
  const hiddenFields = { text: '', author: null };

  function threadWith(items: ReturnType<typeof message>[]) {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items }),
    });
  }

  it('shows « Message retiré » for a removed message, with no author and no profile link', async () => {
    threadWith([
      message('m1', 'Salut', at(0, 8)),
      message('m2', '', at(0, 9), { ...hiddenFields, removed: true }),
    ]);
    await openThread();

    expect(await screen.findByText(t.thread.removed)).toBeTruthy();
    expect(t.thread.removed).toBe('Message retiré');
    expect(screen.queryByText(t.thread.hidden)).toBeNull();
    // Only the first message has an author: one name, one profile link, none for the placeholder.
    expect(screen.getAllByText(otherUser.displayName)).toHaveLength(1);
    expect(screen.queryByText(t.thread.deletedAccount)).toBeNull();
  });

  it('shows « Message masqué » for a message of a person hidden by a block', async () => {
    threadWith([
      message('m1', 'Salut', at(0, 8)),
      message('m2', '', at(0, 9), { ...hiddenFields, hidden: true }),
    ]);
    await openThread();

    expect(await screen.findByText(t.thread.hidden)).toBeTruthy();
    expect(t.thread.hidden).toBe('Message masqué');
    expect(screen.queryByText(t.thread.removed)).toBeNull();
    expect(screen.getAllByText(otherUser.displayName)).toHaveLength(1);
  });

  it('shows the removed label when a message is both removed and hidden', async () => {
    threadWith([message('m1', '', at(0, 8), { ...hiddenFields, removed: true, hidden: true })]);
    await openThread();

    expect(await screen.findByText(t.thread.removed)).toBeTruthy();
    expect(screen.queryByText(t.thread.hidden)).toBeNull();
  });

  it('does not offer to report a placeholder or my own message', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    threadWith([
      message('m1', '', at(0, 8), { ...hiddenFields, removed: true }),
      message('m2', '', at(0, 9), { ...hiddenFields, hidden: true }),
      message('m3', 'Mon message', at(0, 10), {
        isMine: true,
        author: { ...otherUser, id: testUser.id },
      }),
    ]);
    await openThread();

    await fireEvent(await screen.findByLabelText(t.thread.removed), 'longPress');
    await fireEvent(screen.getByLabelText(t.thread.hidden), 'longPress');
    await fireEvent(screen.getByText('Mon message'), 'longPress');
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('reporting a message', () => {
  it("opens a « Signaler » menu on a long press of someone else's message", async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Un message déplacé', at(0, 8))] }),
    });
    await openThread();

    await fireEvent(await screen.findByText('Un message déplacé'), 'longPress');

    expect(alert).toHaveBeenCalledTimes(1);
    const [title, , buttons] = alert.mock.calls[0]!;
    expect(title).toBe(format(t.thread.messageActionsTitle, { name: otherUser.displayName }));
    expect((buttons as { text: string }[]).map((b) => b.text)).toEqual([
      t.report.action,
      t.common.cancel,
    ]);
  });

  it('goes to the report of that message when « Signaler » is chosen', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Un message déplacé', at(0, 8))] }),
    });
    await openThread();
    await fireEvent(await screen.findByText('Un message déplacé'), 'longPress');

    const buttons = alert.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.text === t.report.action)!.onPress!());

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'message',
      id: 'm1',
      name: otherUser.displayName,
    });
  });

  it('also offers the report as an accessibility action', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Un message déplacé', at(0, 8))] }),
    });
    await openThread();

    // The action sits on the bubble: walk up from its text to the element that declares it.
    let bubble = (await screen.findByText('Un message déplacé')).parent;
    while (bubble && !bubble.props.accessibilityActions) bubble = bubble.parent;
    expect(bubble!.props.accessibilityActions).toEqual([
      { name: 'report', label: t.report.action },
    ]);
    await fireEvent(bubble!, 'accessibilityAction', { nativeEvent: { actionName: 'report' } });
    expect(alert).toHaveBeenCalledTimes(1);
  });
});

describe('paging', () => {
  it('loads older messages with before=<id of the first message>', async () => {
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: ({ path }) =>
        path.includes('before=m3')
          ? ok({
              hasMore: false,
              items: [message('m1', 'Premier', at(3)), message('m2', 'Deuxième', at(3, 10))],
            })
          : ok({
              hasMore: true,
              items: [message('m3', 'Troisième', at(0, 8)), message('m4', 'Quatrième', at(0, 9))],
            }),
    });
    await openThread();
    await screen.findByText('Troisième');
    expect(calls.find((c) => c.path.startsWith(messagesPath))!.path).toContain('limit=50');

    await fireEvent.press(screen.getByRole('button', { name: t.thread.loadOlder }));
    expect(await screen.findByText('Premier')).toBeTruthy();
    expect(screen.getByText('Quatrième')).toBeTruthy();
    expect(screen.queryByText(t.thread.loadOlder)).toBeNull();
    expect(calls.some((c) => c.path.includes('before=m3'))).toBe(true);
  });
});

describe('sending', () => {
  it('shows my message at once, then keeps the one the API returns', async () => {
    let release: (response: Response) => void = () => {};
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
      [`POST ${messagesPath}`]: () => new Promise<Response>((resolve) => (release = resolve)),
    });
    await openThread();
    await screen.findByText(t.thread.emptyTitle);

    await fireEvent.changeText(
      screen.getByLabelText(t.thread.composerLabel),
      '  Bonjour tout le monde  ',
    );
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));

    expect(await screen.findByText('Bonjour tout le monde')).toBeTruthy();
    expect(screen.getByText(t.thread.sending)).toBeTruthy();
    expect(screen.getByLabelText(t.thread.composerLabel).props.value).toBe('');

    await act(async () =>
      release(
        jsonResponse(
          message('m9', 'Bonjour tout le monde', new Date().toISOString(), {
            isMine: true,
            author: { ...otherUser, id: testUser.id },
          }),
          201,
        ),
      ),
    );
    await waitFor(() => expect(screen.queryByText(t.thread.sending)).toBeNull());
    expect(screen.getAllByText('Bonjour tout le monde')).toHaveLength(1);
    expect(calls.find((c) => c.method === 'POST' && c.path === messagesPath)!.json).toEqual({
      text: 'Bonjour tout le monde',
    });
  });

  it('does not send an empty message and limits the length', async () => {
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
    });
    await openThread();
    await screen.findByText(t.thread.emptyTitle);

    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), '   ');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
    expect(calls.some((c) => c.method === 'POST' && c.path === messagesPath)).toBe(false);

    expect(screen.getByLabelText(t.thread.composerLabel).props.maxLength).toBe(1000);
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'x'.repeat(900));
    expect(screen.getByText('900/1000')).toBeTruthy();
  });

  it('marks a failed message, then retries it', async () => {
    let attempts = 0;
    mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
      [`POST ${messagesPath}`]: () => {
        attempts += 1;
        return attempts === 1
          ? problemResponse(409, 'walk.not_open')
          : jsonResponse(message('m9', 'Coucou', new Date().toISOString(), { isMine: true }), 201);
      },
    });
    await openThread();
    await screen.findByText(t.thread.emptyTitle);

    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Coucou');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));

    expect(await screen.findByText(new RegExp(t.thread.failed))).toBeTruthy();
    expect(screen.getByText(t.errors['walk.not_open'], { exact: false })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.thread.retry }));
    await waitFor(() => expect(screen.queryByText(new RegExp(t.thread.failed))).toBeNull());
    expect(attempts).toBe(2);
    expect(screen.getAllByText('Coucou')).toHaveLength(1);
  });

  it('lets me discard a failed message', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
      [`POST ${messagesPath}`]: () => problemResponse(500),
    });
    await openThread();
    await screen.findByText(t.thread.emptyTitle);
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Raté');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
    await screen.findByText(new RegExp(t.thread.failed));

    await fireEvent.press(screen.getByRole('button', { name: t.thread.discard }));
    expect(screen.queryByText('Raté')).toBeNull();
  });
});

describe('a thread that cannot be read again', () => {
  /**
   * Has a message refused and leaves another one in the composer, then comes back to the app: the
   * walk and the messages are read again, and the read of `path` is refused with `status`.
   */
  async function comeBackWithDraft(path: string, status: number, code: string) {
    const page = readableUntilFail(() => organizerWalk());
    const messages = readableUntilFail(() => ({
      hasMore: false,
      items: [message('m1', 'On se gare où ?', at(0, 8))],
    }));
    mockApi({
      [`GET ${walkPath}`]: page.handler,
      [`GET ${messagesPath}`]: messages.handler,
      [`POST ${messagesPath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await openThread();
    await screen.findByText('On se gare où ?');
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Près du lac');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
    await screen.findByText(new RegExp(t.thread.failed));
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'À gauche');

    const read = path === walkPath ? page : messages;
    read.fail(status, code);
    await comeBackAfter(1);
    await read.refused();
    return read;
  }

  it.each([
    ['the walk', walkPath],
    ['the messages', messagesPath],
  ])('keeps the message being written and the refused one: %s', async (_, path) => {
    await comeBackWithDraft(path, 429, 'rate_limit.exceeded');

    expect(screen.getByLabelText(t.thread.composerLabel).props.value).toBe('À gauche');
    expect(screen.getByText('Près du lac')).toBeTruthy();
    expect(screen.getByText(new RegExp(t.thread.failed))).toBeTruthy();
    expect(screen.getByText('On se gare où ?')).toBeTruthy();
  });

  it('still says the walk is gone when reading it again answers so', async () => {
    await comeBackWithDraft(walkPath, 404, 'walk.not_found');

    expect(screen.getByText(t.walk.notFoundTitle)).toBeTruthy();
    expect(screen.queryByText('On se gare où ?')).toBeNull();
  });

  it('still hides the messages from someone who is no longer a participant', async () => {
    const read = await comeBackWithDraft(messagesPath, 403, 'message.forbidden');

    expect(screen.getByText(t.thread.hiddenReason)).toBeTruthy();
    expect(screen.queryByText('On se gare où ?')).toBeNull();

    // A read that then fails for a passing reason changes neither the reason nor what is hidden.
    read.fail();
    await comeBackAfter(1);
    await read.refused();
    expect(screen.getByText(t.thread.hiddenReason)).toBeTruthy();
    expect(screen.queryByText('On se gare où ?')).toBeNull();
  });

  it('shows the error when the walk was never read', async () => {
    mockApi({ [`GET ${walkPath}`]: () => problemResponse(429, 'rate_limit.exceeded') });
    await openThread();

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
  });
});

describe('access and cancelled walks', () => {
  it('explains why the thread is hidden from someone who is not a participant', async () => {
    const { calls } = mockApi({ [`GET ${walkPath}`]: () => ok(walkDetail()) });
    await openThread();
    expect(await screen.findByText(t.thread.hiddenReason)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
    expect(calls.some((c) => c.path.startsWith(messagesPath))).toBe(false);
  });

  it('shows an explanation when the API refuses the thread', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () => problemResponse(403, 'message.forbidden'),
    });
    await openThread();
    expect(await screen.findByText(t.thread.hiddenReason)).toBeTruthy();
  });

  it('is read-only with a banner on a cancelled walk', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk({ status: 'Cancelled' })),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Dommage', at(0, 8))] }),
    });
    await openThread();
    expect(await screen.findByText('Dommage')).toBeTruthy();
    expect(screen.getByText(t.thread.readOnly)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
  });
});

describe('the docked bar and the states of the thread (charter 6.5)', () => {
  it('docks the composer in the screen footer, over the list, with no tab bar', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Salut', at(0, 8))] }),
    });
    await openThread();
    await screen.findByText('Salut');
    expect(
      within(screen.getByTestId('screen-footer')).getByLabelText(t.thread.composerLabel),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('screen-footer')).getByRole('button', { name: t.thread.send }),
    ).toBeTruthy();
    // A stack screen: the tab bar is not shown above the composer.
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('docks the reason of a read-only thread in the same place', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(organizerWalk({ status: 'Cancelled' })),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
    });
    await openThread();
    expect(
      await within(await screen.findByTestId('screen-footer')).findByText(t.thread.readOnly),
    ).toBeTruthy();
  });

  it('shows message-shaped placeholders while the thread loads, then the empty state', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: async () => {
        await gate;
        return ok({ hasMore: false, items: [] });
      },
    });
    await openThread();
    expect(await screen.findByTestId('thread-skeleton')).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByText(t.thread.emptyTitle)).toBeTruthy();
    expect(screen.queryByTestId('thread-skeleton')).toBeNull();
  });

  it('shows the error state when the messages cannot be read', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () => problemResponse(400, 'bad.request'),
    });
    await openThread();
    expect(await screen.findByText(t.states.errorTitle)).toBeTruthy();
  });
});

describe('walk detail entry', () => {
  it('offers the thread to a participant and explains its absence to others', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walkId}` });
    await fireEvent.press(await screen.findByRole('button', { name: t.thread.open }));
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
  });

  it('hides the entry from a visitor, with a sentence', async () => {
    mockApi({ [`GET ${walkPath}`]: () => ok(walkDetail()), 'GET /api/v1/me/dogs': () => ok([]) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walkId}` });
    expect(await screen.findByText(t.thread.hiddenReason)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.thread.open })).toBeNull();
  });
});

describe('the walk conversation', () => {
  it('is called « Discussion de la balade », not « Fil » (ADR 0055)', () => {
    expect(t.thread.title).toBe('Discussion de la balade');
  });

  it('marks the walk conversation (same id as the walk) as read when it is opened', async () => {
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () =>
        ok({ hasMore: false, items: [message('m1', 'Coucou', at(0, 8))] }),
      [`POST /api/v1/conversations/${walkId}/read`]: () => new Response(null, { status: 204 }),
    });
    await openThread();
    await screen.findByText('Coucou');
    await waitFor(() =>
      expect(
        calls.filter(
          (c) => c.method === 'POST' && c.path === `/api/v1/conversations/${walkId}/read`,
        ),
      ).toHaveLength(1),
    );
  });

  it('keeps reading the walk endpoints for its messages', async () => {
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(participantWalk()),
      [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
    });
    await openThread();
    await screen.findByText(t.thread.emptyTitle);
    expect(calls.some((c) => c.path.startsWith(messagesPath))).toBe(true);
    expect(
      screenCalls(calls).some((c) => c.method === 'GET' && c.path.includes('/conversations/')),
    ).toBe(false);
  });

  it('refreshes every 15 seconds only while active', () => {
    expect(threadPollInterval(true)).toBe(15_000);
    expect(threadPollInterval(false)).toBe(false);
  });

  it('knows the newest message written by someone else', () => {
    expect(
      newestOthersMessageId([
        message('a', 'x', at(0, 8)),
        message('b', 'y', at(0, 9)),
        message('c', 'z', at(0, 10), { isMine: true }),
      ]),
    ).toBe('b');
    expect(newestOthersMessageId([message('c', 'z', at(0, 10), { isMine: true })])).toBeNull();
  });
});

describe('polling', () => {
  it('refetches about every 15 seconds while the screen is open', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      const { calls } = mockApi({
        [`GET ${walkPath}`]: () => ok(organizerWalk()),
        [`GET ${messagesPath}`]: () => ok({ hasMore: false, items: [] }),
      });
      const { unmount } = await openThread();
      await screen.findByText(t.thread.emptyTitle);
      const count = () => calls.filter((c) => c.path.startsWith(messagesPath)).length;
      const initial = count();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(16_000);
      });
      await waitFor(() => expect(count()).toBeGreaterThan(initial));
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('a long thread kept whole', () => {
  /** A thread of `count` messages, one per minute, ids `m1`… in order. */
  const thread = (count: number) =>
    Array.from({ length: count }, (_, i) => message(`m${i + 1}`, `Message ${i + 1}`, at(0, 8, i)));

  /** The API's paging over `all`: the latest `limit`, or those before `before`. */
  const page = (all: ReturnType<typeof thread>, path: string) => {
    const before = /before=([^&]+)/.exec(path)?.[1];
    const end = before ? all.findIndex((m) => m.id === before) : all.length;
    const items = all.slice(Math.max(0, end - 50), end);
    return ok({ items, hasMore: end - 50 > 0 });
  };

  const shownIds = () =>
    (screen.getByTestId('thread-list').props.data as { kind: string; key: string }[])
      .filter((row) => row.kind === 'message')
      .map((row) => row.key);

  async function poll() {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(16_000);
    });
  }

  it('keeps the messages at the junction when new ones arrive after loading older ones', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      let all = thread(70);
      mockApi({
        [`GET ${walkPath}`]: () => ok(organizerWalk()),
        [`GET ${messagesPath}`]: ({ path }) => page(all, path),
      });
      const { unmount } = await openThread();
      await screen.findByText(t.thread.loadOlder);
      expect(shownIds()).toHaveLength(50); // m21 … m70

      await fireEvent.press(screen.getByRole('button', { name: t.thread.loadOlder }));
      await waitFor(() => expect(shownIds()).toHaveLength(70));

      // 20 messages arrive: the latest page is now m41 … m90, and m21 … m40 only
      // exist in what was already received.
      all = thread(90);
      await poll();
      await waitFor(() => expect(shownIds()).toHaveLength(90));
      expect(shownIds()).toEqual(all.map((m) => m.id));
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('reads back the messages in between when more than a page arrived at once', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      let all = thread(20);
      mockApi({
        [`GET ${walkPath}`]: () => ok(organizerWalk()),
        [`GET ${messagesPath}`]: ({ path }) => page(all, path),
      });
      const { unmount } = await openThread();
      await waitFor(() => expect(shownIds()).toHaveLength(20));

      all = thread(130);
      await poll();
      await waitFor(() => expect(shownIds()).toHaveLength(130));
      expect(shownIds()).toEqual(all.map((m) => m.id));
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the message I just sent when a poll started before the answer comes back', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      const mine = message('m9', 'Tout juste envoyé', new Date().toISOString(), {
        isMine: true,
        author: { ...otherUser, id: testUser.id },
      });
      let releasePoll: (response: Response) => void = () => {};
      let polls = 0;
      mockApi({
        [`GET ${walkPath}`]: () => ok(organizerWalk()),
        [`GET ${messagesPath}`]: () => {
          polls += 1;
          // The first read is immediate; the second one (the poll) is held.
          return polls === 2
            ? new Promise<Response>((resolve) => (releasePoll = resolve))
            : ok({ hasMore: false, items: [message('m1', 'Avant', at(0, 8))] });
        },
        [`POST ${messagesPath}`]: () => jsonResponse(mine, 201),
      });
      const { unmount } = await openThread();
      await screen.findByText('Avant');

      await poll(); // the poll leaves, and waits
      expect(polls).toBe(2);
      await fireEvent.changeText(
        screen.getByLabelText(t.thread.composerLabel),
        'Tout juste envoyé',
      );
      await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
      await waitFor(() => expect(shownIds()).toContain('m9'));

      // The held poll answers with a thread that does not know the message yet.
      await act(async () =>
        releasePoll(ok({ hasMore: false, items: [message('m1', 'Avant', at(0, 8))] })),
      );
      expect(shownIds()).toContain('m9');
      expect(screen.getAllByText('Tout juste envoyé')).toHaveLength(1);
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});

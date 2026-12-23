import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, StyleSheet } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { enumLabel, format, t } from '@/strings';
import { minTouchSize } from '@/theme/tokens';
import {
  authResponse,
  otherDog,
  otherUser,
  publicUser,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { chooseFromMenu } from '@/test/menu';
import { jsonResponse, mockApi, ok, problemResponse } from '@/test/mockApi';

const APP_DIR = './src/app';
const userPath = `/api/v1/users/${otherUser.id}`;
const profile = publicUser({ bio: 'Marcheur', dogs: [otherDog] });
const blockedEntry = { user: otherUser, createdAt: '2026-11-10T10:00:00Z' };

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function openAt(url: string) {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

async function confirmAlert(alert: jest.SpyInstance) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
}

/** Opens the « … » menu of the profile on screen and chooses an action in it. */
async function chooseFromProfileMenu(action: string) {
  await fireEvent.press(
    await screen.findByRole('button', {
      name: format(t.profile.actionsA11y, { name: otherUser.displayName }),
    }),
  );
  await fireEvent.press(await screen.findByRole('menuitem', { name: action }));
}

describe('blocking', () => {
  function blockRoutes() {
    let blocked = false;
    const result = mockApi({
      [`GET ${userPath}`]: () => ok(profile),
      'GET /api/v1/me/blocks': () => ok(blocked ? [blockedEntry] : []),
      'POST /api/v1/blocks': () => {
        blocked = true;
        return ok(blockedEntry);
      },
      [`DELETE /api/v1/blocks/${otherUser.id}`]: () => {
        blocked = false;
        return new Response(null, { status: 204 });
      },
    });
    return result;
  }

  it('blocks from a public profile after a confirmation that explains the effect', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = blockRoutes();
    await openAt(`/users/${otherUser.id}`);

    await chooseFromProfileMenu(t.block.action);

    const [title, message] = alert.mock.calls.at(-1)!;
    expect(title).toBe(format(t.block.confirmTitle, { name: otherUser.displayName }));
    // The V2 effect (ADR 0048): hidden both ways, friendship ended, cares cancelled, silent.
    expect(message).toContain('ne vous verrez plus');
    expect(message).toContain('l’amitié prend fin');
    expect(message).toContain('garde prévue ou en cours avec cette personne est annulée');
    expect(message).toContain('ne pourra plus inscrire de chien à tes balades');
    expect(message).toContain('tu seras prévenu quand elle participe');
    expect(message).toContain('Elle n’est pas prévenue du blocage');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await confirmAlert(alert);

    expect(
      await screen.findByRole('button', {
        name: format(t.block.unblockA11y, { name: otherUser.displayName }),
      }),
    ).toBeTruthy();
    expect(screen.getByText(t.block.blockedNote)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({ userId: otherUser.id });
  });

  it('unblocks a person who is already blocked', async () => {
    const { calls } = mockApi({
      [`GET ${userPath}`]: () => ok(profile),
      'GET /api/v1/me/blocks': () => ok([blockedEntry]),
      [`DELETE /api/v1/blocks/${otherUser.id}`]: () => new Response(null, { status: 204 }),
    });
    await openAt(`/users/${otherUser.id}`);

    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(t.block.unblock) }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('offers neither block nor report on my own profile', async () => {
    mockApi({
      [`GET /api/v1/users/${testUser.id}`]: () => ok({ ...profile, id: testUser.id }),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await openAt(`/users/${testUser.id}`);
    await screen.findByText('Marcheur');
    expect(screen.queryByRole('button', { name: t.report.action })).toBeNull();
    expect(screen.queryByRole('button', { name: /Bloquer/ })).toBeNull();
  });

  it('shows block.self if the API refuses', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    mockApi({
      [`GET ${userPath}`]: () => ok(profile),
      'GET /api/v1/me/blocks': () => ok([]),
      'POST /api/v1/blocks': () => problemResponse(400, 'block.self'),
    });
    await openAt(`/users/${otherUser.id}`);
    await chooseFromProfileMenu(t.block.action);
    await confirmAlert(alert);
    expect(await screen.findByText(t.errors['block.self'])).toBeTruthy();
  });

  it('lists blocked people and unblocks one', async () => {
    let list = [blockedEntry];
    const { calls } = mockApi({
      'GET /api/v1/me/blocks': () => ok(list),
      [`DELETE /api/v1/blocks/${otherUser.id}`]: () => {
        list = [];
        return new Response(null, { status: 204 });
      },
    });
    await openAt('/blocked');
    expect(await screen.findByText(otherUser.displayName)).toBeTruthy();
    expect(screen.getByText(t.block.listIntro)).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', {
        name: format(t.block.unblockA11y, { name: otherUser.displayName }),
      }),
    );

    expect(await screen.findByText(t.block.emptyTitle)).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('opens the profile from the name, which has a full-size touch area', async () => {
    mockApi({
      'GET /api/v1/me/blocks': () => ok([blockedEntry]),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser()),
    });
    await openAt('/blocked');
    const name = await screen.findByRole('button', { name: otherUser.displayName });
    expect(StyleSheet.flatten(name.props.style).minHeight).toBeGreaterThanOrEqual(minTouchSize);

    await fireEvent.press(name);
    await waitFor(() => expect(screen).toHavePathname(`/users/${otherUser.id}`));
  });

  it('refreshes the walk (« Participant bloqué ») after blocking and unblocking', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const walk = walkDetail();
    let flagged = false;
    let blocked = false;
    const { calls } = mockApi({
      [`GET /api/v1/walks/${walk.id}`]: () => ok({ ...walk, hasBlockedParticipant: flagged }),
      [`GET ${userPath}`]: () => ok(profile),
      'GET /api/v1/me/blocks': () => ok(blocked ? [blockedEntry] : []),
      'POST /api/v1/blocks': () => {
        blocked = flagged = true;
        return ok(blockedEntry);
      },
      [`DELETE /api/v1/blocks/${otherUser.id}`]: () => {
        blocked = flagged = false;
        return new Response(null, { status: 204 });
      },
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openAt(`/walks/${walk.id}`);
    await fireEvent.press(await screen.findByText(otherUser.displayName));
    await chooseFromProfileMenu(t.block.action);
    await confirmAlert(alert);
    await screen.findByRole('button', { name: new RegExp(t.block.unblock) });

    await act(async () => router.back());
    expect(await screen.findByText(t.walk.blockedWarning)).toBeTruthy();
    expect(screen.getAllByText(t.walk.blockedParticipant).length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText(otherUser.displayName));
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(t.block.unblock) }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    await act(async () => router.back());
    await waitFor(() => expect(screen.queryByText(t.walk.blockedWarning)).toBeNull());
  });

  it('refreshes the profile after blocking then unblocking a friend: the friendship has ended', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    let friendshipState: 'Friend' | 'None' = 'Friend';
    let blocked = false;
    const { calls } = mockApi({
      [`GET ${userPath}`]: () =>
        ok({ ...profile, friendshipState, canMessage: friendshipState === 'Friend' }),
      'GET /api/v1/me/blocks': () => ok(blocked ? [blockedEntry] : []),
      'POST /api/v1/blocks': () => {
        blocked = true;
        friendshipState = 'None';
        return ok(blockedEntry);
      },
      [`DELETE /api/v1/blocks/${otherUser.id}`]: () => {
        blocked = false;
        return new Response(null, { status: 204 });
      },
    });
    await openAt(`/users/${otherUser.id}`);
    await screen.findByText(enumLabel('FriendshipState', 'Friend'));
    const profileReads = () =>
      calls.filter((c) => c.method === 'GET' && c.path === userPath).length;
    const readsBefore = profileReads();

    await chooseFromProfileMenu(t.block.action);
    await confirmAlert(alert);
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(t.block.unblock) }));

    expect(await screen.findByText(t.enums.FriendshipState.None)).toBeTruthy();
    expect(screen.queryByText(enumLabel('FriendshipState', 'Friend'))).toBeNull();
    expect(profileReads()).toBeGreaterThan(readsBefore);
  });

  it('explains the warning on the walk detail with one sentence', async () => {
    const walk = walkDetail({ hasBlockedParticipant: true });
    mockApi({
      [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openAt(`/walks/${walk.id}`);
    expect(await screen.findByText(t.walk.blockedWarning)).toBeTruthy();
    expect(screen.getByLabelText(t.walk.blockedParticipantA11y)).toBeTruthy();
  });
});

describe('reporting', () => {
  const walk = walkDetail({ title: 'Tour du lac' });
  const facts = 'Son chien a mordu le mien près de la fontaine, vers dix heures.';

  const routes = () => ({
    [`GET ${userPath}`]: () => ok(profile),
    'GET /api/v1/me/blocks': () => ok([]),
    [`GET /api/v1/dogs/${otherDog.id}`]: () => ok(otherDog),
    [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
    'GET /api/v1/me/dogs': () => ok([]),
    'POST /api/v1/reports': () =>
      jsonResponse({ id: 'r1', createdAt: '2026-11-18T10:00:00Z' }, 201),
  });

  async function fill(type: 'Altercation' | 'BiteOrInjury' = 'BiteOrInjury') {
    await fireEvent.press(
      await screen.findByRole('radio', { name: enumLabel('ReportType', type) }),
    );
    await fireEvent.changeText(screen.getByLabelText(t.report.facts), facts);
  }

  it('is reachable from a public profile and sends the person as the target', async () => {
    const { calls } = mockApi(routes());
    await openAt(`/users/${otherUser.id}`);
    await chooseFromProfileMenu(t.report.action);

    expect(
      await screen.findByText(format(t.report.subjectUser, { name: otherUser.displayName })),
    ).toBeTruthy();
    expect(screen.getByText(t.report.explanation)).toBeTruthy();
    await fill('Altercation');
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

    expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      type: 'Altercation',
      facts,
      targetUserId: otherUser.id,
    });
  });

  it('is reachable from a dog and sends the dog as the target', async () => {
    const { calls } = mockApi(routes());
    await openAt(`/dogs/${otherDog.id}`);
    await chooseFromMenu(format(t.dog.actionsA11y, { name: otherDog.name }), t.report.action);

    expect(
      await screen.findByText(format(t.report.subjectDog, { name: otherDog.name })),
    ).toBeTruthy();
    await fill();
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      type: 'BiteOrInjury',
      facts,
      targetDogId: otherDog.id,
    });
  });

  it('is reachable from a walk and sends the walk as the target', async () => {
    const { calls } = mockApi(routes());
    await openAt(`/walks/${walk.id}`);
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.moreA11y }));
    await fireEvent.press(screen.getByRole('menuitem', { name: t.report.action }));

    expect(
      await screen.findByText(format(t.report.subjectWalk, { name: 'Tour du lac' })),
    ).toBeTruthy();
    await fill();
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      type: 'BiteOrInjury',
      facts,
      walkId: walk.id,
    });
  });

  it('offers the four types of the specification', async () => {
    mockApi(routes());
    await openAt(`/report?kind=user&id=${otherUser.id}&name=Hugo`);
    for (const label of [
      'Incident sans blessure',
      'Altercation',
      'Morsure ou blessure',
      'Comportement d’un humain',
    ]) {
      expect(await screen.findByRole('radio', { name: label })).toBeTruthy();
    }
  });

  it('docks « Envoyer le signalement » as the only primary button, under the subject of the report', async () => {
    mockApi(routes());
    await openAt(`/report?kind=user&id=${otherUser.id}&name=Hugo`);
    await screen.findByText(t.report.explanation);

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.report.submit);
    expect(screen.getAllByRole('button', { name: t.report.submit })).toHaveLength(1);
    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toContain(format(t.report.subjectUser, { name: 'Hugo' }));
    expect(screen.queryByText(t.common.optional)).toBeNull();
  });

  it('validates the type and the facts (10 to 4 000 characters) before sending', async () => {
    const { calls } = mockApi(routes());
    await openAt(`/report?kind=user&id=${otherUser.id}&name=Hugo`);
    await screen.findByText(t.report.explanation);

    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(screen.getByText(t.report.typeRequired)).toBeTruthy();
    expect(screen.getByText(format(t.report.factsLength, { min: 10, max: 4000 }))).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Altercation' }));
    await fireEvent.changeText(screen.getByLabelText(t.report.facts), 'court');
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(screen.getByText(format(t.report.factsLength, { min: 10, max: 4000 }))).toBeTruthy();
    expect(screen.queryByText(t.report.typeRequired)).toBeNull();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(screen.getByLabelText(t.report.facts).props.maxLength).toBe(4000);
  });

  it('explains report.self', async () => {
    mockApi({ ...routes(), 'POST /api/v1/reports': () => problemResponse(400, 'report.self') });
    await openAt(`/report?kind=user&id=${testUser.id}&name=Moi`);
    await fill('Altercation');
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(t.errors['report.self']);
  });

  it('shows the success state with what happens next', async () => {
    mockApi(routes());
    await openAt(`/report?kind=walk&id=${walk.id}&name=Tour`);
    await fill();
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));
    expect(await screen.findByText(t.report.sentMessage)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.report.done })).toBeTruthy();
  });

  it('is not offered to the organiser of the walk', async () => {
    mockApi({
      ...routes(),
      [`GET /api/v1/walks/${walk.id}`]: () => ok({ ...walk, isOrganizer: true }),
    });
    await openAt(`/walks/${walk.id}`);
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.moreA11y }));
    expect(screen.getByRole('menuitem', { name: t.walk.editWalk })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: t.report.action })).toBeNull();
  });
});

describe('reporting a message', () => {
  const messageId = '6f1d3c1e-0000-4000-8000-0000000000b1';
  const facts = 'Ce message contient des insultes envers un autre participant.';
  const contentTypes = ['InappropriateContent', 'Spam', 'Harassment', 'PrivacyViolation'] as const;

  const reportUrl = `/report?kind=message&id=${messageId}&name=Hugo`;
  const created = () => jsonResponse({ id: 'r1', createdAt: '2026-11-18T10:00:00Z' }, 201);

  it('offers the four content categories, not the incident ones', async () => {
    mockApi({ 'POST /api/v1/reports': created });
    await openAt(reportUrl);

    expect(await screen.findByText(format(t.report.subjectMessage, { name: 'Hugo' }))).toBeTruthy();
    expect(screen.getByText(t.report.explanation)).toBeTruthy();
    for (const type of contentTypes) {
      expect(
        await screen.findByRole('radio', { name: enumLabel('ReportType', type) }),
      ).toBeTruthy();
    }
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(
      screen.queryByRole('radio', { name: enumLabel('ReportType', 'Altercation') }),
    ).toBeNull();
    expect(screen.getByLabelText(t.report.facts).props.accessibilityHint).toBe(
      t.report.factsHintContent,
    );
  });

  it.each(contentTypes)('sends the message as content, with the %s category', async (type) => {
    const { calls } = mockApi({ 'POST /api/v1/reports': created });
    await openAt(reportUrl);
    await fireEvent.press(
      await screen.findByRole('radio', { name: enumLabel('ReportType', type) }),
    );
    await fireEvent.changeText(screen.getByLabelText(t.report.facts), facts);
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

    expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
    // The content form only: no person, dog or walk target next to it.
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      type,
      facts,
      contentKind: 'Message',
      contentId: messageId,
    });
  });

  it('validates the category and the facts like every report', async () => {
    const { calls } = mockApi({ 'POST /api/v1/reports': created });
    await openAt(reportUrl);
    await screen.findByText(t.report.explanation);
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

    expect(screen.getByText(t.report.typeRequired)).toBeTruthy();
    expect(screen.getByText(format(t.report.factsLength, { min: 10, max: 4000 }))).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it.each([
    [409, 'report.duplicate'],
    [409, 'report.self'],
    [404, 'conversation.not_found'],
    // A sensitive write (task 65): too many reports in a row says to wait.
    [429, 'rate_limit.exceeded'],
  ] as const)('explains %s %s', async (status, code) => {
    mockApi({ 'POST /api/v1/reports': () => problemResponse(status, code) });
    await openAt(reportUrl);
    await fireEvent.press(
      await screen.findByRole('radio', { name: enumLabel('ReportType', 'Spam') }),
    );
    await fireEvent.changeText(screen.getByLabelText(t.report.facts), facts);
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

    expect(await screen.findByText(t.errors[code])).toBeTruthy();
    expect(screen.queryByText(t.report.sentTitle)).toBeNull();
  });
});

describe.each([
  ['careRequest', 'CareRequest', 'subjectCareRequest', 'Tu signales une demande de garde de Hugo'],
  [
    'friendRequest',
    'FriendRequest',
    'subjectFriendRequest',
    'Tu signales une demande d’ami de Hugo',
  ],
] as const)('reporting a %s', (kind, contentKind, subjectKey, subject) => {
  const contentId = '6f1d3c1e-0000-4000-8000-0000000000b2';
  const facts = 'Ce texte est déplacé et ne devrait pas être là.';

  it('says what is reported and sends it as content, with the content categories', async () => {
    const { calls } = mockApi({
      'POST /api/v1/reports': () =>
        jsonResponse({ id: 'r1', createdAt: '2026-11-18T10:00:00Z' }, 201),
    });
    await openAt(`/report?kind=${kind}&id=${contentId}&name=Hugo`);

    expect(await screen.findByText(format(t.report[subjectKey], { name: 'Hugo' }))).toBeTruthy();
    expect(format(t.report[subjectKey], { name: 'Hugo' })).toBe(subject);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    await fireEvent.press(
      await screen.findByRole('radio', { name: enumLabel('ReportType', 'Harassment') }),
    );
    await fireEvent.changeText(screen.getByLabelText(t.report.facts), facts);
    await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

    expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      type: 'Harassment',
      facts,
      contentKind,
      contentId,
    });
  });
});

describe('a profile hidden by a block', () => {
  it('shows « Ce profil n’est pas disponible », the state of an unknown account, and no word about a block', async () => {
    // The API answers a hidden person exactly like an account that does not exist: 404 `user.not_found`.
    mockApi({
      [`GET ${userPath}`]: () => problemResponse(404, 'user.not_found'),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await openAt(`/users/${otherUser.id}`);

    expect(await screen.findByText('Ce profil n’est pas disponible')).toBeTruthy();
    expect(screen.getByText(t.errors['user.not_found'])).toBeTruthy();
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/bloqu/i);
    expect(t.errors['user.not_found']).not.toMatch(/bloqu/i);
  });

  it('offers no report, no block and no dog of that person', async () => {
    mockApi({
      [`GET ${userPath}`]: () => problemResponse(404, 'user.not_found'),
      'GET /api/v1/me/blocks': () => ok([blockedEntry]),
    });
    await openAt(`/users/${otherUser.id}`);
    await screen.findByText(t.profile.notFoundTitle);

    expect(screen.queryByRole('button', { name: t.report.action })).toBeNull();
    expect(screen.queryByRole('button', { name: /Bloquer|Débloquer/ })).toBeNull();
    expect(screen.queryByText(t.block.blockedNote)).toBeNull();
  });
});

describe('a walk whose organiser deleted their account', () => {
  it('shows « Compte supprimé » on the detail, with no link', async () => {
    const walk = walkDetail({ organizer: null });
    mockApi({
      [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openAt(`/walks/${walk.id}`);
    expect(await screen.findByText(t.walk.organizerDeleted)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: format(t.walk.organizerA11y, { name: '' }).trim() }),
    ).toBeNull();
    // Still reportable and registrable, and nothing navigates when the line is pressed.
    await fireEvent.press(screen.getByText(t.walk.organizerDeleted));
    expect(screen).toHavePathname(`/walks/${walk.id}`);
  });

  it('lists such a walk among my walks', async () => {
    mockApi({
      'GET /api/v1/me/walks': () =>
        ok([walkResult({ organizer: null, title: 'Sans organisateur' })]),
    });
    await openAt('/agenda');
    expect(await screen.findByText('Sans organisateur')).toBeTruthy();
  });
});

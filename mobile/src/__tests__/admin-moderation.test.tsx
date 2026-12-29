import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, ScrollView } from 'react-native';

import type { ReportStatus } from '@/api/enums';
import type { AdminReport, AdminReportContent } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { canRemoveContent, canRestoreContent, validateAdminReason } from '@/lib/admin';
import { enumLabel, format, t } from '@/strings';
import {
  authResponse,
  dogMember,
  jsonResponse,
  otherUser,
  photoFixture,
  testDog,
  testUser,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse, screenCalls, type MockHandler } from '@/test/mockApi';
import { topHeader } from '@/test/nodes';
import { readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const reportId = 'a0a0a0a0-0000-4000-8000-000000000001';
const otherReportId = 'a0a0a0a0-0000-4000-8000-000000000002';
const contentId = 'c0a0a0a0-0000-4000-8000-000000000001';
const reporter = {
  id: '6f1d3c1e-0000-4000-8000-000000000003',
  displayName: 'Camille Roux',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const author = {
  id: otherUser.id,
  displayName: otherUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

const reportPath = `/api/v1/admin/reports/${reportId}`;
const removePath = `${reportPath}/remove-content`;
const restorePath = `${reportPath}/restore-content`;
const suspendPath = `/api/v1/admin/users/${author.id}/suspend`;
const unsuspendPath = `/api/v1/admin/users/${author.id}/unsuspend`;

function visibleContent(overrides: Partial<AdminReportContent> = {}): AdminReportContent {
  return {
    exists: true,
    removedAt: null,
    purged: false,
    currentText: null,
    photos: [],
    ...overrides,
  };
}

/** A V1 report, about a person: no content fields. */
function personReport(overrides: Partial<AdminReport> = {}): AdminReport {
  return {
    id: reportId,
    type: 'HumanBehavior',
    facts: 'Il a crié sur mon chien au parc.',
    status: 'Open',
    adminNote: null,
    createdAt: '2026-11-20T10:00:00Z',
    reporter,
    targetUser: author,
    targetDog: null,
    walk: null,
    contentKind: null,
    contentId: null,
    contentSnapshot: null,
    content: null,
    ...overrides,
  };
}

/** A report about a comment, with its copy and its current state. */
function commentReport(overrides: Partial<AdminReport> = {}): AdminReport {
  return personReport({
    type: 'Harassment',
    facts: 'Ce commentaire est une insulte.',
    contentKind: 'Comment',
    contentId,
    contentSnapshot: 'Quel sale chien',
    content: visibleContent({ currentText: 'Quel sale chien (modifié)' }),
    ...overrides,
  });
}

function messageReport(overrides: Partial<AdminReport> = {}): AdminReport {
  return commentReport({
    contentKind: 'Message',
    contentSnapshot: 'On se retrouve chez moi ce soir ?',
    content: visibleContent({ currentText: 'On se retrouve chez moi demain ?' }),
    ...overrides,
  });
}

const removed = (
  report: AdminReport,
  overrides: Partial<AdminReportContent> = {},
): AdminReport => ({
  ...report,
  content: { ...report.content!, removedAt: '2026-11-21T09:00:00Z', ...overrides },
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

type Role = 'admin' | 'member';

/** The routes every signed-in screen needs, for an administrator or an ordinary member. */
function baseRoutes(role: Role): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok({ ...testUser, isAdmin: role === 'admin' }),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/dogs': () => ok([]),
    [`GET /api/v1/users/${author.id}`]: () => problemResponse(404, 'user.not_found'),
  };
}

async function openAt(url: string, role: Role = 'admin') {
  await sessionStore.set(authResponse({ user: { isAdmin: role === 'admin' } }));
  await renderRouter(APP_DIR, { initialUrl: url });
}

const adminCalls = (calls: { path: string }[]) =>
  calls.filter((call) => call.path.startsWith('/api/v1/admin/'));

/** Serves one report that the actions below change, like the API would. */
function serveReport(initial: AdminReport, extra: Record<string, MockHandler> = {}) {
  let current = initial;
  const update = (next: AdminReport) => {
    current = next;
    return ok(next);
  };
  const result = mockApi({
    ...baseRoutes('admin'),
    [`GET ${reportPath}`]: () => ok(current),
    [`PATCH ${reportPath}`]: (call) =>
      update({ ...current, status: (call.json as { status: ReportStatus }).status }),
    [`POST ${removePath}`]: () => update(removed(current)),
    [`POST ${restorePath}`]: () =>
      update({ ...current, content: { ...current.content!, removedAt: null } }),
    'GET /api/v1/admin/reports': () => ok([current]),
    ...extra,
  });
  return result;
}

/** Presses the button of the last alert that has this label. */
async function pressAlert(alert: jest.SpyInstance, label: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((button) => button.text === label)!.onPress?.());
}

const lastAlert = (alert: jest.SpyInstance) => alert.mock.calls.at(-1)! as [string, string];

describe('entry on the Profile tab', () => {
  it('shows « Signalements » to an administrator, with the number of open reports', async () => {
    const { calls } = mockApi({
      ...baseRoutes('admin'),
      'GET /api/v1/admin/reports': () => ok([personReport(), personReport({ id: otherReportId })]),
    });
    await openAt('/profile');

    const entry = await screen.findByRole('button', {
      name: `${t.admin.entry}, ${format(t.admin.entryOpen.split('|')[1]!, { count: 2 })}`,
    });
    // The figure comes from the list itself: no other request for it.
    const asked = adminCalls(calls).map((call) => call.path);
    expect(asked.filter((path) => path.includes('/reports'))).toEqual([
      '/api/v1/admin/reports?status=Open&limit=100',
    ]);

    await fireEvent.press(entry);
    await waitFor(() => expect(screen).toHavePathname('/admin/reports'));
    // The list is titled like its row (charter 6.4).
    expect(topHeader().title).toBe('Signalements');
  });

  it('says so when there is no open report', async () => {
    mockApi({ ...baseRoutes('admin'), 'GET /api/v1/admin/reports': () => ok([]) });
    await openAt('/profile');
    expect(
      await screen.findByRole('button', { name: `${t.admin.entry}, ${t.admin.entryNone}` }),
    ).toBeTruthy();
  });

  it('does not show the entry to a member, and asks the administration for nothing', async () => {
    const { calls } = mockApi({ ...baseRoutes('member') });
    await openAt('/profile', 'member');

    expect(await screen.findByText(t.settings.title)).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.path === '/api/v1/me')).toBe(true));
    expect(screen.queryByText(t.admin.entry)).toBeNull();
    expect(screen.queryByText(new RegExp(t.admin.entry))).toBeNull();
    expect(adminCalls(calls)).toEqual([]);
  });

  it('drops the entry when the account lost the role since the session was stored', async () => {
    mockApi({ ...baseRoutes('member') });
    // The stored session still says administrator; the fresh `GET /me` says otherwise.
    await sessionStore.set(authResponse({ user: { isAdmin: true } }));
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(screen.queryByText(t.admin.entry)).toBeNull());
  });
});

describe('the routes are for administrators only', () => {
  it.each([
    ['the list', '/admin/reports'],
    ['a report', `/admin/reports/${reportId}`],
  ])('%s shows a refusal to a member and calls nothing', async (_label, url) => {
    const { calls } = mockApi({ ...baseRoutes('member') });
    await openAt(url, 'member');

    expect(await screen.findByText(t.admin.forbiddenTitle)).toBeTruthy();
    expect(screen.getByText(t.errors['admin.forbidden'])).toBeTruthy();
    expect(adminCalls(calls)).toEqual([]);
  });

  it('shows the API’s refusal when the role was lost since the last launch (403)', async () => {
    mockApi({
      ...baseRoutes('admin'),
      'GET /api/v1/admin/reports': () => problemResponse(403, 'admin.forbidden'),
    });
    await openAt('/admin/reports');

    expect(await screen.findByText(t.errors['admin.forbidden'])).toBeTruthy();
    // Nothing to retry: the only way out is back.
    expect(screen.getByRole('button', { name: t.common.back })).toBeTruthy();
  });

  it('shows the same refusal on a report', async () => {
    mockApi({
      ...baseRoutes('admin'),
      [`GET ${reportPath}`]: () => problemResponse(403, 'admin.forbidden'),
    });
    await openAt(`/admin/reports/${reportId}`);
    expect(await screen.findByText(t.errors['admin.forbidden'])).toBeTruthy();
  });
});

describe('the list of reports', () => {
  const reports = [
    commentReport({ id: reportId }),
    personReport({
      id: otherReportId,
      type: 'BiteOrInjury',
      targetDog: { id: testDog.id, name: 'Biscotte', members: [dogMember(testUser, 'primary')] },
      targetUser: null,
    }),
  ];

  it('asks for the open reports first and shows each with its category, subject, date and status', async () => {
    const { calls } = mockApi({
      ...baseRoutes('admin'),
      'GET /api/v1/admin/reports': () => ok(reports),
    });
    await openAt('/admin/reports');

    const comment = await screen.findByRole('button', {
      name: format(t.admin.rowA11y, {
        type: enumLabel('ReportType', 'Harassment'),
        subject: 'Commentaire de Hugo Bernard',
        status: 'Ouvert',
      }),
    });
    expect(comment).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: format(t.admin.rowA11y, {
          type: enumLabel('ReportType', 'BiteOrInjury'),
          subject: 'Chien : Biscotte',
          status: 'Ouvert',
        }),
      }),
    ).toBeTruthy();
    expect(adminCalls(calls)[0]!.path).toBe('/api/v1/admin/reports?status=Open&limit=100');

    await fireEvent.press(comment);
    await waitFor(() => expect(screen).toHavePathname(`/admin/reports/${reportId}`));
  });

  it('filters by status', async () => {
    const closed = commentReport({ id: otherReportId, status: 'Closed', type: 'Spam' });
    const { calls } = mockApi({
      ...baseRoutes('admin'),
      'GET /api/v1/admin/reports': (call) =>
        ok(call.path.includes('status=Closed') ? [closed] : reports),
    });
    await openAt('/admin/reports');
    await screen.findByText(enumLabel('ReportType', 'Harassment'));

    await fireEvent.press(screen.getByRole('radio', { name: enumLabel('ReportStatus', 'Closed') }));

    expect(await screen.findByText(enumLabel('ReportType', 'Spam'))).toBeTruthy();
    expect(screen.queryByText(enumLabel('ReportType', 'Harassment'))).toBeNull();
    expect(adminCalls(calls).at(-1)!.path).toBe('/api/v1/admin/reports?status=Closed&limit=100');
  });

  it('says so when a status has no report', async () => {
    mockApi({ ...baseRoutes('admin'), 'GET /api/v1/admin/reports': () => ok([]) });
    await openAt('/admin/reports');
    expect(await screen.findByText(t.admin.emptyTitle)).toBeTruthy();
  });

  it('marks a report whose content is already removed', async () => {
    mockApi({
      ...baseRoutes('admin'),
      'GET /api/v1/admin/reports': () => ok([removed(commentReport())]),
    });
    await openAt('/admin/reports');
    expect(await screen.findByText(t.admin.removedBadge)).toBeTruthy();
  });
});

describe('a report about a person, a dog or a walk (V1)', () => {
  const dogReport = personReport({
    type: 'Altercation',
    targetUser: null,
    targetDog: {
      id: testDog.id,
      name: 'Biscotte',
      members: [dogMember(author, 'primary')],
    },
  });

  it('shows the facts and the people involved, with a link to each profile, and no content', async () => {
    serveReport(dogReport);
    await openAt(`/admin/reports/${reportId}`);

    expect(await screen.findByText('Il a crié sur mon chien au parc.')).toBeTruthy();
    expect(screen.getByText('Chien : Biscotte')).toBeTruthy();
    expect(screen.queryByText(t.admin.contentTitle)).toBeNull();
    // No content: nothing to remove or restore.
    expect(screen.queryByText(t.admin.removeTitle)).toBeNull();
    expect(screen.queryByText(t.admin.restoreTitle)).toBeNull();

    await fireEvent.press(
      screen.getByRole('button', {
        name: `${format(t.adminOrganizations.openProfile, { name: author.displayName })}, ${format(t.admin.roleDogMember, { role: enumLabel('DogMemberRole', 'Owner'), dog: 'Biscotte' })}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/users/${author.id}`));
  });

  it('offers to suspend the owner of the dog’s account only through the reported person', async () => {
    serveReport(personReport());
    await openAt(`/admin/reports/${reportId}`);
    expect(await screen.findByRole('button', { name: t.admin.suspendButton })).toBeTruthy();
  });
});

describe('a report about a content', () => {
  it('shows the content as it was and as it is now, and its photos', async () => {
    serveReport(
      commentReport({
        content: visibleContent({
          currentText: 'Quel sale chien (modifié)',
          photos: [photoFixture(1), photoFixture(2)],
        }),
      }),
    );
    await openAt(`/admin/reports/${reportId}`);

    expect(await screen.findByText(t.admin.contentTitle)).toBeTruthy();
    expect(screen.getByText(t.admin.snapshotTitle)).toBeTruthy();
    expect(screen.getByText('Quel sale chien')).toBeTruthy();
    expect(screen.getByText(t.admin.currentTitle)).toBeTruthy();
    expect(screen.getByText('Quel sale chien (modifié)')).toBeTruthy();
    expect(screen.getByText(enumLabel('ReportContentKind', 'Comment'))).toBeTruthy();
    expect(screen.getByText(t.admin.stateVisible)).toBeTruthy();
    expect(screen.getAllByTestId('photo-thumbnail')).toHaveLength(2);
  });

  it('says « Contenu supprimé » when the author deleted it, and offers neither removal nor restoration', async () => {
    serveReport(
      commentReport({
        content: { exists: false, removedAt: null, purged: false, currentText: null, photos: [] },
      }),
    );
    await openAt(`/admin/reports/${reportId}`);

    expect(await screen.findByText(t.admin.stateDeleted)).toBeTruthy();
    // The copy kept with the report is still there.
    expect(screen.getByText('Quel sale chien')).toBeTruthy();
    expect(screen.queryByText(t.admin.currentTitle)).toBeNull();
    expect(screen.queryByText(t.admin.removeTitle)).toBeNull();
    expect(screen.queryByText(t.admin.restoreTitle)).toBeNull();
  });

  it('shows only the copy and the current text of a private message, never its conversation', async () => {
    const { calls } = serveReport(messageReport());
    await openAt(`/admin/reports/${reportId}`);

    expect(await screen.findByText('On se retrouve chez moi ce soir ?')).toBeTruthy();
    expect(screen.getByText('On se retrouve chez moi demain ?')).toBeTruthy();
    expect(screen.getByText(t.admin.messagePrivacy)).toBeTruthy();
    // No way to open the conversation, and the app never asks for it.
    expect(screen.queryByRole('button', { name: /conversation|discussion/i })).toBeNull();
    expect(screenCalls(calls).some((call) => /conversations|messages/.test(call.path))).toBe(false);
  });

  describe('removal', () => {
    it('requires a reason: an empty or too short one asks nothing and opens no confirmation', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const { calls } = serveReport(commentReport());
      await openAt(`/admin/reports/${reportId}`);
      const remove = await screen.findByRole('button', { name: t.admin.removeButton });

      await fireEvent.press(remove);
      const tooShort = format(t.adminOrganizations.reasonLength, { min: 3, max: 500 });
      expect(await screen.findByText(tooShort)).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText(t.admin.removeReason), '  ab ');
      await fireEvent.press(remove);
      expect(await screen.findByText(tooShort)).toBeTruthy();

      expect(alert).not.toHaveBeenCalled();
      expect(calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('asks for a confirmation that says the author will be told, then removes with the reason', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const { calls } = serveReport(commentReport());
      await openAt(`/admin/reports/${reportId}`);

      await fireEvent.changeText(
        await screen.findByLabelText(t.admin.removeReason),
        '  Insulte envers un membre  ',
      );
      await fireEvent.press(screen.getByRole('button', { name: t.admin.removeButton }));

      const [title, message] = lastAlert(alert);
      expect(title).toBe(t.admin.removeConfirmTitle);
      expect(message).toContain('Son auteur est prévenu');
      expect(message).toContain('il ne saura pas qui a signalé');
      // Nothing is sent before the confirmation.
      expect(calls.some((call) => call.method === 'POST')).toBe(false);

      await pressAlert(alert, t.admin.removeConfirm);

      // The reason is sent trimmed, and the screen now shows the content as removed, restorable.
      expect(await screen.findByRole('button', { name: t.admin.restoreButton })).toBeTruthy();
      const post = calls.find((call) => call.method === 'POST' && call.path === removePath);
      expect(post?.json).toEqual({ reason: 'Insulte envers un membre' });
      expect(screen.getByText(new RegExp('^Retiré le '))).toBeTruthy();
      expect(screen.queryByLabelText(t.admin.removeReason)).toBeNull();
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const { calls } = serveReport(commentReport());
      await openAt(`/admin/reports/${reportId}`);

      await fireEvent.changeText(await screen.findByLabelText(t.admin.removeReason), 'Insulte');
      await fireEvent.press(screen.getByRole('button', { name: t.admin.removeButton }));
      await pressAlert(alert, t.common.cancel);

      expect(calls.some((call) => call.method === 'POST')).toBe(false);
      expect(screen.getByLabelText(t.admin.removeReason)).toBeTruthy();
    });

    it('shows the error of the API when the removal fails', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      serveReport(commentReport(), {
        [`POST ${removePath}`]: () => problemResponse(409, 'report.no_content'),
      });
      await openAt(`/admin/reports/${reportId}`);

      await fireEvent.changeText(await screen.findByLabelText(t.admin.removeReason), 'Insulte');
      await fireEvent.press(screen.getByRole('button', { name: t.admin.removeButton }));
      await pressAlert(alert, t.admin.removeConfirm);

      expect(await screen.findByText(t.errors['report.no_content'])).toBeTruthy();
    });

    it('shows the refusal in the banner at the top of the page, and scrolls back to it', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
      serveReport(commentReport(), {
        [`POST ${removePath}`]: () => problemResponse(409, 'report.no_content'),
      });
      await openAt(`/admin/reports/${reportId}`);
      await fireEvent.changeText(await screen.findByLabelText(t.admin.removeReason), 'Insulte');
      await fireEvent.press(screen.getByRole('button', { name: t.admin.removeButton }));
      scrollTo.mockClear();
      await pressAlert(alert, t.admin.removeConfirm);

      const refusal = t.errors['report.no_content'];
      await screen.findByText(refusal);
      const title = enumLabel('ReportType', 'Harassment');
      // Texts come back in tree order: the banner is above the title, and said once.
      const texts = screen.getAllByText(/./).map((node) => node.props.children as unknown);
      expect(texts.filter((text) => text === refusal || text === title)).toEqual([refusal, title]);
      expect(scrollTo).toHaveBeenCalledTimes(1);

      // The next action starts with a clean page.
      await fireEvent.press(screen.getByRole('button', { name: t.admin.markReviewed }));
      await waitFor(() => expect(screen.queryByText(refusal)).toBeNull());
    });
  });

  describe('a report that cannot be read again', () => {
    /** Has a removal refused, then the report read again and refused with `status`. */
    async function refusedThenUnreadable(status: number, code: string) {
      const alert = jest.spyOn(Alert, 'alert');
      const read = readableUntilFail(() => commentReport());
      serveReport(commentReport(), {
        [`GET ${reportPath}`]: read.handler,
        [`POST ${removePath}`]: () => problemResponse(409, 'report.content_purged'),
      });
      await openAt(`/admin/reports/${reportId}`);
      await fireEvent.changeText(await screen.findByLabelText(t.admin.removeReason), 'Insulte');
      await fireEvent.press(screen.getByRole('button', { name: t.admin.removeButton }));
      read.fail(status, code);
      await pressAlert(alert, t.admin.removeConfirm);
      await read.refused();
    }

    it('keeps the reason and the refusal', async () => {
      await refusedThenUnreadable(429, 'rate_limit.exceeded');

      expect(screen.getByLabelText(t.admin.removeReason).props.value).toBe('Insulte');
      expect(screen.getByText(t.errors['report.content_purged'])).toBeTruthy();
    });

    it('still shows the refusal of the administration when the role was lost meanwhile', async () => {
      await refusedThenUnreadable(403, 'admin.forbidden');

      expect(screen.getByText(t.errors['admin.forbidden'])).toBeTruthy();
      expect(screen.queryByLabelText(t.admin.removeReason)).toBeNull();
    });
  });

  describe('restoration', () => {
    it('offers it for removed content, and puts the content back', async () => {
      const { calls } = serveReport(removed(commentReport()));
      await openAt(`/admin/reports/${reportId}`);

      // A removed content is not removed again: only its restoration is offered.
      const restore = await screen.findByRole('button', { name: t.admin.restoreButton });
      expect(screen.queryByRole('button', { name: t.admin.removeButton })).toBeNull();

      await fireEvent.press(restore);

      expect(await screen.findByRole('button', { name: t.admin.removeButton })).toBeTruthy();
      expect(calls.some((call) => call.method === 'POST' && call.path === restorePath)).toBe(true);
      expect(screen.queryByRole('button', { name: t.admin.restoreButton })).toBeNull();
    });

    it('is not offered once the files are erased', async () => {
      serveReport(removed(commentReport(), { purged: true }));
      await openAt(`/admin/reports/${reportId}`);

      expect(await screen.findByText(t.admin.statePurged)).toBeTruthy();
      expect(screen.getByText(t.admin.purgedNote)).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.admin.restoreButton })).toBeNull();
      // Nor can it be removed again.
      expect(screen.queryByRole('button', { name: t.admin.removeButton })).toBeNull();
      // The copy of the text stays readable.
      expect(screen.getByText('Quel sale chien')).toBeTruthy();
    });

    it('explains a refusal of the API (files erased in the meantime)', async () => {
      serveReport(removed(commentReport()), {
        [`POST ${restorePath}`]: () => problemResponse(409, 'report.content_purged'),
      });
      await openAt(`/admin/reports/${reportId}`);

      await fireEvent.press(await screen.findByRole('button', { name: t.admin.restoreButton }));
      expect(await screen.findByText(t.errors['report.content_purged'])).toBeTruthy();
    });
  });
});

describe('the status of a report', () => {
  it('marks a report as reviewed, offering the other two statuses afterwards', async () => {
    const { calls } = serveReport(personReport());
    await openAt(`/admin/reports/${reportId}`);

    // The current status is not offered.
    expect(await screen.findByRole('button', { name: t.admin.markReviewed })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.admin.reopen })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.admin.markReviewed }));

    expect(await screen.findByRole('button', { name: t.admin.reopen })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.admin.markReviewed })).toBeNull();
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.json).toEqual({ status: 'Reviewed' });
  });

  it('closes a report without content at once', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = serveReport(personReport());
    await openAt(`/admin/reports/${reportId}`);

    await fireEvent.press(await screen.findByRole('button', { name: t.admin.close }));

    expect(await screen.findByRole('button', { name: t.admin.reopen })).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
    expect(calls.find((call) => call.method === 'PATCH')?.json).toEqual({ status: 'Closed' });
  });

  it('warns before closing a report whose removed content could still be restored', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = serveReport(removed(commentReport()));
    await openAt(`/admin/reports/${reportId}`);

    await fireEvent.press(await screen.findByRole('button', { name: t.admin.close }));
    expect(lastAlert(alert)[0]).toBe(t.admin.closeConfirmTitle);
    expect(lastAlert(alert)[1]).toContain('tu ne pourras plus le rétablir');
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);

    await pressAlert(alert, t.admin.closeConfirm);
    expect(await screen.findByRole('button', { name: t.admin.reopen })).toBeTruthy();
    expect(calls.find((call) => call.method === 'PATCH')?.json).toEqual({ status: 'Closed' });
  });
});

describe('the account of the person', () => {
  const account = (status: 'Active' | 'Suspended') => () =>
    jsonResponse({ id: author.id, displayName: author.displayName, status });

  it('suspends after a confirmation, then offers only the reinstatement, after another one', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = serveReport(commentReport(), {
      [`POST ${suspendPath}`]: account('Suspended'),
      [`POST ${unsuspendPath}`]: account('Active'),
    });
    await openAt(`/admin/reports/${reportId}`);

    // Nothing says whether the account is suspended: both actions are offered at first.
    await fireEvent.press(await screen.findByRole('button', { name: t.admin.suspendButton }));
    expect(lastAlert(alert)[0]).toBe(
      format(t.admin.suspendConfirmTitle, { name: author.displayName }),
    );
    expect(calls.some((call) => call.path === suspendPath)).toBe(false);
    await pressAlert(alert, t.admin.suspendConfirm);

    expect(await screen.findByText(t.admin.accountSuspended)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.admin.suspendButton })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.admin.unsuspendButton }));
    expect(lastAlert(alert)[0]).toBe(
      format(t.admin.unsuspendConfirmTitle, { name: author.displayName }),
    );
    await pressAlert(alert, t.admin.unsuspendConfirm);

    expect(await screen.findByText(t.admin.accountActive)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.admin.unsuspendButton })).toBeNull();
    expect(screen.getByRole('button', { name: t.admin.suspendButton })).toBeTruthy();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
      suspendPath,
      unsuspendPath,
    ]);
  });

  it('never offers an administrator to suspend their own account', async () => {
    serveReport(
      personReport({
        targetUser: {
          id: testUser.id,
          displayName: testUser.displayName,
          photoUrl: null,
          photoThumbnailUrl: null,
          photoPlaceholder: null,
        },
      }),
    );
    await openAt(`/admin/reports/${reportId}`);

    expect(await screen.findByText('Il a crié sur mon chien au parc.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.admin.suspendButton })).toBeNull();
    expect(screen.queryByRole('button', { name: t.admin.unsuspendButton })).toBeNull();
  });
});

describe('moderation helpers', () => {
  it('offers removal only to content that exists and is visible', () => {
    expect(canRemoveContent(commentReport())).toBe(true);
    expect(canRemoveContent(removed(commentReport()))).toBe(false);
    expect(canRemoveContent(personReport())).toBe(false);
    expect(
      canRemoveContent(commentReport({ content: { ...visibleContent(), exists: false } })),
    ).toBe(false);
  });

  it('offers restoration only to removed content whose files still exist', () => {
    expect(canRestoreContent(removed(commentReport()))).toBe(true);
    expect(canRestoreContent(removed(commentReport(), { purged: true }))).toBe(false);
    expect(canRestoreContent(commentReport())).toBe(false);
    expect(canRestoreContent(personReport())).toBe(false);
    expect(canRestoreContent(removed(commentReport(), { exists: false }))).toBe(false);
  });

  it('accepts a reason of 3 to 500 characters once trimmed', () => {
    expect(validateAdminReason('')).toBeDefined();
    expect(validateAdminReason('  ab  ')).toBeDefined();
    expect(validateAdminReason(' abc ')).toBeUndefined();
    expect(validateAdminReason('a'.repeat(500))).toBeUndefined();
    expect(validateAdminReason('a'.repeat(501))).toBeDefined();
  });
});

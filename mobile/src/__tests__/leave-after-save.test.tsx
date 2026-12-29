import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { enumLabel, t } from '@/strings';
import {
  authResponse,
  carerProfile,
  changeRequestFixture,
  myMembership,
  orgId,
  organizationDetail,
  organizationSummary,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

const APP_DIR = './src/app';
const walk = walkDetail({
  id: 'a1a1a1a1-0000-4000-8000-000000000001',
  title: 'Balade du soir',
  isOrganizer: true,
  organizer: {
    id: testUser.id,
    displayName: testUser.displayName,
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  },
});
const path = `/api/v1/walks/${walk.id}`;

afterEach(async () => {
  await act(() => sessionStore.clear());
});

/** Presses the submit button without waiting for the save, which the test holds on the network. */
async function pressSave(name: string = t.common.save) {
  // `fireEvent.press` would wait for the handler's promise, held on purpose.
  let node: ReturnType<typeof screen.getByRole> | null = screen.getByRole('button', { name });
  while (node && !node.props.onClick) node = node.parent;
  const onPress = node!.props.onClick as (event: unknown) => void;
  await act(async () => {
    onPress({ nativeEvent: {}, stopPropagation() {}, preventDefault() {} });
  });
}

/** The stack is « Balades » > the walk > its edit form, with the save held on the network. */
async function openEditWithSaveHeld() {
  let release: (response: Response) => void = () => {};
  mockApi({
    [`GET ${path}`]: () => ok(walk),
    [`PATCH ${path}`]: () => new Promise<Response>((resolve) => (release = resolve)),
    'GET /api/v1/me/dogs': () => ok([]),
  });
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByLabelText(t.discover.mapLabel);
  await act(() => router.push(`/walks/${walk.id}`));
  await screen.findByText(walk.title);
  await act(() => router.push(`/walks/${walk.id}/edit`));
  await screen.findByDisplayValue(walk.title);
  return { release: (response: Response) => release(response) };
}

describe('going back while a save is running', () => {
  it('does not pop a second screen when the save ends after the person left', async () => {
    const { release } = await openEditWithSaveHeld();

    await pressSave();
    await act(() => router.back());
    expect(screen).toHavePathname(`/walks/${walk.id}`);

    await act(async () => release(ok(walk)));
    // The walk is saved; the person stays where they went back to, not one screen further.
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walk.id}`));
    expect(screen.getByText(walk.title)).toBeTruthy();
  });

  it('still goes back when the person stayed on the form', async () => {
    const { release } = await openEditWithSaveHeld();

    await pressSave();
    await act(async () => release(ok(walk)));

    await waitFor(() => expect(screen).toHavePathname(`/walks/${walk.id}`));
  });
});

/**
 * The other forms whose save is followed by a navigation. The stack is « Balades » > `under` > the
 * form, with `save` held on the network: the person goes back to `under`, then the save ends.
 */
const forms: {
  name: string;
  under: string;
  form: string;
  save: string;
  answer: unknown;
  submitLabel: string;
  routes?: Record<string, MockHandler>;
  /** Waits for the form, and fills in what it requires. */
  fill: () => Promise<unknown>;
}[] = [
  {
    name: 'the edit form of an organisation',
    under: `/organizations/${orgId}`,
    form: `/organizations/${orgId}/edit`,
    save: `PATCH /api/v1/organizations/${orgId}`,
    answer: organizationSummary(),
    submitLabel: t.common.save,
    routes: {
      [`GET /api/v1/organizations/${orgId}`]: () =>
        ok(organizationDetail({ myMembership: myMembership('Owner') })),
    },
    fill: () => screen.findByLabelText(t.organization.city),
  },
  {
    name: 'the change request of an organisation',
    under: `/organizations/${orgId}/edit`,
    form: `/organizations/${orgId}/change-request`,
    save: `POST /api/v1/organizations/${orgId}/change-requests`,
    answer: changeRequestFixture(),
    submitLabel: t.organization.change.send,
    routes: {
      [`GET /api/v1/organizations/${orgId}`]: () =>
        ok(organizationDetail({ myMembership: myMembership('Owner') })),
    },
    fill: async () => {
      await fireEvent.changeText(
        await screen.findByLabelText(t.organization.change.newName),
        'Amicale canine du lac',
      );
    },
  },
  {
    name: 'the form of a new organisation',
    under: '/organizations',
    form: '/organizations/new',
    save: 'POST /api/v1/organizations',
    answer: organizationSummary({ status: 'Pending' }),
    submitLabel: t.organization.createSubmit,
    fill: async () => {
      await fireEvent.changeText(
        await screen.findByLabelText(t.organization.name),
        'Club canin du lac',
      );
      await fireEvent.press(
        screen.getByRole('radio', { name: enumLabel('OrganizationKind', 'Club') }),
      );
    },
  },
  {
    name: 'the carer profile',
    under: '/organizations',
    form: '/carer-profile',
    save: 'PUT /api/v1/me/carer-profile',
    answer: carerProfile(),
    submitLabel: t.carer.save,
    routes: { 'GET /api/v1/me/carer-profile': () => ok(carerProfile()) },
    fill: () => screen.findByRole('switch', { name: t.carer.available }),
  },
  {
    name: '« Ma zone », the last step of the welcome',
    under: '/organizations',
    form: '/home-area?welcome=1',
    save: 'PUT /api/v1/me/home-area',
    answer: { label: 'Altkirch', latitude: 47.5, longitude: 7.15, radiusMeters: 1414 },
    submitLabel: t.homeArea.save,
    fill: async () => {
      await fireEvent(await screen.findByTestId('meeting-point-map'), 'press', {
        nativeEvent: { coordinate: { latitude: 47.51234, longitude: 7.16789 } },
      });
      await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Altkirch');
    },
  },
];

describe.each(forms)('going back while a save is running: $name', (form) => {
  it('stays where the person went back to when the save ends', async () => {
    let release: ((response: Response) => void) | undefined;
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
      ...form.routes,
      [form.save]: () => new Promise<Response>((resolve) => (release = resolve)),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByLabelText(t.discover.mapLabel);
    await act(() => router.push(form.under as never));
    await act(() => router.push(form.form as never));
    await form.fill();

    await pressSave(form.submitLabel);
    await waitFor(() => expect(release).toBeDefined());
    await act(() => router.back());
    expect(screen).toHavePathname(form.under);

    await act(async () => release!(ok(form.answer)));
    // Let what follows the save run: a navigation, if there were one, would happen now.
    await act(() => jest.advanceTimersByTimeAsync(100));
    expect(screen).toHavePathname(form.under);
  });
});

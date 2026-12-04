import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { PropsWithChildren } from 'react';
import { Alert } from 'react-native';

import { errorMessage } from '@/api/errors';
import { useUploadDraftPhoto } from '@/api/photos';

import { sessionStore } from '@/auth/sessionStore';
import { pickPhoto } from '@/lib/photoPicker';
import { resetWelcomeNudge } from '@/lib/welcomeNudge';
import { t } from '@/strings';
import { authResponse, publicUser, testDog, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';

jest.mock('@/lib/photoPicker', () => ({
  pickPhoto: jest.fn(),
  CameraPermissionError: class CameraPermissionError extends Error {},
}));

const APP_DIR = './src/app';
const photo = { uri: 'file:///tmp/photo.jpg', name: 'photo.jpg', type: 'image/jpeg' };

beforeEach(() => resetWelcomeNudge());
afterEach(async () => {
  await act(() => sessionStore.clear());
});

async function openProfile() {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/profile' });
}

describe('profile tab', () => {
  it('shows my profile and my dogs as cards', async () => {
    mockApi({
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok({ ...testUser, bio: 'Marcheuse du dimanche' }),
      'GET /api/v1/me/dogs': () => ok([testDog]),
    });
    await openProfile();

    expect(await screen.findByText('Bonjour Léa Martin !')).toBeTruthy();
    expect(await screen.findByText('Biscotte')).toBeTruthy();
    expect(screen.getByText('Moyen · À l’aise')).toBeTruthy();
    expect(await screen.findByText('Marcheuse du dimanche')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.dog.add })).toBeTruthy();
  });

  it('says « aussi avec » on my profile for a dog I share', async () => {
    const lea = {
      id: 'human-lea',
      displayName: 'Léa Roy',
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    };
    mockApi({
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () =>
        ok([
          { ...testDog, id: 'd1', name: 'Biscotte' },
          {
            ...testDog,
            id: 'd2',
            name: 'Noux',
            members: [
              { user: testUser, role: 'Owner', isPrimary: true },
              { user: lea, role: 'Owner', isPrimary: false },
            ],
          },
        ]),
    });
    await openProfile();

    expect(await screen.findByText('Noux')).toBeTruthy();
    expect(screen.getAllByText(/aussi avec/)).toHaveLength(1);
    expect(screen.getByText('aussi avec Léa Roy')).toBeTruthy();
  });

  it('invites to add a first dog when there is none', async () => {
    mockApi({
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openProfile();
    expect(await screen.findByText(t.dog.myDogsEmptyTitle)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.dog.add }));
    expect(await screen.findByText(t.dog.name)).toBeTruthy();
    expect(screen).toHavePathname('/dogs/new');
  });

  it('shows a French error with a retry when dogs cannot be loaded', async () => {
    mockApi({
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await openProfile();
    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.retry })).toBeTruthy();
  });

  it('opens a dog from its card', async () => {
    mockApi({
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
    });
    await openProfile();
    await fireEvent.press(await screen.findByText('Biscotte'));
    expect(await screen.findByText('Border collie')).toBeTruthy();
    expect(screen).toHavePathname(`/dogs/${testDog.id}`);
  });
});

describe('edit profile', () => {
  const routes = () => ({
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
  });

  it('saves the name and bio, and updates the session and the profile screen', async () => {
    const updated = { ...testUser, displayName: 'Léa M.', bio: 'Salut !' };
    const { calls } = mockApi({
      ...routes(),
      'PATCH /api/v1/me': () => ok(updated),
    });
    await openProfile();
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));

    const name = await screen.findByDisplayValue('Léa Martin');
    await fireEvent.changeText(name, '  Léa M.  ');
    await fireEvent.changeText(screen.getByLabelText(t.profile.bio), ' Salut ! ');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByText('Bonjour Léa M. !')).toBeTruthy();
    expect(screen).toHavePathname('/profile');
    expect(calls.find((c) => c.method === 'PATCH')?.json).toEqual({
      displayName: 'Léa M.',
      bio: 'Salut !',
      interestTags: [],
      showLastActive: true,
    });
    expect(sessionStore.getSession()?.user.displayName).toBe('Léa M.');
  });

  it('requires a display name and sends nothing', async () => {
    const { calls } = mockApi(routes());
    await openProfile();
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await fireEvent.changeText(await screen.findByDisplayValue('Léa Martin'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByText(t.common.required)).toBeTruthy();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('shows the server validation error on the right field', async () => {
    mockApi({
      ...routes(),
      'PATCH /api/v1/me': () =>
        problemResponse(400, 'validation.failed', { errors: { displayName: ['invalid'] } }),
    });
    await openProfile();
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await fireEvent.press(await screen.findByRole('button', { name: t.common.save }));

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(screen.getByText(t.errors['validation.failed'])).toBeTruthy();
  });

  it('uploads the chosen photo as multipart after saving the profile', async () => {
    jest.mocked(pickPhoto).mockResolvedValue(photo);
    const withPhoto = {
      ...testUser,
      photoUrl: '/photos/new.jpg',
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    };
    const { calls } = mockApi({
      ...routes(),
      'PATCH /api/v1/me': () => ok(testUser),
      'PUT /api/v1/me/photo': () => ok(withPhoto),
    });
    await openProfile();
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await fireEvent.press(await screen.findByRole('button', { name: t.photo.fromLibrary }));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() => expect(sessionStore.getSession()?.user.photoUrl).toBe('/photos/new.jpg'));
    const upload = calls.find((c) => c.method === 'PUT');
    expect(upload?.path).toBe('/api/v1/me/photo');
    expect(upload?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    const file = upload?.form?.get('file') as File;
    expect(file).toBeInstanceOf(Blob);
    expect(file.name).toBe('photo.jpg');
    expect(file.type).toBe('image/jpeg');
    expect(screen).toHavePathname('/profile');
  });

  it.each([
    ['photo.too_large', 413],
    ['photo.unsupported_type', 415],
  ])('explains the API photo error %s in French', async (code, status) => {
    jest.mocked(pickPhoto).mockResolvedValue(photo);
    mockApi({
      ...routes(),
      'PATCH /api/v1/me': () => ok(testUser),
      'PUT /api/v1/me/photo': () => problemResponse(status, code),
    });
    await openProfile();
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await fireEvent.press(await screen.findByRole('button', { name: t.photo.fromLibrary }));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByText(t.errors[code as 'photo.too_large'])).toBeTruthy();
    expect(screen.getByText(t.profile.photoSaveFailed)).toBeTruthy();
    expect(screen).toHavePathname('/edit-profile');
  });
});

describe('photos of my profile', () => {
  const withPhotos = {
    ...testUser,
    photoUrl: '/photos/me.jpg',
    photoThumbnailUrl: null,
    photoPlaceholder: null,
    coverUrl: '/photos/cover.jpg',
    coverThumbnailUrl: null,
    coverPlaceholder: null,
  };

  /** Presses the button of the last `Alert.alert` that has the given style. */
  async function pressAlertButton(alert: jest.SpyInstance, style: 'destructive' | 'cancel') {
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.style === style)!.onPress?.());
  }

  async function openEdit(me: () => unknown, extra: Record<string, () => Response> = {}) {
    const { calls } = mockApi({
      'GET /api/v1/me': () => ok(me()),
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
      ...extra,
    });
    await sessionStore.set(authResponse({ user: me() as Partial<typeof testUser> }));
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await screen.findByDisplayValue('Léa Martin');
    return calls;
  }

  it('offers to delete the photo and the cover only while they exist', async () => {
    await openEdit(() => testUser);
    expect(screen.queryByRole('button', { name: t.photo.remove })).toBeNull();
    expect(screen.queryByRole('button', { name: t.photo.removeCover })).toBeNull();
  });

  it('deletes my profile photo after a confirmation, then reads my profile again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let me = withPhotos;
    const calls = await openEdit(() => me, {
      'DELETE /api/v1/me/photo': () => {
        me = { ...me, photoUrl: null as never };
        return new Response(null, { status: 204 });
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: t.photo.remove }));
    expect(alert.mock.calls.at(-1)![0]).toBe(t.photo.removeConfirmTitle);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await pressAlertButton(alert, 'destructive');

    await waitFor(() => expect(sessionStore.getSession()?.user.photoUrl).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
      '/api/v1/me/photo',
    ]);
    expect(screen.queryByRole('button', { name: t.photo.remove })).toBeNull();
    // The cover is untouched.
    expect(sessionStore.getSession()?.user.coverUrl).toBe('/photos/cover.jpg');
    alert.mockRestore();
  });

  it('deletes nothing when the confirmation is cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const calls = await openEdit(() => withPhotos);

    await fireEvent.press(screen.getByRole('button', { name: t.photo.removeCover }));
    expect(alert.mock.calls.at(-1)![0]).toBe(t.photo.removeCoverConfirmTitle);
    await pressAlertButton(alert, 'cancel');

    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(screen.getByRole('button', { name: t.photo.removeCover })).toBeTruthy();
    alert.mockRestore();
  });

  it('deletes my cover after a confirmation, then reads my profile again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let me = withPhotos;
    const calls = await openEdit(() => me, {
      'DELETE /api/v1/me/cover': () => {
        me = { ...me, coverUrl: null as never };
        return new Response(null, { status: 204 });
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: t.photo.removeCover }));
    await pressAlertButton(alert, 'destructive');

    await waitFor(() => expect(sessionStore.getSession()?.user.coverUrl).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
      '/api/v1/me/cover',
    ]);
    expect(screen.queryByRole('button', { name: t.photo.removeCover })).toBeNull();
    expect(sessionStore.getSession()?.user.photoUrl).toBe('/photos/me.jpg');
    alert.mockRestore();
  });

  it('shows the error of a failed deletion and keeps the photo', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openEdit(() => withPhotos, {
      'DELETE /api/v1/me/photo': () => problemResponse(429, 'rate_limit.exceeded'),
    });

    await fireEvent.press(screen.getByRole('button', { name: t.photo.remove }));
    await pressAlertButton(alert, 'destructive');

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.photo.remove })).toBeTruthy();
    expect(sessionStore.getSession()?.user.photoUrl).toBe('/photos/me.jpg');
    alert.mockRestore();
  });

  it('crops the cover to 16:9 and uploads it as multipart after saving the profile', async () => {
    jest.mocked(pickPhoto).mockResolvedValue(photo);
    const calls = await openEdit(() => testUser, {
      'PATCH /api/v1/me': () => ok(testUser),
      'PUT /api/v1/me/cover': () =>
        ok({
          ...testUser,
          coverUrl: '/photos/new-cover.jpg',
          coverThumbnailUrl: null,
          coverPlaceholder: null,
        }),
    });

    await fireEvent.press(screen.getByRole('button', { name: t.photo.coverFromLibrary }));
    expect(pickPhoto).toHaveBeenCalledWith('library', { aspect: [16, 9] });
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() =>
      expect(sessionStore.getSession()?.user.coverUrl).toBe('/photos/new-cover.jpg'),
    );
    const upload = calls.find((c) => c.method === 'PUT');
    expect(upload?.path).toBe('/api/v1/me/cover');
    expect(upload?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect((upload?.form?.get('file') as File).name).toBe('photo.jpg');
    // No avatar was chosen: nothing is sent for it.
    expect(calls.some((c) => c.path === '/api/v1/me/photo')).toBe(false);
    expect(screen).toHavePathname('/profile');
  });

  it('explains a refused cover in French and stays on the form', async () => {
    jest.mocked(pickPhoto).mockResolvedValue(photo);
    await openEdit(() => testUser, {
      'PATCH /api/v1/me': () => ok(testUser),
      'PUT /api/v1/me/cover': () => problemResponse(413, 'photo.too_large'),
    });

    await fireEvent.press(screen.getByRole('button', { name: t.photo.coverFromLibrary }));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByText(t.errors['photo.too_large'])).toBeTruthy();
    expect(screen.getByText(t.profile.coverSaveFailed)).toBeTruthy();
    expect(screen).toHavePathname('/edit-profile');
  });
});

describe('photo drafts', () => {
  const clients: QueryClient[] = [];
  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
  });

  it('translates the error photo.draft_limit (21st pending photo) in French', async () => {
    mockApi({ 'POST /api/v1/photos': () => problemResponse(409, 'photo.draft_limit') });
    await sessionStore.set(authResponse());
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    clients.push(client);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = await renderHook(() => useUploadDraftPhoto(), { wrapper });

    let failure: unknown;
    await act(async () => {
      failure = await result.current.mutateAsync(photo).catch((error: unknown) => error);
    });

    expect(errorMessage(failure)).toBe(t.errors['photo.draft_limit']);
    expect(t.errors['photo.draft_limit']).toMatch(/20/);
    await act(() => sessionStore.clear());
  });

  it('uploads a draft as multipart and returns its thumbnail', async () => {
    const draft = {
      id: 'p1',
      url: '/photos/p1.jpg',
      thumbnailUrl: '/photos/p1-t.jpg',
      smallThumbnailUrl: null,
      placeholder: null,
      width: 800,
      height: 600,
    };
    const { calls } = mockApi({
      'POST /api/v1/photos': () =>
        new Response(JSON.stringify(draft), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await sessionStore.set(authResponse());
    const client = new QueryClient();
    clients.push(client);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = await renderHook(() => useUploadDraftPhoto(), { wrapper });

    let created: unknown;
    await act(async () => {
      created = await result.current.mutateAsync(photo);
    });

    expect(created).toEqual(draft);
    expect(calls[0]?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect((calls[0]?.form?.get('file') as File).type).toBe('image/jpeg');
    await act(() => sessionStore.clear());
  });
});

describe('first-run nudge', () => {
  const newMember = { displayName: 'Nouveau membre' };

  it('opens the edit-profile screen with a welcome sentence after sign-in', async () => {
    mockApi({
      'GET /api/v1/me': () => ok({ ...testUser, ...newMember }),
      'GET /api/v1/me/dogs': () => ok([]),
      'PATCH /api/v1/me': () => ok({ ...testUser, displayName: 'Léa' }),
    });
    await sessionStore.set(authResponse({ user: newMember }));
    await renderRouter(APP_DIR, { initialUrl: '/' });

    expect(await screen.findByText(t.profile.welcome)).toBeTruthy();
    expect(screen).toHavePathname('/edit-profile');
    expect(screen.queryByDisplayValue('Nouveau membre')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText(t.profile.displayName), 'Léa');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    // No dog yet: the next step is a choice (task 63), not an obligation to add one.
    expect(await screen.findByText(t.welcome.intro)).toBeTruthy();
    expect(screen).toHavePathname('/welcome');
    expect(screen.queryByText(t.profile.welcome)).toBeNull();
    expect(screen.queryByText(t.dog.welcome)).toBeNull();
  });

  it('goes back to the app after the welcome edit when the member already has a dog', async () => {
    mockApi({
      'GET /api/v1/me': () => ok({ ...testUser, ...newMember }),
      'GET /api/v1/me/dogs': () => ok([testDog]),
      'PATCH /api/v1/me': () => ok({ ...testUser, displayName: 'Léa' }),
    });
    await sessionStore.set(authResponse({ user: newMember }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText(t.profile.welcome);

    await fireEvent.changeText(screen.getByLabelText(t.profile.displayName), 'Léa');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
    expect(screen.queryByText(t.dog.welcome)).toBeNull();
  });

  it('does not push a dog on someone editing their profile later', async () => {
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([]),
      'PATCH /api/v1/me': () => ok({ ...testUser, displayName: 'Léa M.' }),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.editButton }));
    await fireEvent.changeText(await screen.findByDisplayValue('Léa Martin'), 'Léa M.');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() => expect(screen).toHavePathname('/profile'));
    expect(screen.queryByText(t.dog.welcome)).toBeNull();
  });

  it('does not open again once dismissed', async () => {
    mockApi({});
    await sessionStore.set(authResponse({ user: newMember }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: t.profile.later }));
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();

    // A profile refresh must not reopen it.
    await act(() => sessionStore.updateUser({ ...testUser, ...newMember, bio: 'x' }));
    expect(screen).toHavePathname('/');
  });

  it('stays quiet for a member who already has a name', async () => {
    mockApi({});
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
  });
});

describe('public profile', () => {
  const other = '6f1d3c1e-0000-4000-8000-0000000000aa';

  it('shows name, bio and dogs, read-only', async () => {
    mockApi({
      [`GET /api/v1/users/${other}`]: () =>
        ok(
          publicUser({
            id: other,
            displayName: 'Paul Durand',
            bio: 'Petit chien, grandes balades',
            dogs: [
              {
                ...testDog,
                members: [
                  {
                    user: {
                      id: other,
                      displayName: 'Paul Durand',
                      photoUrl: null,
                      photoThumbnailUrl: null,
                      photoPlaceholder: null,
                    },
                    role: 'Owner',
                    isPrimary: true,
                  },
                ],
                name: 'Pixel',
              },
            ],
          }),
        ),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${other}` });

    expect(await screen.findByText('Paul Durand')).toBeTruthy();
    expect(screen.getByText('Petit chien, grandes balades')).toBeTruthy();
    expect(screen.getByText('Les chiens de Paul Durand')).toBeTruthy();
    expect(screen.getByText('Pixel')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.profile.editButton })).toBeNull();
  });

  it('adds « aussi avec » on a shared dog, not on a dog of one human only', async () => {
    const paul = {
      id: other,
      displayName: 'Paul Durand',
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    };
    const lea = {
      id: 'human-lea',
      displayName: 'Léa Roy',
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    };
    mockApi({
      [`GET /api/v1/users/${other}`]: () =>
        ok(
          publicUser({
            id: other,
            displayName: 'Paul Durand',
            dogs: [
              {
                ...testDog,
                id: 'd1',
                name: 'Pixel',
                members: [{ user: paul, role: 'Owner', isPrimary: true }],
              },
              {
                ...testDog,
                id: 'd2',
                name: 'Noux',
                members: [
                  { user: paul, role: 'Owner', isPrimary: true },
                  { user: lea, role: 'Owner', isPrimary: false },
                ],
              },
            ],
          }),
        ),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${other}` });

    expect(await screen.findByText('Noux')).toBeTruthy();
    expect(screen.getAllByText(/aussi avec/)).toHaveLength(1);
    expect(screen.getByText('aussi avec Léa Roy')).toBeTruthy();
  });

  it('shows a French message for an unknown user', async () => {
    mockApi({ [`GET /api/v1/users/${other}`]: () => problemResponse(404, 'user.not_found') });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${other}` });
    expect(await screen.findByText(t.errors['user.not_found'])).toBeTruthy();
    expect(screen.getByText(t.profile.notFoundTitle)).toBeTruthy();
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
  });
});

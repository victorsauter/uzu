import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { useUploadDogPhoto } from '@/api/dogs';
import { useDeleteDogPhoto, useUploadMyCover } from '@/api/photos';
import { queryKeys, useUploadMyPhoto } from '@/api/profile';
import type { Dog } from '@/api/types';
import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import { authResponse, testDog } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

const picked = { uri: 'file:///tmp/new.jpg', name: 'new.jpg', type: 'image/jpeg' } as never;

/** What the API answers after an upload: the new original, its variant and its preview. */
const withNewPhoto = {
  photoUrl: '/photos/new.jpg',
  photoThumbnailUrl: '/photos/new-256.webp',
  photoPlaceholder: 'NEWHASH',
};

describe('a new photo shows at once, variants and preview included', () => {
  const clients: QueryClient[] = [];
  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
  });

  function setup() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    clients.push(queryClient);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    return { queryClient, wrapper };
  }

  const oldDog: Dog = {
    ...testDog,
    photoUrl: '/photos/old.jpg',
    photoThumbnailUrl: '/photos/old-256.webp',
    photoPlaceholder: 'OLDHASH',
  };

  it('a dog photo replaces the dog and its row in my list, from the response', async () => {
    mockApi({ [`PUT /api/v1/dogs/${testDog.id}/photo`]: () => ok({ ...oldDog, ...withNewPhoto }) });
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(queryKeys.dog(testDog.id), oldDog);
    queryClient.setQueryData(queryKeys.myDogs, [oldDog]);
    const { result } = await renderHook(() => useUploadDogPhoto(), { wrapper });

    await act(() => result.current.mutateAsync({ id: testDog.id, photo: picked }));

    const expected = expect.objectContaining(withNewPhoto);
    expect(queryClient.getQueryData(queryKeys.dog(testDog.id))).toEqual(expected);
    expect(queryClient.getQueryData(queryKeys.myDogs)).toEqual([expected]);
  });

  it('deleting a dog photo clears the variant and the preview too', async () => {
    mockApi({
      [`DELETE /api/v1/dogs/${testDog.id}/photo`]: () => new Response(null, { status: 204 }),
    });
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(queryKeys.dog(testDog.id), oldDog);
    const { result } = await renderHook(() => useDeleteDogPhoto(), { wrapper });

    await act(() => result.current.mutateAsync(testDog.id));

    expect(queryClient.getQueryData(queryKeys.dog(testDog.id))).toEqual(
      expect.objectContaining({
        photoUrl: null,
        photoThumbnailUrl: null,
        photoPlaceholder: null,
      }),
    );
  });

  it('my photo and my cover land in my profile and in the session, with their variants', async () => {
    const me = authResponse().user;
    const updated = {
      ...me,
      ...withNewPhoto,
      coverUrl: '/photos/cover.jpg',
      coverThumbnailUrl: '/photos/cover-828.webp',
      coverPlaceholder: 'COVERHASH',
    };
    mockApi({
      'PUT /api/v1/me/photo': () => ok(updated),
      'PUT /api/v1/me/cover': () => ok(updated),
    });
    await sessionStore.set(authResponse());
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(queryKeys.me, me);
    const photo = await renderHook(() => useUploadMyPhoto(), { wrapper });
    const cover = await renderHook(() => useUploadMyCover(), { wrapper });

    await act(() => photo.result.current.mutateAsync(picked));
    expect(queryClient.getQueryData(queryKeys.me)).toEqual(expect.objectContaining(withNewPhoto));
    expect(sessionStore.getSession()?.user).toEqual(expect.objectContaining(withNewPhoto));

    await act(() => cover.result.current.mutateAsync(picked));
    expect(sessionStore.getSession()?.user).toEqual(
      expect.objectContaining({ coverThumbnailUrl: '/photos/cover-828.webp' }),
    );
  });
});

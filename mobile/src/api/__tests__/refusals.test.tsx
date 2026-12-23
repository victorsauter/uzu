import { dehydrate, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { SessionProvider } from '@/auth';
import { problemResponse, souvenir, testUser } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

import { ApiError } from '../errors';
import { shouldPersistQuery } from '../persistence';
import { createQueryClient } from '../queryClient';
import { isRefusedForGood } from '../refusals';
import { useSetPaw, useSouvenir, useUpdateSouvenir } from '../souvenirs';

/** A refusal for good lasts until the thing is received again, whatever is written meanwhile (ADR 0079). */

const path = '/api/v1/souvenirs/s-1';
const detailKey = ['souvenirs', 'detail', 's-1'];
const gone = () => problemResponse(404, 'souvenir.not_found');
const tooMany = () => problemResponse(429, 'rate_limit.exceeded');

let queryClient: QueryClient;
beforeEach(() => {
  queryClient = createQueryClient();
  queryClient.setQueryData(['me'], testUser);
});
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  queryClient.clear();
});

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>
    <SessionProvider>{children}</SessionProvider>
  </QueryClientProvider>
);

/** The souvenir as its page reads it, with the writes that change it from elsewhere (the feed). */
async function readSouvenir(writes: { paw?: () => Response | Promise<Response> } = {}) {
  let answer: () => Response = () => ok(souvenir({ id: 's-1', pawCount: 2 }));
  mockApi({
    [`GET ${path}`]: () => answer(),
    [`PUT ${path}/paw`]: writes.paw ?? gone,
    [`PATCH ${path}`]: () => ok(souvenir({ id: 's-1', text: 'De retour' })),
  });
  const { result } = await renderHook(
    () => {
      const page = useSouvenir('s-1');
      // Read while rendering, as a page does: only what was read then renders again.
      return {
        data: page.data,
        error: page.error,
        refused: isRefusedForGood(page),
        refetch: page.refetch,
        paw: useSetPaw('s-1'),
        update: useUpdateSouvenir('s-1'),
      };
    },
    { wrapper },
  );
  await waitFor(() => expect(result.current.data).toBeDefined());
  return {
    result,
    /** The next reads answer this, starting now. */
    readAgain: async (next: () => Response) => {
      answer = next;
      await act(async () => {
        await result.current.refetch();
        // The library tells the screens in a later task.
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    },
    /** The next reads answer this; nothing is read now. */
    willAnswer: (next: () => Response) => {
      answer = next;
    },
    refused: () => result.current.refused,
  };
}

const status = (error: unknown) => (error instanceof ApiError ? error.status : undefined);

it('keeps the refusal, and its reason, when a later read fails for a passing reason', async () => {
  const { result, readAgain, refused } = await readSouvenir();
  await readAgain(gone);
  expect(refused()).toBe(true);

  await readAgain(tooMany);
  await readAgain(tooMany);
  expect(refused()).toBe(true);
  expect(status(result.current.error)).toBe(404);

  await readAgain(() => ok(souvenir({ id: 's-1' })));
  expect(refused()).toBe(false);
  await readAgain(tooMany);
  expect(refused()).toBe(false);
  expect(status(result.current.error)).toBe(429);
});

it('keeps the refusal through an optimistic write and its rollback', async () => {
  let send!: (response: Response) => void;
  const { result, readAgain, willAnswer, refused } = await readSouvenir({
    paw: () => new Promise<Response>((resolve) => (send = resolve)),
  });
  await readAgain(gone);
  willAnswer(tooMany);

  await act(async () => result.current.paw.mutate(true));
  await waitFor(() => expect(result.current.data?.pawedByMe).toBe(true));
  expect(refused()).toBe(true);

  await act(async () => send(gone()));
  await waitFor(() => expect(result.current.paw.isError).toBe(true));
  expect(result.current.data?.pawedByMe).toBe(false);
  expect(refused()).toBe(true);

  await readAgain(tooMany);
  expect(refused()).toBe(true);
  // Nor does it go to the device, from where it would come back as if it could be read.
  const saved = dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }).queries;
  expect(saved.map((query) => query.queryKey)).not.toContainEqual(detailKey);
});

it('keeps a refusal that arrives while an optimistic write is waiting, when it is rolled back', async () => {
  let send!: (response: Response) => void;
  const { result, readAgain, willAnswer, refused } = await readSouvenir({
    paw: () => new Promise<Response>((resolve) => (send = resolve)),
  });
  await act(async () => result.current.paw.mutate(true));
  await waitFor(() => expect(result.current.data?.pawedByMe).toBe(true));

  await readAgain(gone);
  willAnswer(tooMany);
  await act(async () => send(gone()));
  await waitFor(() => expect(result.current.paw.isError).toBe(true));
  await readAgain(tooMany);

  expect(result.current.data?.pawedByMe).toBe(false);
  expect(refused()).toBe(true);
});

it('ends the refusal when a write answers with the thing itself', async () => {
  const { result, readAgain, willAnswer, refused } = await readSouvenir();
  await readAgain(gone);
  willAnswer(tooMany);

  await act(async () => {
    await result.current.update.mutateAsync({ text: 'De retour' });
  });
  await readAgain(tooMany);

  expect(result.current.data?.text).toBe('De retour');
  expect(refused()).toBe(false);
});

it('remembers nothing for a query that holds no data', async () => {
  let answer = gone;
  mockApi({ [`GET ${path}`]: () => answer() });
  const { result } = await renderHook(() => useSouvenir('s-1'), { wrapper });
  await waitFor(() => expect(status(result.current.error)).toBe(404));

  answer = tooMany;
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(status(result.current.error)).toBe(429));
});

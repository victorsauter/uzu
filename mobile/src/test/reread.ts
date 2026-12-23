import { focusManager } from '@tanstack/react-query';
import { act, waitFor } from 'expo-router/testing-library';

import { ok, problemResponse, type MockHandler } from './mockApi';

/**
 * A `GET` that answers `read()` until `fail()`: the page is on screen, then cannot be read again.
 * A refusal, 429 unless told otherwise, because the query client does not retry it.
 */
export function readableUntilFail(read: () => unknown) {
  let refusal: { status: number; code: string } | null = null;
  let refused = 0;
  const handler: MockHandler = () => {
    if (!refusal) return ok(read());
    refused += 1;
    return problemResponse(refusal.status, refusal.code);
  };
  return {
    handler,
    fail: (status = 429, code = 'rate_limit.exceeded') => {
      refusal = { status, code };
      refused = 0;
    },
    /** Answers `read()` again. */
    recover: () => {
      refusal = null;
    },
    /** Waits until the page was read again and refused since `fail()`, and the screen had time to show it. */
    refused: async () => {
      await waitFor(() => expect(refused).toBeGreaterThan(0));
      await act(() => jest.advanceTimersByTimeAsync(100));
    },
  };
}

/** The app goes to the background and comes back `minutes` later: what is stale is read again. */
export async function comeBackAfter(minutes: number) {
  jest.setSystemTime(Date.now() + minutes * 60_000);
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

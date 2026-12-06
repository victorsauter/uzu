import { jsonResponse, problemResponse } from './fixtures';

/** Multipart body read back by the test runtime (Node's `FormData`). */
export interface MultipartBody {
  get(name: string): unknown;
}

export interface MockRequest {
  method: string;
  /** Path and query, without the origin (`/api/v1/dogs/abc`). */
  path: string;
  /** Parsed JSON body; `undefined` for no body or multipart. */
  json?: unknown;
  contentType: string | null;
  /** Parsed multipart body (photo uploads); `undefined` otherwise. */
  form?: MultipartBody;
  request: Request;
}

export type MockHandler = (request: MockRequest) => Response | Promise<Response>;

/**
 * Replaces the global `fetch` with a router: keys are `"METHOD /api/v1/path"`.
 * Unknown routes answer 404; sign-out's logout call always answers 204.
 * Returns the recorded calls, in order.
 */
export function mockApi(routes: Record<string, MockHandler>) {
  const calls: MockRequest[] = [];
  const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const contentType = request.headers.get('content-type');
    let json: unknown;
    if (contentType?.includes('json')) {
      try {
        json = await request.clone().json();
      } catch {
        json = undefined;
      }
    }
    let form: MockRequest['form'];
    if (contentType?.startsWith('multipart/form-data')) {
      form = (await request.clone().formData()) as unknown as MultipartBody;
    }
    const call: MockRequest = {
      method: request.method,
      path: url.pathname + url.search,
      json,
      form,
      contentType,
      request,
    };
    calls.push(call);
    if (call.method === 'POST' && url.pathname.endsWith('/auth/logout')) {
      return new Response(null, { status: 204 });
    }
    const handler = routes[`${call.method} ${url.pathname}`];
    return handler ? handler(call) : problemResponse(404, 'not_found');
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return { calls, fetchMock };
}

/**
 * The reads the root layout starts at launch for the tabs (`usePrefetchAtLaunch`): `GET /me`
 * (also sent by `useSessionUserSync`), the unread count, the inbox and the friend requests, my
 * dogs, my organisations and the Agenda's default view; and the first page of the feed when the
 * position is known.
 */
const LAUNCH_PATHS = new Set([
  '/api/v1/me',
  '/api/v1/me/conversations/unread-count',
  '/api/v1/me/conversations?filter=All&limit=30',
  '/api/v1/me/friend-requests?direction=Received&limit=20',
  '/api/v1/me/dogs',
  '/api/v1/me/organizations',
  '/api/v1/me/walks?role=Organizer&when=Upcoming',
  '/api/v1/me/walks?role=Participant&when=Upcoming',
  '/api/v1/me/cares?role=Owner&when=Upcoming&limit=50',
  '/api/v1/me/cares?role=Carer&when=Upcoming&limit=50',
  '/api/v1/me/care-requests?role=Owner&when=Upcoming&limit=50',
  '/api/v1/me/care-requests?role=Carer&when=Upcoming&limit=50',
]);

/** True for a read that the root layout sends at launch, whatever screen is on display. */
export const isLaunchCall = (call: MockRequest) =>
  call.method === 'GET' &&
  (LAUNCH_PATHS.has(call.path) || call.path.startsWith('/api/v1/feed?filter=Nearby&limit=20&lat='));

/**
 * The calls a screen made itself: without the reads the root layout sends at launch to keep the
 * session user current (`useSessionUserSync`) and to fill the tabs (`usePrefetchAtLaunch`).
 */
export const screenCalls = (calls: MockRequest[]) => calls.filter((call) => !isLaunchCall(call));

export const ok = (body: unknown) => jsonResponse(body);
export { jsonResponse, problemResponse };

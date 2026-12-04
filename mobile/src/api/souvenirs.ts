import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import { api, unwrap } from './client';
import { writeOptimistically } from './optimistic';
import type {
  Comment,
  CreateSouvenirRequest,
  Souvenir,
  UpdateSouvenirRequest,
  UserSummary,
} from './types';

/** Souvenirs per page of a profile or of a dog page. */
export const SOUVENIR_PAGE_SIZE = 10;
/** Photos per page of a gallery (a row of three, four times). */
export const GALLERY_PAGE_SIZE = 12;
/** Comments per page, the most recent first. */
export const COMMENT_PAGE_SIZE = 20;
/** A souvenir carries 1 to 6 photos and 0 to 10 tagged dogs, and a text of 1,000 characters at most. */
export const SOUVENIR_MAX_PHOTOS = 6;
export const SOUVENIR_MAX_DOGS = 10;
export const SOUVENIR_TEXT_MAX = 1000;
/** A comment holds 1 to 500 characters once trimmed. */
export const COMMENT_MAX_LENGTH = 500;

/** Everything about souvenirs sits under one root, so one call refreshes every view of them. */
export const souvenirKeys = {
  all: ['souvenirs'] as const,
  detail: (id: string) => ['souvenirs', 'detail', id] as const,
  ofUser: (userId: string) => ['souvenirs', 'user', userId] as const,
  ofDog: (dogId: string) => ['souvenirs', 'dog', dogId] as const,
  /** The journal of a care: the souvenirs linked to it. */
  ofCare: (careId: string) => ['souvenirs', 'care', careId] as const,
  galleryOfUser: (userId: string) => ['souvenirs', 'gallery', 'user', userId] as const,
  galleryOfDog: (dogId: string) => ['souvenirs', 'gallery', 'dog', dogId] as const,
  paws: (id: string) => ['souvenirs', 'paws', id] as const,
  comments: (id: string) => ['souvenirs', 'comments', id] as const,
};

/** Whose souvenirs a list shows: a person's, or those that tag a dog. */
export type SouvenirOwner = { kind: 'user' | 'dog'; id: string };

// ---- Reads

/** A souvenir (`GET /souvenirs/{id}`): 404 `souvenir.not_found` when it is gone or not visible to me. */
export function useSouvenir(id: string) {
  return useQuery({
    queryKey: souvenirKeys.detail(id),
    queryFn: () => unwrap(api.GET('/api/v1/souvenirs/{id}', { params: { path: { id } } })),
  });
}

/** The souvenirs of a person or of a dog, newest first, an opaque cursor (`next` goes back as `before`). */
export function useSouvenirs(owner: SouvenirOwner) {
  return useInfiniteQuery({
    queryKey: owner.kind === 'user' ? souvenirKeys.ofUser(owner.id) : souvenirKeys.ofDog(owner.id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const query = { before: pageParam, limit: SOUVENIR_PAGE_SIZE };
      return owner.kind === 'user'
        ? unwrap(
            api.GET('/api/v1/users/{id}/souvenirs', { params: { path: { id: owner.id }, query } }),
          )
        : unwrap(
            api.GET('/api/v1/dogs/{id}/souvenirs', { params: { path: { id: owner.id }, query } }),
          );
    },
    getNextPageParam: (page) => page?.next ?? undefined,
  });
}

/** The gallery of a person or of a dog: the photos of their visible souvenirs, each with its souvenir. */
export function useGallery(owner: SouvenirOwner) {
  return useInfiniteQuery({
    queryKey:
      owner.kind === 'user'
        ? souvenirKeys.galleryOfUser(owner.id)
        : souvenirKeys.galleryOfDog(owner.id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const query = { before: pageParam, limit: GALLERY_PAGE_SIZE };
      return owner.kind === 'user'
        ? unwrap(
            api.GET('/api/v1/users/{id}/photos', { params: { path: { id: owner.id }, query } }),
          )
        : unwrap(
            api.GET('/api/v1/dogs/{id}/photos', { params: { path: { id: owner.id }, query } }),
          );
    },
    getNextPageParam: (page) => page?.next ?? undefined,
  });
}

/** The people who put a paw on a souvenir (`GET /souvenirs/{id}/paws`, a plain array, newest first). */
export function useSouvenirPaws(id: string, enabled: boolean) {
  return useQuery<UserSummary[]>({
    queryKey: souvenirKeys.paws(id),
    queryFn: () => unwrap(api.GET('/api/v1/souvenirs/{id}/paws', { params: { path: { id } } })),
    enabled,
  });
}

// ---- Cache

/**
 * Makes every view of souvenirs current: the detail, the lists of a person and of a dog, the
 * galleries, the paws and the comments. Not awaited: the write has succeeded, and a mutation that
 * waited for the refetches would keep its button spinning.
 */
export function souvenirsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: souvenirKeys.all });
}

/** True for a souvenir itself, or an item of a list or of the feed that is (or carries) it. */
function isSouvenir(item: unknown, id: string): boolean {
  if (typeof item !== 'object' || item === null) return false;
  const value = item as { id?: unknown; souvenir?: { id?: unknown } | null };
  return value.id === id || value.souvenir?.id === id;
}

/**
 * True when the data of a souvenir query shows the souvenir `id`: its detail, or a loaded page of
 * a person's or a dog's souvenirs, of a care journal or of the feed.
 */
export function holdsSouvenir(data: unknown, id: string): boolean {
  if (isSouvenir(data, id)) return true;
  const pages = (data as { pages?: unknown } | null | undefined)?.pages;
  return (
    Array.isArray(pages) &&
    pages.some((page: { items?: unknown } | null | undefined) => {
      const items = page?.items;
      return Array.isArray(items) && items.some((item) => isSouvenir(item, id));
    })
  );
}

/**
 * The counts of one souvenir changed (a paw, a comment): its detail, paws and comments, and the
 * lists and feed pages that show it are read again; other souvenirs and the galleries (no photo
 * changed) are left alone. Not awaited, like `souvenirsChanged`.
 */
export function souvenirCountsChanged(
  queryClient: QueryClient,
  id: string,
  { comments = true }: { comments?: boolean } = {},
): void {
  void queryClient.invalidateQueries({
    queryKey: souvenirKeys.all,
    predicate: ({ queryKey, state }) => {
      const [, kind, ownerId] = queryKey;
      if (kind === 'gallery') return false;
      if (kind === 'comments') return comments && ownerId === id;
      if (kind === 'detail' || kind === 'paws') return ownerId === id;
      return holdsSouvenir(state.data, id);
    },
  });
}

/** Puts a souvenir the API just returned into the detail cache, then refreshes the rest. */
function souvenirSaved(queryClient: QueryClient, souvenir: Souvenir): void {
  queryClient.setQueryData(souvenirKeys.detail(souvenir.id), souvenir);
  souvenirsChanged(queryClient);
}

// ---- Writes: the souvenir

/**
 * `POST /souvenirs` (201): attaches the author's drafts (1 to 6, in the order given) and tags the dogs
 * (0 to 10) the author may tag. Everything refreshes: my profile, the dogs' pages, the galleries.
 */
export function useCreateSouvenir() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSouvenirRequest) => unwrap(api.POST('/api/v1/souvenirs', { body })),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: (souvenir) => souvenirSaved(queryClient, souvenir),
  });
}

/** `PATCH /souvenirs/{id}`: the author edits the text, the audience, « Afficher dans le fil ». */
export function useUpdateSouvenir(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateSouvenirRequest) =>
      unwrap(api.PATCH('/api/v1/souvenirs/{id}', { params: { path: { id } }, body })),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: (souvenir) => souvenirSaved(queryClient, souvenir),
  });
}

/** `DELETE /souvenirs/{id}` (204): the photos, tags, paws and comments go with it. */
export function useDeleteSouvenir(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/souvenirs/{id}', { params: { path: { id } } })),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: souvenirKeys.detail(id) });
      souvenirsChanged(queryClient);
    },
  });
}

/** `DELETE /souvenirs/{id}/photos/{photoId}`: the author only; 409 `souvenir.last_photo` for the last one. */
export function useDeleteSouvenirPhoto(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (photoId: string) =>
      unwrap(
        api.DELETE('/api/v1/souvenirs/{id}/photos/{photoId}', {
          params: { path: { id, photoId } },
        }),
      ),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: () => souvenirsChanged(queryClient),
  });
}

/** `DELETE /souvenirs/{id}/dogs/{dogId}`: the author, or an owner of the dog, removes a tag. */
export function useUntagDog(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dogId: string) =>
      unwrap(
        api.DELETE('/api/v1/souvenirs/{id}/dogs/{dogId}', { params: { path: { id, dogId } } }),
      ),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: () => souvenirsChanged(queryClient),
  });
}

// ---- Paws

/** A souvenir with my paw on it (`paw`) or not, its count following; the same object when already so. */
function withPaw<T extends Pick<Souvenir, 'pawedByMe' | 'pawCount'>>(souvenir: T, paw: boolean): T {
  if (souvenir.pawedByMe === paw) return souvenir;
  return {
    ...souvenir,
    pawedByMe: paw,
    pawCount: Math.max(0, souvenir.pawCount + (paw ? 1 : -1)),
  };
}

const hasPawCount = (value: unknown): value is Souvenir =>
  typeof value === 'object' && value !== null && 'pawCount' in value && 'pawedByMe' in value;

/**
 * The data of a souvenir query with my paw set on the souvenir `id` wherever it shows: its detail,
 * an item of a list, the souvenir of a feed card. The same data when it does not show it.
 */
export function dataWithPaw(data: unknown, id: string, paw: boolean): unknown {
  if (hasPawCount(data)) return data.id === id ? withPaw(data, paw) : data;
  const pages = (data as InfiniteData<{ items: unknown[] }, unknown> | null | undefined)?.pages;
  if (!Array.isArray(pages)) return data;
  let changed = false;
  const next = pages.map((page) => {
    if (!Array.isArray(page?.items)) return page;
    const items = page.items.map((item) => {
      let updated = item;
      if (hasPawCount(item) && item.id === id) updated = withPaw(item, paw);
      const carried = (item as { souvenir?: unknown } | null)?.souvenir;
      if (hasPawCount(carried) && carried.id === id) {
        const souvenir = withPaw(carried, paw);
        if (souvenir !== carried) updated = { ...(item as object), souvenir };
      }
      if (updated !== item) changed = true;
      return updated;
    });
    return changed ? { ...page, items } : page;
  });
  return changed ? { ...(data as object), pages: next } : data;
}

/**
 * Puts (`PUT`) or takes back (`DELETE`) my paw on a souvenir: both answer 204 with no body and are
 * idempotent. Optimistic: every view of the souvenir (its detail, the lists, the feed) shows the
 * new state and count at once; a refusal puts them back (and `PawButton` says why); once the write
 * is settled, the views of that souvenir read the real counts again.
 */
export function useSetPaw(souvenirId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paw: boolean) =>
      unwrap(
        paw
          ? api.PUT('/api/v1/souvenirs/{id}/paw', { params: { path: { id: souvenirId } } })
          : api.DELETE('/api/v1/souvenirs/{id}/paw', { params: { path: { id: souvenirId } } }),
      ),
    meta: { invalidates: [souvenirKeys.all] },
    onMutate: (paw) =>
      writeOptimistically(queryClient, [
        {
          filters: {
            queryKey: souvenirKeys.all,
            predicate: ({ queryKey }) =>
              queryKey[1] !== 'gallery' && queryKey[1] !== 'paws' && queryKey[1] !== 'comments',
          },
          update: (data) => dataWithPaw(data, souvenirId, paw),
        },
      ]),
    onError: (_error, _paw, write) => write?.rollback(),
    onSettled: (_result, _error, _paw, write) => {
      souvenirCountsChanged(queryClient, souvenirId);
      write?.release();
    },
  });
}

// ---- Comments

/**
 * The comments of a souvenir: the most recent page first (`pages[0]`), each page oldest first, and
 * `next` going back in time (`before`). Use `commentsOldestFirst` to show them in reading order.
 */
export function useSouvenirComments(id: string) {
  return useInfiniteQuery({
    queryKey: souvenirKeys.comments(id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/souvenirs/{id}/comments', {
          params: { path: { id }, query: { before: pageParam, limit: COMMENT_PAGE_SIZE } },
        }),
      ),
    getNextPageParam: (page) => page?.next ?? undefined,
  });
}

type CommentPages = InfiniteData<{ items: Comment[]; next: string | null }, unknown>;

/** Every loaded comment, in reading order: the oldest page first, and the oldest comment first. */
export function commentsOldestFirst(data: CommentPages | undefined): Comment[] {
  return [...(data?.pages ?? [])].reverse().flatMap((page) => page?.items ?? []);
}

/** `POST /souvenirs/{id}/comments` (201): the new comment joins the latest page at once. */
export function useCreateComment(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      unwrap(
        api.POST('/api/v1/souvenirs/{id}/comments', { params: { path: { id } }, body: { text } }),
      ),
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: async (comment) => {
      const key = souvenirKeys.comments(id);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<CommentPages>(key, (data) => {
        if (!data || data.pages.length === 0) return data;
        const [latest, ...older] = data.pages;
        if (latest!.items.some((item) => item.id === comment.id)) return data;
        return { ...data, pages: [{ ...latest!, items: [...latest!.items, comment] }, ...older] };
      });
      // Nothing was loaded yet: read it all; the count of the souvenir changed in every case.
      souvenirCountsChanged(queryClient, id, { comments: false });
      if (!queryClient.getQueryData(key)) void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** `DELETE /souvenirs/{id}/comments/{commentId}`: its author, or the author of the souvenir. */
export function useDeleteComment(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: string) => {
      await unwrap(
        api.DELETE('/api/v1/souvenirs/{id}/comments/{commentId}', {
          params: { path: { id, commentId } },
        }),
      );
      return commentId;
    },
    meta: { invalidates: [souvenirKeys.all] },
    onSuccess: (commentId) => {
      queryClient.setQueryData<CommentPages>(souvenirKeys.comments(id), (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((item) => item.id !== commentId),
              })),
            }
          : data,
      );
      souvenirCountsChanged(queryClient, id);
    },
  });
}

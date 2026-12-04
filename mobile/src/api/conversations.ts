import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import { pageWithRead, withoutUnread } from '@/lib/unread';

import { api, unwrap } from './client';
import { avatarSource } from './photo';
import { conversationPlaceholder } from './placeholders';
import type {
  Conversation,
  ConversationFilter,
  ConversationPage,
  ConversationSummary,
  UnreadCount,
} from './types';

/** Conversations per page of the inbox (the API default is 50). */
export const INBOX_PAGE_SIZE = 30;
/** Direct conversations read to find the one with a given person (newest activity first). */
const DIRECT_LOOKUP_SIZE = 50;

/**
 * Every key starts with `conversations`: `conversationsChanged` refreshes the inbox, the unread
 * counts, the opened conversations and their messages at once.
 */
export const conversationKeys = {
  all: ['conversations'] as const,
  inbox: (filter: ConversationFilter) => ['conversations', 'inbox', filter] as const,
  inboxes: ['conversations', 'inbox'] as const,
  unread: ['conversations', 'unread'] as const,
  detail: (id: string) => ['conversations', 'detail', id] as const,
};

type InboxPages = InfiniteData<ConversationPage, unknown>;

/** The Discussions tab and its badge are out of date (a message arrived, a request was accepted). */
export function conversationsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
}

/**
 * The inbox for one filter (`GET /me/conversations`), newest activity first, with an opaque cursor
 * of its own: each filter is a list (and a cache entry) of its own.
 */
export const inboxOptions = (filter: ConversationFilter) =>
  infiniteQueryOptions({
    queryKey: conversationKeys.inbox(filter),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/me/conversations', {
          params: { query: { filter, before: pageParam, limit: INBOX_PAGE_SIZE } },
        }),
      ),
    getNextPageParam: (page) => page?.next ?? undefined,
  });

export function useInbox(filter: ConversationFilter) {
  return useInfiniteQuery(inboxOptions(filter));
}

/** The conversations of every loaded page, in order. */
export function inboxItems(data: InboxPages | undefined): ConversationSummary[] {
  return data?.pages.flatMap((page) => page?.items ?? []) ?? [];
}

/**
 * The avatars a page of the inbox draws: the other person of a private or care conversation (a
 * walk discussion has a paw), as `ConversationRow` picks it.
 */
export function inboxPhotoUrls(page: ConversationPage | undefined): string[] {
  const urls: string[] = [];
  for (const conversation of page?.items ?? []) {
    const url =
      conversation.kind === 'Walk' ? undefined : avatarSource(conversation.avatars[0]).uri;
    if (url) urls.push(url);
  }
  return urls;
}

/**
 * The unread counts of the tab badge (`GET /me/conversations/unread-count`). No real time
 * (ADR 0008): read again when the app or the tab comes back in front, after a conversation is
 * read, and when a notification arrives.
 */
export const unreadCountOptions = queryOptions({
  queryKey: conversationKeys.unread,
  queryFn: () => unwrap(api.GET('/api/v1/me/conversations/unread-count')),
});

export function useUnreadCount(enabled = true) {
  return useQuery({ ...unreadCountOptions, enabled });
}

/**
 * One conversation (`GET /conversations/{id}`): title, members and `canSend`. An unknown one, one
 * I am not a member of and one a block hides all answer 404 `conversation.not_found`.
 */
export const conversationOptions = (id: string) =>
  queryOptions({
    queryKey: conversationKeys.detail(id),
    queryFn: () => unwrap(api.GET('/api/v1/conversations/{id}', { params: { path: { id } } })),
  });

export function useConversation(id: string, { fromLists = false }: { fromLists?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    ...conversationOptions(id),
    // With `fromLists` (the conversation screen): its row of the inbox, when loaded, so the thread
    // shows at once while the composer waits for the real `canSend`.
    placeholderData: fromLists ? () => conversationPlaceholder(queryClient, id) : undefined,
  });
}

/** The summary of conversation `id` in a loaded inbox, whatever the filter. */
function cachedSummary(queryClient: QueryClient, id: string): ConversationSummary | undefined {
  for (const [, data] of queryClient.getQueriesData<InboxPages>({
    queryKey: conversationKeys.inboxes,
  })) {
    const found = inboxItems(data).find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * `POST /conversations/{id}/read` (204, idempotent): called when a conversation is opened and when
 * new messages are shown. A walk's conversation has the walk's id. The inbox row and the badge drop
 * at once, then the counts are read again. A refusal is silent: it is only a read marker (and it
 * does not go through a mutation, whose 404 would refresh every query of the app).
 */
export async function markConversationRead(queryClient: QueryClient, id: string): Promise<void> {
  try {
    await unwrap(api.POST('/api/v1/conversations/{id}/read', { params: { path: { id } } }));
  } catch {
    return;
  }
  const summary = cachedSummary(queryClient, id);
  if (summary && summary.unreadCount > 0) {
    queryClient.setQueryData<UnreadCount>(conversationKeys.unread, (counts) =>
      counts ? withoutUnread(counts, summary.kind, summary.unreadCount) : counts,
    );
  }
  queryClient.setQueriesData<InboxPages>({ queryKey: conversationKeys.inboxes }, (data) =>
    data ? { ...data, pages: data.pages.map((page) => pageWithRead(page, id)) } : data,
  );
  void queryClient.invalidateQueries({ queryKey: conversationKeys.unread });
}

/**
 * The id of my direct conversation with `userId`, among the latest ones, or `null`. Accepting a
 * friend request opens it (spec V2 §4.13) without saying its id: it is the newest one with that
 * person.
 */
export async function findDirectConversation(userId: string): Promise<string | null> {
  const page = await unwrap(
    api.GET('/api/v1/me/conversations', {
      params: { query: { filter: 'Direct', limit: DIRECT_LOOKUP_SIZE } },
    }),
  );
  return page.items.find((item) => item.avatars.some((user) => user.id === userId))?.id ?? null;
}

export interface StartDirectConversationInput {
  userId: string;
  text: string;
}

/**
 * `POST /conversations/direct { userId, text }` (201): opens the private conversation with a first
 * message, or posts it in the existing one. Refused with 403 `conversation.not_allowed` when we are
 * neither friends nor share a walk or a care request; 404 `user.not_found` for a hidden person.
 */
export function useStartDirectConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, text }: StartDirectConversationInput): Promise<Conversation> =>
      unwrap(api.POST('/api/v1/conversations/direct', { body: { userId, text: text.trim() } })),
    meta: { invalidates: [conversationKeys.all, ['users']] },
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationKeys.detail(conversation.id), conversation);
      conversationsChanged(queryClient);
    },
  });
}

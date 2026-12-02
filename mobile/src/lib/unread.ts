import type { ConversationFilter, ConversationPage, UnreadCount } from '@/api/types';

/** Beyond this, the tab badge says « 99+ ». */
export const BADGE_MAX = 99;

/**
 * What the Discussions tab badge shows: nothing without an unread message, the count up to 99,
 * then « 99+ ». `undefined` hides the badge.
 */
export function tabBadge(counts: UnreadCount | undefined): string | number | undefined {
  const total = counts?.total ?? 0;
  if (total <= 0) return undefined;
  return total > BADGE_MAX ? `${BADGE_MAX}+` : total;
}

/** The unread count of one filter of the inbox. */
export function unreadFor(counts: UnreadCount | undefined, filter: ConversationFilter): number {
  if (!counts) return 0;
  switch (filter) {
    case 'Walks':
      return counts.walks;
    case 'Direct':
      return counts.direct;
    case 'Care':
      return counts.care;
    default:
      return counts.total;
  }
}

/** The kind of conversation a filter keeps, as a key of `UnreadCount`. */
const countKey = { Walk: 'walks', Direct: 'direct', Care: 'care' } as const;

/**
 * The counts once `unread` messages of a conversation of this kind are read: the badge drops at
 * once, before the API confirms it with the next refetch.
 */
export function withoutUnread(
  counts: UnreadCount,
  kind: keyof typeof countKey,
  unread: number,
): UnreadCount {
  if (unread <= 0) return counts;
  const key = countKey[kind];
  return {
    ...counts,
    total: Math.max(0, counts.total - unread),
    [key]: Math.max(0, counts[key] - unread),
  };
}

/** A loaded inbox page where the conversation `id` has no unread message any more. */
export function pageWithRead(page: ConversationPage, id: string): ConversationPage {
  return {
    ...page,
    items: page.items.map((item) => (item.id === id ? { ...item, unreadCount: 0 } : item)),
  };
}

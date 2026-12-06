import type { ConversationSummary } from '@/api/types';
import { firstName } from '@/components/SocialProof';
import { plural, t } from '@/strings';

/** How many of the conversations hold unread messages. */
export function unreadConversations(conversations: readonly ConversationSummary[]): number {
  return conversations.filter((conversation) => conversation.unreadCount > 0).length;
}

/**
 * The line under « Discussions »: « Trois discussions à renifler. » for three conversations with
 * unread messages (the count in words up to ten, then in digits), or that nothing is new.
 */
export function inboxCaption(unread: number): string {
  if (unread <= 0) return t.inbox.captionNone;
  const word = t.inbox.captionCounts[unread];
  return plural(t.inbox.caption, unread, { count: word || unread });
}

/**
 * Who a row's last message is attributed to (mock-up `M-Discussions`): « Toi : … » for my own, the
 * author's first name for someone else in a walk or a care conversation (« Julie : … »), and no one
 * in a private conversation, where the title already names the other person. `me` is my display
 * name: the API sends the author's name and nothing else, so mine is recognised by it.
 */
export function previewAuthor(
  kind: ConversationSummary['kind'],
  authorName: string | null,
  me?: string | null,
): { own: boolean; name: string | null } {
  if (authorName && me && authorName.trim() === me.trim()) return { own: true, name: null };
  if (!authorName || kind === 'Direct') return { own: false, name: null };
  return { own: false, name: firstName(authorName) };
}

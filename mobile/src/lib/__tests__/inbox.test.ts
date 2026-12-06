import type { ConversationSummary } from '@/api/types';
import { t } from '@/strings';

import { inboxCaption, previewAuthor, unreadConversations } from '../inbox';

const conversation = (unreadCount: number): ConversationSummary => ({
  id: String(unreadCount),
  kind: 'Direct',
  title: 'Julie Bernard',
  avatars: [],
  lastMessage: null,
  unreadCount,
  walkId: null,
  careRequestId: null,
});

describe('the caption under « Discussions »', () => {
  it('counts the conversations with unread messages, not the messages', () => {
    expect(unreadConversations([conversation(2), conversation(0), conversation(1)])).toBe(2);
    expect(unreadConversations([])).toBe(0);
  });

  it('says it in words up to ten, in digits after, with the singular for one', () => {
    expect(inboxCaption(0)).toBe(t.inbox.captionNone);
    expect(inboxCaption(1)).toBe('Une discussion à renifler.');
    expect(inboxCaption(3)).toBe('Trois discussions à renifler.');
    expect(inboxCaption(10)).toBe('Dix discussions à renifler.');
    expect(inboxCaption(11)).toBe('11 discussions à renifler.');
  });
});

describe('who a last message is attributed to', () => {
  it('is « Toi » for my own message, recognised by my display name', () => {
    expect(previewAuthor('Walk', 'Marie Schmitt', 'Marie Schmitt')).toEqual({
      own: true,
      name: null,
    });
    expect(previewAuthor('Direct', ' Marie Schmitt ', 'Marie Schmitt').own).toBe(true);
  });

  it('is the first name of someone else in a walk or a care conversation', () => {
    expect(previewAuthor('Walk', 'Julie Bernard', 'Marie Schmitt')).toEqual({
      own: false,
      name: 'Julie',
    });
    expect(previewAuthor('Care', 'Camille Aubry', 'Marie Schmitt').name).toBe('Camille');
  });

  it('is nobody for someone else in a private conversation, or when the author is not sent', () => {
    expect(previewAuthor('Direct', 'Thomas Haas', 'Marie Schmitt')).toEqual({
      own: false,
      name: null,
    });
    expect(previewAuthor('Walk', null, 'Marie Schmitt')).toEqual({ own: false, name: null });
    expect(previewAuthor('Walk', 'Julie Bernard')).toEqual({ own: false, name: 'Julie' });
  });
});

import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { Message } from '@/api/types';
import { format, t } from '@/strings';
import { otherUser } from '@/test/fixtures';
import { renderWithTheme } from '@/test/render';
import { opacity } from '@/theme';

import { MessageBubble, PendingBubble } from '../MessageBubble';

const message: Message = {
  id: 'm1',
  text: 'Salut',
  author: otherUser,
  createdAt: '2026-11-20T10:00:00Z',
  isMine: false,
  removed: false,
  hidden: false,
};

it('has one link to the author: the name, with a full touch target; the avatar opens it too but is not read', async () => {
  const onOpenAuthor = jest.fn();
  await renderWithTheme(<MessageBubble message={message} onOpenAuthor={onOpenAuthor} />);

  const link = screen.getByRole('link', {
    name: format(t.thread.authorA11y, { name: otherUser.displayName }),
  });
  // The name is 18 high: 13 more on each side makes 44.
  expect(link.props.hitSlop).toEqual({ top: 13, bottom: 13 });
  await fireEvent.press(link);

  expect(screen.queryByTestId('message-avatar')).toBeNull();
  await fireEvent.press(screen.getByTestId('message-avatar', { includeHiddenElements: true }));
  expect(onOpenAuthor.mock.calls).toEqual([[otherUser.id], [otherUser.id]]);
});

it.each([
  ['sending', opacity.sending],
  ['failed', 1],
] as const)('draws my %s message at the opacity %s', async (status, expected) => {
  await renderWithTheme(
    <PendingBubble
      pending={{ localId: 'p1', text: 'À samedi', status }}
      onRetry={() => {}}
      onDiscard={() => {}}
    />,
  );
  const bubble = screen.getByText('À samedi').parent!;
  expect(StyleSheet.flatten(bubble.props.style as never)).toMatchObject({ opacity: expected });
});

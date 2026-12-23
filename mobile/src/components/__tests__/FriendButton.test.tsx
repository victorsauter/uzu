import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { FriendshipState } from '@/api/enums';
import { format, t } from '@/strings';
import { renderWithTheme } from '@/test/render';
import { ThemeProvider } from '@/theme';

import { FriendButton, FRIEND_MESSAGE_MAX, type FriendButtonProps } from '..';

const name = 'Hugo Bernard';

function callbacks() {
  return {
    onSend: jest.fn(),
    onCancel: jest.fn(),
    onAccept: jest.fn(),
    onIgnore: jest.fn(),
    onRemove: jest.fn(),
  };
}

async function show(state: FriendshipState, props: Partial<FriendButtonProps> = {}) {
  const handlers = callbacks();
  await renderWithTheme(<FriendButton state={state} name={name} {...handlers} {...props} />);
  return handlers;
}

afterEach(() => jest.restoreAllMocks());

describe('FriendButton', () => {
  describe('no relation (None)', () => {
    it('offers « Ajouter en ami » and sends nothing until the person confirms', async () => {
      const { onSend } = await show('None');

      await fireEvent.press(
        screen.getByRole('button', { name: format(t.friends.addA11y, { name }) }),
      );

      expect(onSend).not.toHaveBeenCalled();
      expect(screen.getByLabelText(t.friends.messageLabel)).toBeTruthy();
    });

    it('sends the request without a message when the field is left empty', async () => {
      const { onSend } = await show('None');
      await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));

      await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

      expect(onSend).toHaveBeenCalledTimes(1);
      expect(onSend).toHaveBeenCalledWith('');
    });

    it('sends the optional message, trimmed', async () => {
      const { onSend } = await show('None');
      await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));

      await fireEvent.changeText(
        screen.getByLabelText(t.friends.messageLabel),
        '  On se croise au parc le samedi.  ',
      );
      await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

      expect(onSend).toHaveBeenCalledWith('On se croise au parc le samedi.');
    });

    it('limits the message to 300 characters and counts them', async () => {
      await show('None');
      await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));

      const field = screen.getByLabelText(t.friends.messageLabel);
      expect(FRIEND_MESSAGE_MAX).toBe(300);
      expect(field.props.maxLength).toBe(300);
      expect(screen.getByText('0/300')).toBeTruthy();
      await fireEvent.changeText(field, 'Bonjour');
      expect(screen.getByText('7/300')).toBeTruthy();
    });

    it('goes back to the button without sending when the person changes their mind', async () => {
      const { onSend } = await show('None');
      await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));

      await fireEvent.press(screen.getByRole('button', { name: t.friends.cancelEdit }));

      expect(onSend).not.toHaveBeenCalled();
      expect(screen.queryByLabelText(t.friends.messageLabel)).toBeNull();
      expect(screen.getByText(t.enums.FriendshipState.None)).toBeTruthy();
    });

    it('starts again from the button once the request is gone (a cancelled request)', async () => {
      const handlers = callbacks();
      const view = await renderWithTheme(<FriendButton state="None" name={name} {...handlers} />);
      await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
      await fireEvent.changeText(screen.getByLabelText(t.friends.messageLabel), 'Salut');

      const withState = (state: FriendshipState) => (
        <ThemeProvider scheme="light">
          <FriendButton state={state} name={name} {...handlers} />
        </ThemeProvider>
      );
      await view.rerender(withState('RequestSent'));
      await view.rerender(withState('None'));

      expect(screen.queryByLabelText(t.friends.messageLabel)).toBeNull();
      expect(screen.getByText(t.enums.FriendshipState.None)).toBeTruthy();
    });
  });

  describe('request sent (RequestSent)', () => {
    it('says « Demande envoyée » and cancels it with a tap', async () => {
      const { onCancel } = await show('RequestSent');

      expect(screen.getByText('Demande envoyée')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Demande envoyée' }));

      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('explains the tap to a screen reader', async () => {
      await show('RequestSent');
      expect(screen.getByRole('button', { name: 'Demande envoyée' }).props.accessibilityHint).toBe(
        t.friends.sentHint,
      );
    });
  });

  describe('request received (RequestReceived)', () => {
    it('offers « Accepter » and « Ignorer »', async () => {
      const { onAccept, onIgnore } = await show('RequestReceived');

      await fireEvent.press(
        screen.getByRole('button', { name: format(t.friends.acceptA11y, { name }) }),
      );
      expect(onAccept).toHaveBeenCalledTimes(1);
      expect(onIgnore).not.toHaveBeenCalled();

      await fireEvent.press(
        screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name }) }),
      );
      expect(onIgnore).toHaveBeenCalledTimes(1);
      expect(screen.getByText(t.friends.accept)).toBeTruthy();
      expect(screen.getByText(t.friends.ignore)).toBeTruthy();
    });
  });

  describe('friends (Friend)', () => {
    it('says « Ami » and removes the friend only after a confirmation', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const { onRemove } = await show('Friend');

      expect(screen.getByText('Ami')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Ami' }));

      expect(onRemove).not.toHaveBeenCalled();
      const [title, message, buttons] = alert.mock.calls.at(-1)!;
      expect(title).toBe(format(t.friends.removeTitle, { name }));
      expect(message).toContain('ne sera pas prévenue');
      const confirm = buttons!.find((button) => button.style === 'destructive')!;
      await act(async () => confirm.onPress!());

      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('keeps the friend when the person declines the confirmation', async () => {
      const alert = jest.spyOn(Alert, 'alert');
      const { onRemove } = await show('Friend');

      await fireEvent.press(screen.getByRole('button', { name: 'Ami' }));
      const keep = alert.mock.calls.at(-1)![2]!.find((button) => button.style === 'cancel')!;
      await act(async () => keep.onPress?.());

      expect(onRemove).not.toHaveBeenCalled();
    });
  });

  it('ignores presses while a write is running', async () => {
    const { onCancel } = await show('RequestSent', { busy: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Demande envoyée' }));

    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows the message of a refused write', async () => {
    await show('None', { error: t.errors['friend.pending_limit'] });
    expect(screen.getByText(t.errors['friend.pending_limit'])).toBeTruthy();
  });
});

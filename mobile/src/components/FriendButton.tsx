import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { FriendshipState } from '@/api/enums';
import { confirmDestructive } from '@/lib/confirm';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { Text } from './Text';
import { TextField } from './TextField';

/** Length of the message that may come with a request (the API refuses more). */
export const FRIEND_MESSAGE_MAX = 300;

export interface FriendButtonProps {
  /** `friendshipState` of the profile: the button follows it. */
  state: FriendshipState;
  /** Display name of the other person, for the labels and the confirmation. */
  name: string;
  /** A write is running: the buttons ignore presses. */
  busy?: boolean;
  /** Message of the last refused write, already in French. */
  error?: string | null;
  /** Sends the request; `message` is trimmed and empty when the person wrote none. */
  onSend: (message: string) => void;
  /** Cancels the request I sent. */
  onCancel: () => void;
  onAccept: () => void;
  /** Silent: the sender is not told. */
  onIgnore: () => void;
  /** Called once the person confirmed. */
  onRemove: () => void;
  /**
   * `false` draws the button that would be the `primary` one as `tonal`: the screen already has one
   * (the « Écrire » composer of a profile is open), and a screen has one `primary` at most (charter 4.1).
   */
  primary?: boolean;
  /** Tells the screen when the message of the request is being written, so that it can yield its `primary`. */
  onComposingChange?: (composing: boolean) => void;
}

interface AddFriendProps {
  name: string;
  busy: boolean;
  onSend: (message: string) => void;
  primary: boolean;
  onComposingChange?: (composing: boolean) => void;
}

/**
 * « Ajouter en ami », then the optional message and « Envoyer la demande ». It only exists while the
 * state is `None`: once the request is sent the whole thing is replaced and starts over next time.
 */
function AddFriend({ name, busy, onSend, primary, onComposingChange }: AddFriendProps) {
  const { spacing } = useTheme();
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    onComposingChange?.(composing);
    return () => onComposingChange?.(false);
  }, [composing, onComposingChange]);
  if (!composing) {
    return (
      <Button
        label={enumLabel('FriendshipState', 'None')}
        accessibilityLabel={format(t.friends.addA11y, { name })}
        variant={primary ? 'primary' : 'tonal'}
        disabled={busy}
        onPress={() => setComposing(true)}
      />
    );
  }
  return (
    <View style={{ gap: spacing.md }}>
      <TextField
        label={t.friends.messageLabel}
        optional
        hint={t.friends.messageHint}
        placeholder={t.friends.messagePlaceholder}
        value={message}
        onChangeText={setMessage}
        maxLength={FRIEND_MESSAGE_MAX}
        multiline
      />
      <Text variant="caption" color="textMuted" align="right">
        {format(t.friends.messageCounter, { count: message.length, max: FRIEND_MESSAGE_MAX })}
      </Text>
      <Button
        label={t.friends.send}
        variant={primary ? 'primary' : 'tonal'}
        loading={busy}
        onPress={() => onSend(message.trim())}
      />
      <Button
        label={t.friends.cancelEdit}
        variant="plain"
        disabled={busy}
        onPress={() => setComposing(false)}
      />
    </View>
  );
}

/**
 * The friend action of a profile, which follows the state: « Ajouter en ami » (with a message of
 * 300 characters at most, optional), « Demande envoyée » (a tap cancels it), « Accepter » and
 * « Ignorer » for a request I received, « Ami » (a tap removes the friend, after a confirmation).
 */
export function FriendButton({
  state,
  name,
  busy = false,
  error,
  onSend,
  onCancel,
  onAccept,
  onIgnore,
  onRemove,
  primary = true,
  onComposingChange,
}: FriendButtonProps) {
  const { spacing } = useTheme();

  function confirmRemove() {
    confirmDestructive({
      title: format(t.friends.removeTitle, { name }),
      message: format(t.friends.removeMessage, { name }),
      confirmLabel: t.friends.remove,
      cancelLabel: t.friends.keep,
      onConfirm: onRemove,
    });
  }

  let content;
  if (state === 'None') {
    content = (
      <AddFriend
        name={name}
        busy={busy}
        onSend={onSend}
        primary={primary}
        onComposingChange={onComposingChange}
      />
    );
  } else if (state === 'RequestSent') {
    content = (
      <Button
        label={enumLabel('FriendshipState', 'RequestSent')}
        accessibilityHint={t.friends.sentHint}
        variant="tonal"
        loading={busy}
        onPress={onCancel}
      />
    );
  } else if (state === 'RequestReceived') {
    content = (
      <View style={{ gap: spacing.md }}>
        <Text color="textMuted">{format(t.friends.receivedCaption, { name })}</Text>
        <Button
          label={t.friends.accept}
          accessibilityLabel={format(t.friends.acceptA11y, { name })}
          variant={primary ? 'primary' : 'tonal'}
          loading={busy}
          onPress={onAccept}
        />
        <Button
          label={t.friends.ignore}
          accessibilityLabel={format(t.friends.ignoreA11y, { name })}
          variant="plain"
          disabled={busy}
          onPress={onIgnore}
        />
      </View>
    );
  } else {
    content = (
      <Button
        label={enumLabel('FriendshipState', 'Friend')}
        accessibilityHint={t.friends.friendHint}
        variant="tonal"
        loading={busy}
        onPress={confirmRemove}
      />
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {content}
      {error ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

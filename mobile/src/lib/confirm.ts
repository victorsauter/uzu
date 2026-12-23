import { Alert } from 'react-native';

import { t } from '@/strings';

export interface ConfirmDestructiveOptions {
  title: string;
  message?: string;
  /** The button that does it, in red. */
  confirmLabel: string;
  /** The button that leaves everything as it is: « Annuler » by default. */
  cancelLabel?: string;
  onConfirm: () => void;
}

/**
 * Asks before something that cannot be undone (delete, leave, remove, cancel): the system dialog with
 * the way out first, then the destructive button. For a dialog with a third button, or one that
 * confirms something that destroys nothing, call `Alert.alert`.
 */
export function confirmDestructive({
  title,
  message,
  confirmLabel,
  cancelLabel = t.common.cancel,
  onConfirm,
}: ConfirmDestructiveOptions): void {
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

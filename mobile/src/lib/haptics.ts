import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Haptic feedback, as iOS gives it (charter 7). Never blocks nor fails: no
 * haptics on web, errors (no engine) are ignored.
 */
export const haptics = {
  /** A « tick » when a choice changes (menu item, chip, tab, panel height, pin). */
  selection() {
    if (Platform.OS === 'web') return;
    void Haptics.selectionAsync().catch(() => undefined);
  },
  /** A light tap, for instance when a menu opens. */
  impactLight() {
    if (Platform.OS === 'web') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  },
  /** A medium impact: the paw reaction. */
  impactMedium() {
    if (Platform.OS === 'web') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
  },
  /** Success notification: registration, publication, friend accepted. */
  success() {
    if (Platform.OS === 'web') return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  },
  /** Warning notification. */
  warning() {
    if (Platform.OS === 'web') return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
  },
  /** Error notification: a field in error. */
  error() {
    if (Platform.OS === 'web') return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
  },
};

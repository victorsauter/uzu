import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import type { IconName } from './Icon';
import { Mascot, type MascotExpression } from './Mascot';
import { Text } from './Text';

export interface StateAction {
  label: string;
  onPress: () => void;
}

export interface EmptyStateProps {
  /** Left out when the screen already says it right above. */
  title?: string;
  message?: string;
  /**
   * @deprecated The mascot replaced the icon (charter 4.14): the prop is still accepted so that the
   * screens keep compiling, and ignored. Callers drop it when their screen is migrated (phase D).
   */
  icon?: IconName;
  /** The face of the mascot: « curious » for an empty state, « asleep » offline (charter 4.21). */
  expression?: MascotExpression;
  /** The one primary button (charter 4.14). */
  action?: StateAction;
  /** A second way forward, a tonal button under the first (the feed invites to publish or to look for a walk). */
  secondaryAction?: StateAction;
  /**
   * The small form for the inside of a section (charter 4.14): the mascot at 44 beside one sentence,
   * with no title and no button.
   */
  compact?: boolean;
}

/**
 * An empty state (charter 4.14): the mascot (96, « curious » by default), a title in `heading`, one
 * sentence in `body` and at most one primary button. `ErrorState` is the same drawing.
 */
export function EmptyState({
  title,
  message,
  expression = 'curious',
  action,
  secondaryAction,
  compact = false,
}: EmptyStateProps) {
  const { spacing } = useTheme();
  if (compact) {
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          padding: spacing.lg,
        }}
      >
        <Mascot expression={expression} size="sm" />
        <Text color="textMuted" style={{ flex: 1 }}>
          {message ?? title}
        </Text>
      </View>
    );
  }
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.md,
        padding: spacing.xl,
      }}
    >
      <Mascot expression={expression} size="lg" />
      {title ? (
        <Text variant="heading" align="center">
          {title}
        </Text>
      ) : null}
      {message ? (
        <Text color="textMuted" align="center">
          {message}
        </Text>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} variant="primary" /> : null}
      {secondaryAction ? (
        <Button label={secondaryAction.label} onPress={secondaryAction.onPress} variant="tonal" />
      ) : null}
    </View>
  );
}

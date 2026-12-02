import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface StateAction {
  label: string;
  onPress: () => void;
}

export interface EmptyStateProps {
  /** Left out when the screen already says it right above (the panel's handle: « Aucune balade… »). */
  title?: string;
  message?: string;
  icon?: IconName;
  action?: StateAction;
  /** A second way forward, under the first (the feed invites to publish or to look for a walk). */
  secondaryAction?: StateAction;
}

export function EmptyState({
  title,
  message,
  icon = 'paw',
  action,
  secondaryAction,
}: EmptyStateProps) {
  const { spacing } = useTheme();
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
      <Icon name={icon} size={56} color="primary" />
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
      {action ? <Button label={action.label} onPress={action.onPress} variant="secondary" /> : null}
      {secondaryAction ? (
        <Button
          label={secondaryAction.label}
          onPress={secondaryAction.onPress}
          variant="secondary"
        />
      ) : null}
    </View>
  );
}

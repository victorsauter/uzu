import { ActivityIndicator, View } from 'react-native';

import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Text } from './Text';

export function LoadingState({ label = t.common.loading }: { label?: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t.a11y.loading}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.md,
        padding: spacing.xl,
      }}
    >
      <ActivityIndicator size="large" color={colors.primary} />
      <Text color="textMuted">{label}</Text>
    </View>
  );
}

/**
 * A small spinner in the flow of a page, for the parts that are still being read while the rest
 * is already shown (a detail opened from a list, `isPlaceholderData`).
 */
export function InlineLoading() {
  const { colors, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t.a11y.loading}
      testID="inline-loading"
      style={{ alignItems: 'center', padding: spacing.lg }}
    >
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

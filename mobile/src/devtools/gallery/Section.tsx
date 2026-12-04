import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme';

/** The frame of one gallery section: its title (`heading`, charter 4.9), a one-line note, then the content. */
export function Section({
  id,
  title,
  note,
  children,
}: PropsWithChildren<{ id: string; title: string; note?: string }>) {
  const { spacing } = useTheme();
  return (
    <View testID={`gallery-section-${id}`} style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="heading">{title}</Text>
        {note ? (
          <Text variant="caption" color="textMuted">
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

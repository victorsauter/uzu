import type { ReactNode } from 'react';
import { View } from 'react-native';

import { withAlpha } from '@/lib/color';
import type { MapKindStyle } from '@/lib/mapKinds';
import { useLineLimit, useTheme } from '@/theme';

import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface ResultRowProps {
  /** What it is: the glyph and the colours of its disc. */
  kind: MapKindStyle;
  title: string;
  /** The line under the title (a `ResultRowFacts`). */
  subtitle: ReactNode;
  onPress: () => void;
  /** The finger goes down: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  accessibilityLabel: string;
  /** The title is struck through (a cancelled walk), and the row is dimmed. */
  struck?: boolean;
  testID?: string;
}

/**
 * A compact result of the map's panel (mock-up « Carte »): a 44 disc in the soft colour of its kind
 * with the kind's glyph, the title on one line, and one line of facts. A raised `panelCard` of
 * radius 20, padding 16. The whole row opens the result (no button in a card that only navigates).
 * With enlarged text the lines wrap instead of being cut.
 */
export function ResultRow({
  kind,
  title,
  subtitle,
  onPress,
  onPressIn,
  accessibilityLabel,
  struck = false,
  testID,
}: ResultRowProps) {
  const { colors, radii, spacing, avatarSizes, shadows, mapPanel } = useTheme();
  const titleLines = useLineLimit(1);
  const soft = kind.markSoft ? colors[kind.markSoft] : withAlpha(colors[kind.markColor], 0.14);
  return (
    <PressableScale
      testID={testID}
      size="large"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={onPressIn}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: mapPanel.row.gap,
          padding: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.panelCard,
          opacity: struck ? 0.75 : undefined,
        },
        shadows.card,
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: avatarSizes.md,
          height: avatarSizes.md,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: soft,
        }}
      >
        <Icon name={kind.markGlyph} size="md" color={kind.markColor} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: mapPanel.row.lineGap }}>
        <Text
          variant="subheading"
          numberOfLines={titleLines}
          style={struck ? { textDecorationLine: 'line-through' } : undefined}
        >
          {title}
        </Text>
        {subtitle}
      </View>
    </PressableScale>
  );
}

/** The line of facts under a row's title: `caption`, muted, on one line (all of it with enlarged text). */
export function ResultRowFacts({ children }: { children: ReactNode }) {
  const lines = useLineLimit(1);
  return (
    <Text variant="caption" color="textMuted" numberOfLines={lines}>
      {children}
    </Text>
  );
}

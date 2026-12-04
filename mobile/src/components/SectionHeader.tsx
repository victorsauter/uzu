import { View } from 'react-native';

import { useTheme } from '@/theme';

import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface SectionHeaderAction {
  /** « Tout voir ». */
  label: string;
  onPress: () => void;
  /** Read instead of `label` when the label alone is vague (« Voir tous les souvenirs »). */
  accessibilityLabel?: string;
}

export interface SectionHeaderProps {
  title: string;
  /** A text link at the right (`label`, `primary`), with a target of at least `touchTarget`. */
  action?: SectionHeaderAction;
  /** A quiet figure at the right instead of an action (« 3 / 8 »). Ignored when there is an action. */
  figure?: string;
  /** The first section of a screen: no 24 above (the screen's own padding is there). */
  first?: boolean;
  testID?: string;
}

/**
 * Title of a section of a screen (charter 4.9): `heading`, 24 above, 12 below, always outside the
 * card it introduces; role `header`. At the right, an optional action or a quiet figure.
 *
 * The action is drawn here from `PressableScale` and `Text`; it should become the shared
 * `TextLink` (charter 4.3) once that exists.
 */
export function SectionHeader({
  title,
  action,
  figure,
  first = false,
  testID,
}: SectionHeaderProps) {
  const { spacing, touchTarget, typography } = useTheme();
  // The target grows through `hitSlop`, so that the row keeps the height of its title.
  const slop = Math.max(0, Math.ceil((touchTarget - typography.label.lineHeight) / 2));
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.md,
        marginTop: first ? 0 : spacing.xl,
        marginBottom: spacing.md,
      }}
    >
      <Text variant="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {title}
      </Text>
      {action ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          onPress={action.onPress}
          hitSlop={{ top: slop, bottom: slop, left: spacing.sm, right: spacing.sm }}
        >
          <Text variant="label" color="primary">
            {action.label}
          </Text>
        </PressableScale>
      ) : figure ? (
        <Text variant="caption" color="textMuted">
          {figure}
        </Text>
      ) : null}
    </View>
  );
}

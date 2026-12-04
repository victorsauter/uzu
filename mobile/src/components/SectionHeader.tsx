import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';
import { TextLink } from './TextLink';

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
 * card it introduces; role `header`. At the right, an optional action (a `TextLink`, charter 4.3)
 * or a quiet figure.
 */
export function SectionHeader({
  title,
  action,
  figure,
  first = false,
  testID,
}: SectionHeaderProps) {
  const { spacing, touchTarget, typography } = useTheme();
  // The link is as tall as a touch target: pull its extra height back, so that the row keeps the
  // height of its title and the 12 below stays 12.
  const pull = Math.max(0, (touchTarget - typography.heading.lineHeight) / 2);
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
        <View style={{ marginVertical: -pull }}>
          <TextLink
            label={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.accessibilityLabel}
            onPress={action.onPress}
          />
        </View>
      ) : figure ? (
        <Text variant="caption" color="textMuted">
          {figure}
        </Text>
      ) : null}
    </View>
  );
}

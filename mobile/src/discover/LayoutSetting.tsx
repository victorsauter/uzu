import { Pressable, View } from 'react-native';

import { Icon, Text } from '@/components';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { useDiscoverLayout, type DiscoverLayout } from './layoutPreference';

const options: { value: DiscoverLayout; label: string; description: string }[] = [
  { value: 'panel', label: t.discoverLayout.panel, description: t.discoverLayout.panelHint },
  { value: 'list', label: t.discoverLayout.list, description: t.discoverLayout.listHint },
];

/**
 * « Affichage des balades » in the profile settings: two cards, each with a
 * small sketch of its view, to pick how the « Balades » tab shows the walks.
 * The change applies at once (see `layoutPreference.ts`) and is kept on the device.
 */
export function LayoutSetting() {
  const { spacing } = useTheme();
  const { layout, setLayout } = useDiscoverLayout();
  // While the stored choice is read, the default is shown: it is what most people have.
  const current = layout ?? 'panel';
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t.discoverLayout.title}
      style={{ gap: spacing.md }}
    >
      {options.map((option) => (
        <LayoutOption
          key={option.value}
          layout={option.value}
          label={option.label}
          description={option.description}
          checked={option.value === current}
          onPress={() => setLayout(option.value)}
        />
      ))}
    </View>
  );
}

function LayoutOption({
  layout,
  label,
  description,
  checked,
  onPress,
}: {
  layout: DiscoverLayout;
  label: string;
  description: string;
  checked: boolean;
  onPress: () => void;
}) {
  const { colors, radii, spacing, minTouchSize, avatarSizes, borderWidths, iconSizes, shadows } =
    useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked, selected: checked }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: minTouchSize,
          padding: spacing.md,
          borderRadius: radii.lg,
          // No border (charter 4.6): the checked card is told apart by its tint and its tick, not
          // by colour alone. Same size either way, so the card does not shift.
          backgroundColor: checked
            ? colors.primarySoft
            : pressed
              ? colors.surfaceMuted
              : colors.surface,
        },
        checked ? null : shadows.card,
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
          backgroundColor: checked ? colors.surface : colors.primarySoft,
        }}
      >
        <Icon name={layout === 'panel' ? 'map' : 'list'} size="md" color="primary" />
      </View>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="subheading">{label}</Text>
        <Text variant="caption" color="textMuted">
          {description}
        </Text>
      </View>
      <View
        testID={checked ? 'layout-checked' : undefined}
        style={{
          width: iconSizes.lg,
          height: iconSizes.lg,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: borderWidths.control,
          borderColor: checked ? colors.primary : colors.border,
          backgroundColor: checked ? colors.primary : 'transparent',
        }}
      >
        {checked ? <Icon name="check" size="sm" color="onPrimary" /> : null}
      </View>
    </Pressable>
  );
}

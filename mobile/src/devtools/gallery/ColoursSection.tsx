import { View } from 'react-native';

import { Text } from '@/components';
import { useTheme, type ColorTokens } from '@/theme';

import { Section } from './Section';

/** Every colour role of the current theme: swatch, token name, value. Switch the system theme to see the other one. */
export function ColoursSection() {
  const { colors, dark, spacing, radii, controlHeights, borderWidths } = useTheme();
  const roles = Object.entries(colors) as [keyof ColorTokens, string][];
  return (
    <Section
      id="colours"
      title="Colours"
      note={`Colour roles of the ${dark ? 'dark' : 'light'} theme (charter 3.1).`}
    >
      <View style={{ gap: spacing.sm }}>
        {roles.map(([name, value]) => (
          <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View
              testID={`gallery-swatch-${name}`}
              style={{
                width: controlHeights.lg,
                height: controlHeights.md,
                borderRadius: radii.sm,
                borderWidth: borderWidths.hairline,
                borderColor: colors.border,
                backgroundColor: value,
              }}
            />
            <View style={{ flex: 1 }}>
              <Text variant="label">{name}</Text>
              <Text variant="caption" color="textMuted">
                {value}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Section>
  );
}

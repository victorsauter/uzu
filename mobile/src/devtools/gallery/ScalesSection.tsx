import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon, Text } from '@/components';
import { useTheme, type IconSize } from '@/theme';

import { Section } from './Section';

/** One line of a scale: the name and the value, then what the caller draws at that size. */
function ScaleRow({ name, value, children }: { name: string; value: number; children: ReactNode }) {
  const { spacing, avatarSizes } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ width: avatarSizes.xl }}>
        <Text variant="label">{name}</Text>
        <Text variant="caption" color="textMuted">
          {value}
        </Text>
      </View>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>{children}</View>
    </View>
  );
}

function ScaleGroup({
  id,
  title,
  note,
  scale,
  draw,
}: {
  id: string;
  title: string;
  note: string;
  scale: Record<string, number>;
  draw: (value: number, name: string) => ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <View testID={`gallery-scale-${id}`} style={{ gap: spacing.sm }}>
      <View>
        <Text variant="subheading">{title}</Text>
        <Text variant="caption" color="textMuted">
          {note}
        </Text>
      </View>
      {Object.entries(scale).map(([name, value]) => (
        <ScaleRow key={name} name={name} value={value}>
          {draw(value, name)}
        </ScaleRow>
      ))}
    </View>
  );
}

/** The scales of the charter (3.3 to 3.5), drawn to size with their token names. */
export function ScalesSection() {
  const { colors, spacing, radii, controlHeights, rowHeights, avatarSizes, iconSizes } = useTheme();
  const fill = { backgroundColor: colors.primary };
  return (
    <Section id="scales" title="Scales" note="Drawn at their real size, in points.">
      <View style={{ gap: spacing.xl }}>
        <ScaleGroup
          id="spacing"
          title="spacing"
          note="Gaps and padding."
          scale={spacing}
          draw={(width) => <View style={[fill, { width, height: spacing.lg }]} />}
        />
        <ScaleGroup
          id="radii"
          title="radii"
          note="Corner radius; pill is a capsule."
          scale={radii}
          draw={(borderRadius) => (
            <View
              style={{
                width: avatarSizes.lg,
                height: controlHeights.md,
                backgroundColor: colors.primarySoft,
                borderRadius,
              }}
            />
          )}
        />
        <ScaleGroup
          id="controlHeights"
          title="controlHeights"
          note="Visible height of a control."
          scale={controlHeights}
          draw={(height) => (
            <View style={[fill, { width: avatarSizes.xl, height, borderRadius: radii.pill }]} />
          )}
        />
        <ScaleGroup
          id="rowHeights"
          title="rowHeights"
          note="Height of a list row."
          scale={rowHeights}
          draw={(height) => (
            <View
              style={{
                width: '100%',
                height,
                backgroundColor: colors.surfaceMuted,
                borderRadius: radii.sm,
              }}
            />
          )}
        />
        <ScaleGroup
          id="avatarSizes"
          title="avatarSizes"
          note="Avatar diameter."
          scale={avatarSizes}
          draw={(size) => (
            <View style={[fill, { width: size, height: size, borderRadius: radii.pill }]} />
          )}
        />
        <ScaleGroup
          id="iconSizes"
          title="iconSizes"
          note="Icon size."
          scale={iconSizes}
          draw={(_, name) => <Icon name="paw" size={name as IconSize} />}
        />
      </View>
    </Section>
  );
}

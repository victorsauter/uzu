import { View } from 'react-native';

import { Text } from '@/components';
import { useDisplayFontState, useTheme, type TypographyVariant } from '@/theme';

import { Section } from './Section';

/** One French sample per role, with accents and descenders to see the line height at work. */
const samples: Record<TypographyVariant, string> = {
  display: 'Bonjour Régis',
  displayCompact: 'Bonjour Marie',
  title: 'Écran du jeudi',
  heading: 'Balades près de chez toi',
  blockTitle: 'Petit tour du soir',
  subheading: 'Jeudi 10 déc. à 18 h 30',
  bodyStrong: 'Pierre Obrecht',
  body: 'Une promenade tranquille au bord de l’étang, avec les chiens qui jouent.',
  label: 'Je m’inscris',
  detail: 'Altkirch',
  caption: 'Il y a 5 minutes, à Seppois-le-Haut',
  captionMedium: 'Parking de la mairie, Seppois-le-Haut',
  captionStrong: 'Facultatif',
  tileTitle: 'Filou',
};

/** The text roles as `Text` draws them (charter 3.2), each with its metrics, and the display face on `heading` and `title`. */
export function TypographySection() {
  const { typography, spacing, colors, borderWidths } = useTheme();
  const fontState = useDisplayFontState();
  const roles = Object.keys(typography) as TypographyVariant[];
  return (
    <Section
      id="typography"
      title="Type roles"
      note={`Display font: ${fontState}. display and title use it, and so does face="display" (coat block title, big number). When it is not ready, the system font is drawn.`}
    >
      <View style={{ gap: spacing.lg }}>
        {roles.map((role) => (
          <RoleSample key={role} role={role} />
        ))}
        <View
          style={{
            gap: spacing.lg,
            paddingTop: spacing.lg,
            borderTopWidth: borderWidths.hairline,
            borderColor: colors.border,
          }}
        >
          <View style={{ gap: spacing.xs }}>
            <Text variant="caption" color="textMuted">
              heading + face=&quot;display&quot; · 22 / 28 · title of a coat block
            </Text>
            <Text variant="heading" face="display">
              Une balade pour toi
            </Text>
          </View>
          <View style={{ gap: spacing.xs }}>
            <Text variant="caption" color="textMuted">
              title + face=&quot;display&quot; · 28 / 34 · big number
            </Text>
            <Text variant="title" face="display">
              10 déc. · 18 h 30
            </Text>
          </View>
        </View>
      </View>
    </Section>
  );
}

function RoleSample({ role }: { role: TypographyVariant }) {
  const { typography, spacing } = useTheme();
  const { fontSize, lineHeight, fontWeight } = typography[role];
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="caption" color="textMuted">
        {`${role} · ${fontSize} / ${lineHeight} · ${fontWeight}`}
      </Text>
      <Text variant={role}>{samples[role]}</Text>
    </View>
  );
}

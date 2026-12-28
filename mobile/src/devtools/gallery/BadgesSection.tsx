import type { ReactNode } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Banner,
  CountBadge,
  StickerBadge,
  Text,
  type BadgeTone,
  type BannerTone,
} from '@/components';
import { useTheme } from '@/theme';

import { Section } from './Section';

const badgeTones: { tone: BadgeTone; label: string }[] = [
  { tone: 'neutral', label: 'Neutre' },
  { tone: 'info', label: 'Sable' },
  { tone: 'primary', label: 'Fauve' },
  { tone: 'pro', label: 'Pro' },
  { tone: 'success', label: 'Inscrit' },
  { tone: 'warning', label: 'Bientôt complet' },
  { tone: 'danger', label: 'Annulée' },
];

const bannerTones: BannerTone[] = ['info', 'warning', 'danger'];

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="subheading">{title}</Text>
      {children}
    </View>
  );
}

/** Badge, sticker badge, CountBadge and Banner (charter 4.5 and 4.15), every tone, with and without icon. */
export function BadgesSection() {
  const { spacing } = useTheme();
  const row = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  } as const;
  return (
    <Section
      id="badges"
      title="Badges and banners"
      note="Badge 24, sticker badge 28 (light and dark drawings), CountBadge 20, Banner with its icon. Not buttons."
    >
      <Group title="Badge">
        <View style={row}>
          {badgeTones.map(({ tone, label }) => (
            <Badge key={tone} tone={tone} label={label} />
          ))}
        </View>
        <View style={row}>
          {badgeTones.map(({ tone, label }) => (
            <Badge key={tone} tone={tone} label={label} icon="clock" />
          ))}
        </View>
      </Group>
      <Group title="Sticker badge">
        <View style={{ ...row, gap: spacing.lg }}>
          <StickerBadge label="Chaque semaine" />
          <StickerBadge label="Chaque semaine" tone="offWhite" />
          <StickerBadge label="8 places restantes" icon="group" />
        </View>
      </Group>
      <Group title="CountBadge">
        <View style={row}>
          <CountBadge count={1} accessibilityLabel="1 message non lu" />
          <CountBadge count={12} accessibilityLabel="12 messages non lus" />
          <CountBadge count={150} accessibilityLabel="Plus de 99 messages non lus" />
          <CountBadge count={3} tone="primary" accessibilityLabel="3 messages non lus" />
          <CountBadge count={42} tone="primary" accessibilityLabel="42 messages non lus" />
        </View>
      </Group>
      <Group title="Banner">
        {bannerTones.map((tone) => (
          <Banner key={tone} tone={tone} message="Une phrase qui cadre tout l’écran." />
        ))}
        {bannerTones.map((tone) => (
          <Banner
            key={`${tone}-action`}
            tone={tone}
            title="Un titre"
            message={['Un premier paragraphe.', 'Et un second, avec un bouton dessous.']}
            action={{ label: 'Ouvrir les réglages', onPress: () => {} }}
          />
        ))}
      </Group>
    </Section>
  );
}

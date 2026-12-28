import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Badge,
  Card,
  CountBadge,
  ListGroup,
  ListRow,
  SectionHeader,
  Text,
  type CardVariant,
} from '@/components';
import { useTheme } from '@/theme';

import { Section } from './Section';

const noop = () => {};

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <View>
        <Text variant="subheading">{title}</Text>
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

const variantNotes: Record<CardVariant, string> = {
  plain: 'surface, radius 20, shadow in light, padding 16, gap 8',
  list: 'same, padding 0: it holds a ListGroup',
  media: 'photos edge to edge, content padded by the caller',
  tinted: 'primarySoft, no shadow',
};

/** Card variants, ListGroup and ListRow (every row kind and state), SectionHeader (charter 4.6, 4.8, 4.9). */
export function CardsListsSection() {
  const { colors, spacing, avatarSizes, radii } = useTheme();
  const [notifications, setNotifications] = useState(true);
  const [weekly, setWeekly] = useState(false);
  const [choice, setChoice] = useState('week');
  return (
    <Section
      id="cards-lists"
      title="Cards and lists"
      note="Cards have no border: the shadow in light, the surface step in dark. A list is one card with inset hairlines."
    >
      <Group title="Card" note="Pressable cards scale to 0.98 when pressed.">
        <View style={{ gap: spacing.md }}>
          {(['plain', 'list', 'media', 'tinted'] as const).map((variant) => (
            <Card key={variant} variant={variant} testID={`gallery-card-${variant}`}>
              {variant === 'media' ? (
                <>
                  <View style={{ height: avatarSizes.xl, backgroundColor: colors.infoSoft }} />
                  <View style={{ padding: spacing.lg, gap: spacing.xs }}>
                    <Text variant="subheading">media</Text>
                    <Text variant="caption" color="textMuted">
                      {variantNotes[variant]}
                    </Text>
                  </View>
                </>
              ) : variant === 'list' ? (
                <View style={{ padding: spacing.lg }}>
                  <Text variant="subheading">list</Text>
                  <Text variant="caption" color="textMuted">
                    {variantNotes[variant]}
                  </Text>
                </View>
              ) : (
                <>
                  <Text variant="subheading">{variant}</Text>
                  <Text variant="caption" color="textMuted">
                    {variantNotes[variant]}
                  </Text>
                </>
              )}
            </Card>
          ))}
          <Card onPress={noop} accessibilityLabel="Carte appuyable">
            <Text variant="subheading">plain, pressable</Text>
            <Text variant="caption" color="textMuted">
              The whole card is the target; no button inside.
            </Text>
          </Card>
          <Card variant="tinted" onPress={noop} accessibilityLabel="Carte teintée appuyable">
            <Text variant="subheading">tinted, pressable</Text>
          </Card>
          <Card onPress={noop} accessible={false} testID="gallery-card-open-controls">
            <Text variant="subheading">plain, pressable, controls inside</Text>
            <Text variant="caption" color="textMuted">
              A touch target only (accessible=false): the controls inside stay reachable by a screen
              reader (a souvenir with its paw).
            </Text>
          </Card>
        </View>
      </Group>
      <Group
        title="ListGroup, simple rows (56)"
        note="Icon 24, title, value, chevron; a switch; a destructive row; a row without target."
      >
        <ListGroup testID="gallery-group-simple">
          <ListRow icon="calendar" title="Mes balades" onPress={noop} />
          <ListRow icon="paw" title="Mes chiens" value="2" onPress={noop} />
          <ListRow
            icon="info"
            title="Notifications"
            subtitle="Une ligne d’explication, sur deux lignes au plus."
            accessibilityHint="Ouvre les réglages des notifications."
            onPress={noop}
          />
          <ListRow
            title="Recevoir les notifications"
            toggle={{ value: notifications, onValueChange: setNotifications }}
          />
          <ListRow
            title="Un résumé chaque semaine"
            subtitle="Désactivé en attendant"
            toggle={{ value: weekly, onValueChange: setWeekly, disabled: true }}
          />
          <ListRow icon="info" title="Version" value="1.0.0" />
          <ListRow
            icon="group"
            title="Association des amis du chien et de la randonnée douce en Alsace"
            titleLines={2}
            onPress={noop}
          />
          <ListRow title="Supprimer mon compte" danger onPress={noop} />
        </ListGroup>
      </Group>
      <Group
        title="ListGroup, avatar rows (68)"
        note="Avatar 44, hairline inset past it. A conversation: one-line preview, emphasized when unread (text, captionStrong), time in fawn and a fawn count."
      >
        <ListGroup testID="gallery-group-avatar">
          <ListRow
            avatar={<Avatar name="Filou" placeholderIcon="paw" size="md" decorative />}
            title="Filou"
            subtitle="Border collie · Moyen"
            trailing={<Badge label="Inscrit" tone="success" />}
            onPress={noop}
          />
          <ListRow
            avatar={<Avatar name="Julie Bernard" size="md" decorative />}
            title="Julie Bernard"
            subtitle="Je me suis inscrite à la prochaine séance. Tu viens avec Pixel ?"
            trailing={
              <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
                <Text variant="caption" color="textMuted">
                  Il y a 2 min
                </Text>
                <CountBadge count={2} tone="primary" accessibilityLabel="2 messages non lus" />
              </View>
            }
            onPress={noop}
          />
          <ListRow
            avatar={
              <Avatar
                name=""
                placeholderIcon="paw"
                background="primary"
                foreground="onPrimary"
                size="md"
                decorative
              />
            }
            title="Balade du dimanche"
            subtitle="Julie : Bottes prêtes, merci Marie !"
            subtitleLines={1}
            emphasized
            trailing={
              <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
                <Text variant="captionStrong" color="primary">
                  Il y a 2 jours
                </Text>
                <CountBadge count={1} tone="primary" accessibilityLabel="1 message non lu" />
              </View>
            }
            chevron={false}
            onPress={noop}
          />
          <ListRow
            avatar={<Avatar name="Pierre Obrecht" size="md" decorative />}
            title="Pierre Obrecht"
            subtitle="avec Biscotte · Petit"
            onPress={noop}
          />
        </ListGroup>
      </Group>
      <Group
        title="ListGroup, one choice among several"
        note="Role radio; the check is the caller’s."
      >
        <ListGroup testID="gallery-group-choice">
          {[
            { id: 'week', label: 'Cette semaine' },
            { id: 'month', label: 'Ce mois-ci' },
          ].map(({ id, label }) => (
            <ListRow
              key={id}
              title={label}
              role="radio"
              selected={choice === id}
              chevron={false}
              trailing={
                choice === id ? (
                  <View
                    style={{
                      width: spacing.sm,
                      height: spacing.sm,
                      borderRadius: radii.pill,
                      backgroundColor: colors.primary,
                    }}
                  />
                ) : undefined
              }
              onPress={() => setChoice(id)}
            />
          ))}
        </ListGroup>
      </Group>
      <Group
        title="SectionHeader"
        note="heading, 24 above, 12 below; action as a text link, or a figure."
      >
        <View style={{ gap: spacing.xs }}>
          <SectionHeader first title="Souvenirs" action={{ label: 'Tout voir', onPress: noop }} />
          <ListGroup>
            <ListRow icon="photo" title="Une première ligne" chevron={false} />
          </ListGroup>
          <SectionHeader title="Places" figure="3 / 8" />
          <ListGroup>
            <ListRow icon="group" title="Une seconde ligne" chevron={false} />
          </ListGroup>
          <SectionHeader title="Sans rien à droite" />
        </View>
      </Group>
    </Section>
  );
}

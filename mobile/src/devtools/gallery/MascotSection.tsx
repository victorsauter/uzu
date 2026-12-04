import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ApiError } from '@/api/errors';
import {
  Card,
  CoatBlock,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Mascot,
  StickerBadge,
  Text,
  type CoatBlockCoat,
  type MascotExpression,
  type MascotSize,
} from '@/components';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Section } from './Section';

const expressions: { expression: MascotExpression; where: string }[] = [
  { expression: 'neutral', where: 'Logo, sign-in' },
  { expression: 'happy', where: 'Success, greeting' },
  { expression: 'wink', where: 'Tip, welcome' },
  { expression: 'curious', where: 'Empty state' },
  { expression: 'asleep', where: 'Offline, end of feed' },
];

const sizes: MascotSize[] = ['sm', 'md', 'lg'];

const coats: { coat: CoatBlockCoat; kicker: string; title: string }[] = [
  { coat: 'fawn', kicker: 'Nouvelle balade près de toi', title: 'Petit tour du soir au village' },
  { coat: 'warmBlack', kicker: 'Rendez-vous', title: 'jeudi 10 déc.' },
  { coat: 'sand', kicker: 'Tes chiens', title: 'Filou et Praline' },
];

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View testID={`gallery-mascot-${id}`} style={{ gap: spacing.sm }}>
      <Text variant="subheading">{title}</Text>
      {children}
    </View>
  );
}

/** A stand-in for the map strip: the real one is a map with its pin (screens, phase D). */
function StripStandIn() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface,
      }}
    >
      <Icon name="map" size="xl" color="primary" />
    </View>
  );
}

/** A state drawn in a frame of its own: the states fill the height of their screen. */
function Framed({ id, caption, children }: { id: string; caption: string; children: ReactNode }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View testID={`gallery-state-${id}`} style={{ gap: spacing.xs }}>
      <Text variant="caption" color="textMuted">
        {caption}
      </Text>
      <View
        style={{
          height: 340,
          borderRadius: radii.lg,
          overflow: 'hidden',
          backgroundColor: colors.background,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/** Mascot, coat block, EmptyState, ErrorState and LoadingState (charter 4.7, 4.14 and 4.21). */
export function MascotSection() {
  const { spacing } = useTheme();
  return (
    <Section
      id="mascot"
      title="Mascot and coat block"
      note="Five expressions at three sizes; the three coats with and without button, sticker and map strip; the three states. At most one mascot and one coat block per screen."
    >
      <Group id="expressions" title="Mascot: expressions and sizes (44, 56, 96)">
        {sizes.map((size) => (
          <View
            key={size}
            testID={`gallery-mascot-size-${size}`}
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}
          >
            {expressions.map(({ expression, where }) => (
              <View key={expression} style={{ alignItems: 'center', gap: spacing.xs }}>
                <Mascot expression={expression} size={size} />
                {size === 'lg' ? (
                  <Text variant="caption" color="textMuted" align="center">
                    {expression}
                    {'\n'}
                    {where}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Mascot expression="wink" size="md" accessibilityLabel={t.a11y.mascot} />
          <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
            Labelled « Uzu » for a screen reader. The others are decorative.
          </Text>
        </View>
      </Group>
      <Group id="coats" title="Coat block: fawn, warm black, sand">
        {coats.map(({ coat, kicker, title }) => (
          <View key={coat} testID={`gallery-coat-${coat}`} style={{ gap: spacing.md }}>
            <CoatBlock coat={coat} title={title} />
            <CoatBlock
              coat={coat}
              kicker={kicker}
              title={title}
              text="jeudi 10 décembre à 18:30 · 1 h"
              button={{ label: 'Voir la balade', onPress: () => {} }}
            />
            <CoatBlock
              coat={coat}
              kicker={kicker}
              title={title}
              text="jeudi 10 décembre à 18:30 · 1 h"
              strip={<StripStandIn />}
              caption="Parking de la mairie, Seppois-le-Haut"
              button={{ label: 'Itinéraire', onPress: () => {} }}
              sticker={<StickerBadge label="8 places restantes" />}
            />
            <CoatBlock
              coat={coat}
              kicker={kicker}
              title={title}
              text="The whole block is the target; the button only repeats it."
              button={{ label: 'Voir la balade', onPress: () => {} }}
              onPress={() => {}}
            />
            <CoatBlock
              coat={coat}
              kicker={kicker}
              title={title}
              button={{ label: 'Ajouter un chien', onPress: () => {} }}
            >
              <Card>
                <Text variant="subheading">Filou</Text>
                <Text color="textMuted">Border collie</Text>
              </Card>
            </CoatBlock>
          </View>
        ))}
      </Group>
      <Group id="states" title="States: empty, error, loading">
        <Framed
          id="empty"
          caption="EmptyState: curious mascot, title, sentence, one primary button"
        >
          <EmptyState
            title="Pas encore de souvenir par ici"
            message="Les photos de tes balades apparaîtront ici."
            action={{ label: 'Publier un souvenir', onPress: () => {} }}
          />
        </Framed>
        <Framed id="empty-text" caption="EmptyState without a button">
          <EmptyState
            title="Aucune notification"
            message="Tu seras prévenu ici quand il y aura du nouveau."
          />
        </Framed>
        <Framed id="empty-compact" caption="EmptyState, small form (inside a section)">
          <EmptyState compact message="Aucun participant pour l’instant." />
        </Framed>
        <Framed id="error-offline" caption="ErrorState offline: asleep mascot, « Réessayer »">
          <ErrorState error={new ApiError({ kind: 'network' })} onRetry={() => {}} />
        </Framed>
        <Framed id="error-missing" caption="ErrorState not found: curious mascot, « Retour »">
          <ErrorState error={new ApiError({ kind: 'http', status: 404 })} />
        </Framed>
        <Framed id="loading" caption="LoadingState (no mascot: loading is not one of its moments)">
          <LoadingState />
        </Framed>
      </Group>
    </Section>
  );
}

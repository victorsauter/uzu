import { View } from 'react-native';

import type { GeoPoint, PlaceResponse } from '@/api/types';
import { distanceMeters, formatDistance } from '@/lib/geo';
import { isApproximate, PLACE_STYLES } from '@/lib/mapKinds';
import { format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Badge } from './Badge';
import { Card } from './Card';
import { Icon } from './Icon';
import { KindMark } from './PlacePin';
import { ResultHero } from './ResultHero';
import { ResultRow, ResultRowFacts } from './ResultRow';
import { Text } from './Text';

/** `card` (default), or the two forms of the map's panel: `hero` (the first result), `row`. */
export type PlaceCardVariant = 'card' | 'hero' | 'row';

export interface PlaceCardProps {
  place: PlaceResponse;
  variant?: PlaceCardVariant;
  /** Opens the place: the person's profile, the showcase page or the request. */
  onOpen: () => void;
  /** Where distances are measured from (the user, or the default centre). */
  origin?: GeoPoint | null;
  /** Touched on the map: highlighted, like a selected walk. */
  selected?: boolean;
}

/**
 * A place of the map (carer, kennel, professional, club or educator, care
 * request): what it is with its glyph, the title and subtitle as the API
 * writes them and the distance; the whole card opens it. A carer or a care
 * request says its zone is approximate (ADR 0047). Touched on the map it turns into the soft fawn
 * `tinted` card with its « Sélectionné » badge (the fawn coat block is for the selected walk).
 */
export function PlaceCard({
  place,
  variant = 'card',
  onOpen,
  origin,
  selected = false,
}: PlaceCardProps) {
  const { spacing, avatarSizes } = useTheme();
  const titleLines = useLineLimit(2);
  const kind = PLACE_STYLES[place.kind];
  const approximate = isApproximate(place);
  const distance = origin
    ? format(approximate ? t.map.distanceApprox : t.walk.distance, {
        distance: formatDistance(
          distanceMeters(origin, { latitude: place.latitude, longitude: place.longitude }),
        ),
      })
    : null;
  const summary = [
    selected ? t.map.selected : null,
    kind.label,
    place.title,
    place.subtitle,
    distance,
    approximate ? t.map.approximate : null,
    kind.action,
  ]
    .filter(Boolean)
    .join(', ');
  if (variant === 'hero') {
    return (
      <ResultHero
        testID={`place-card-${place.id}`}
        kind={kind}
        kicker={kind.shortLabel}
        title={place.title}
        detail={place.subtitle ?? undefined}
        place={
          [distance, approximate ? t.map.approximate : null].filter(Boolean).join(' · ') ||
          undefined
        }
        onPress={onOpen}
        accessibilityLabel={summary}
      />
    );
  }
  if (variant === 'row') {
    return (
      <ResultRow
        testID={`place-card-${place.id}`}
        kind={kind}
        title={place.title}
        subtitle={
          <ResultRowFacts>
            {[kind.shortLabel, place.subtitle, distance].filter(Boolean).join(' · ')}
          </ResultRowFacts>
        }
        onPress={onOpen}
        accessibilityLabel={summary}
      />
    );
  }
  return (
    // The whole card opens the place (charter 4.1: no button in a card that only navigates).
    <Card
      testID={`place-card-${place.id}`}
      variant={selected ? 'tinted' : 'plain'}
      onPress={onOpen}
      accessibilityLabel={summary}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <KindMark kind={kind} size={avatarSizes.sm} />
        <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
          {kind.label}
        </Text>
        <Icon name="chevron" size="sm" color="textMuted" />
      </View>
      {selected ? <Badge tone="primary" icon="pin" label={t.map.selected} /> : null}
      <Text variant="subheading" numberOfLines={titleLines}>
        {place.title}
      </Text>
      {place.subtitle ? <Text color="textMuted">{place.subtitle}</Text> : null}
      {distance ? (
        <Text variant="caption" color="textMuted">
          {distance}
        </Text>
      ) : null}
      {approximate ? (
        <Text variant="caption" color="textMuted">
          {t.map.approximate}
        </Text>
      ) : null}
    </Card>
  );
}

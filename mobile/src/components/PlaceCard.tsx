import { View } from 'react-native';

import type { GeoPoint, PlaceResponse } from '@/api/types';
import { distanceMeters, formatDistance } from '@/lib/geo';
import { isApproximate, PLACE_STYLES } from '@/lib/mapKinds';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { KindMark } from './PlacePin';
import { Text } from './Text';

export interface PlaceCardProps {
  place: PlaceResponse;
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
 * writes them, the distance, and one button that opens it. A carer or a care
 * request says its zone is approximate (ADR 0047).
 */
export function PlaceCard({ place, onOpen, origin, selected = false }: PlaceCardProps) {
  const { colors, spacing } = useTheme();
  const kind = PLACE_STYLES[place.kind];
  const approximate = isApproximate(place);
  const distance = origin
    ? format(approximate ? t.map.distanceApprox : t.walk.distance, {
        distance: formatDistance(
          distanceMeters(origin, { latitude: place.latitude, longitude: place.longitude }),
        ),
      })
    : null;
  return (
    <Card style={selected && { borderColor: colors.primary, borderWidth: 3 }}>
      <View testID={`place-card-${place.id}`} style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <KindMark kind={kind} size={28} />
          <Text variant="caption" color="textMuted" style={{ flexShrink: 1 }}>
            {kind.label}
          </Text>
        </View>
        {selected ? <Badge tone="primary" icon="pin" label={t.map.selected} /> : null}
        <Text variant="subheading" numberOfLines={2}>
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
        <Button
          variant="secondary"
          label={kind.action}
          accessibilityHint={place.title}
          onPress={onOpen}
        />
      </View>
    </Card>
  );
}

import { View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { GeoPoint, MyRegistration, WalkSummary } from '@/api/types';
import { formatDuration, formatShortWalkStart, formatWalkStart } from '@/lib/dates';
import { distanceMeters, formatDistance } from '@/lib/geo';
import { WALK_STYLE } from '@/lib/mapKinds';
import { enumLabel, format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Badge } from './Badge';
import { Card } from './Card';
import { CoatBlock } from './CoatBlock';
import { ResultHero } from './ResultHero';
import { ResultRow, ResultRowFacts } from './ResultRow';
import { StickerBadge } from './StickerBadge';
import { Text } from './Text';

/**
 * `card` (default): the white card of the lists. `hero` and `row`: the two forms of the map's
 * panel (mock-up « Carte »): the first result as a fawn coat block, the others as compact rows.
 */
export type WalkCardVariant = 'card' | 'hero' | 'row';

const noop = () => {};

export interface WalkCardProps {
  walk: WalkSummary;
  variant?: WalkCardVariant;
  onPress?: () => void;
  /** Distance is measured from here when known (the user's position), else the API's. */
  origin?: GeoPoint | null;
  now?: Date;
  /** Highlighted (the walk whose pin was tapped on the map). */
  selected?: boolean;
  /** Title, time, distance and places only (a card over a map); the rest stays in the label. */
  compact?: boolean;
  /**
   * Says it is a walk, with the paw: in a list that mixes walks with the other
   * kinds of the map (ADR 0054).
   */
  showKind?: boolean;
}

/** « Complet » when every place is taken (only accepted dogs count, spec §4.3). */
export function isWalkFull(walk: Pick<WalkSummary, 'acceptedDogsCount' | 'maxDogs'>): boolean {
  return walk.acceptedDogsCount >= walk.maxDogs;
}

/** My status on a walk: accepted wins over pending; `null` when I am not registered. */
export function myRegistrationState(
  registrations: MyRegistration[] | undefined,
): 'registered' | 'pending' | null {
  if (!registrations?.length) return null;
  if (registrations.some((r) => r.status === 'Accepted')) return 'registered';
  if (registrations.some((r) => r.status === 'Pending')) return 'pending';
  return null;
}

export function sizesLabel(sizes: WalkSummary['allowedSizes']): string {
  return sizes.map((size) => enumLabel('DogSize', size)).join(', ');
}

/**
 * A walk in a list: title, day and time, distance, places, sizes, leash rule
 * and access. Professional walks carry the « Pro » badge with the organisation's
 * name; walks with a participant I blocked get a discreet warning.
 */
export function WalkCard({
  walk,
  variant = 'card',
  onPress,
  origin,
  now = new Date(),
  selected = false,
  compact = false,
  showKind = false,
}: WalkCardProps) {
  const { opacity, spacing } = useTheme();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(2);
  const whereLines = useLineLimit(1);
  const full = isWalkFull(walk);
  const cancelled = walk.status === 'Cancelled';
  const registration = myRegistrationState(walk.myRegistrations);
  const distance = origin
    ? distanceMeters(origin, walk.location)
    : (walk.distanceMeters ?? undefined);
  const when = formatWalkStart(walk.startsAt, now);
  const duration = formatDuration(walk.durationMinutes);
  const places = format(t.walk.places, { taken: walk.acceptedDogsCount, max: walk.maxDogs });
  const where =
    distance !== undefined
      ? `${format(t.walk.distance, { distance: formatDistance(distance) })} · ${walk.locationLabel}`
      : walk.locationLabel;

  const summary = [
    showKind ? t.map.kindWalk : null,
    selected ? t.walk.selected : null,
    walk.title,
    walk.isProfessional ? t.walk.professional : null,
    walk.organization?.name ?? null,
    cancelled ? t.walk.cancelled : null,
    registration === 'pending' ? t.walk.pending : null,
    registration === 'registered' ? t.walk.registered : null,
    `${when}, ${duration}`,
    where,
    full ? t.walk.full : plural(t.walk.placesA11y, walk.acceptedDogsCount, { max: walk.maxDogs }),
    sizesLabel(walk.allowedSizes),
    enumLabel('LeashRule', walk.leashRule),
    walk.access === 'Approval' ? t.walk.approval : null,
    walk.repeatsWeekly ? t.walk.weekly : null,
    walk.hasBlockedParticipant ? t.walk.blockedParticipantA11y : null,
  ]
    .filter(Boolean)
    .join(', ');

  const topBadges = [
    showKind ? <Badge key="kind" icon="pawFilled" label={t.map.kindWalk} /> : null,
    walk.isProfessional ? (
      <Badge
        key="pro"
        tone="pro"
        label={
          walk.organization
            ? `${t.walk.professional} · ${walk.organization.name}`
            : t.walk.professional
        }
      />
    ) : null,
    cancelled ? <Badge key="cancelled" tone="danger" label={t.walk.cancelled} /> : null,
    registration === 'pending' ? (
      <Badge key="pending" tone="info" icon="clock" label={t.walk.pending} />
    ) : null,
    registration === 'registered' ? (
      <Badge key="registered" tone="primary" label={t.walk.registered} />
    ) : null,
    walk.hasBlockedParticipant ? (
      <Badge
        key="blocked"
        tone="warning"
        icon="warning"
        label={t.walk.blockedParticipant}
        accessibilityLabel={t.walk.blockedParticipantA11y}
      />
    ) : null,
  ].filter(Boolean);

  if (variant === 'hero') {
    // The first result of the panel: the fawn block, its states in the kicker, the places left on
    // the sticker. The whole block opens the walk.
    const kicker = [
      t.map.kindWalk,
      walk.isProfessional ? t.walk.professional : null,
      cancelled ? t.walk.cancelled : null,
      registration === 'pending' ? t.walk.pending : null,
      registration === 'registered' ? t.walk.registered : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <ResultHero
        kind={WALK_STYLE}
        kicker={kicker}
        sticker={
          full
            ? t.walk.full
            : plural(t.walk.placesLeft, Math.max(walk.maxDogs - walk.acceptedDogsCount, 0))
        }
        title={walk.title}
        detail={`${when} · ${duration}`}
        place={where}
        onPress={onPress ?? noop}
        onPressIn={onPress ? () => intent.walk(walk.id) : undefined}
        accessibilityLabel={onPress ? `${summary}, ${t.map.openWalk}` : summary}
      />
    );
  }

  if (variant === 'row') {
    const left = Math.max(walk.maxDogs - walk.acceptedDogsCount, 0);
    const states = [
      walk.isProfessional ? t.walk.professional : null,
      cancelled ? t.walk.cancelled : null,
      registration === 'pending' ? t.walk.pending : null,
      registration === 'registered' ? t.walk.registered : null,
    ].filter(Boolean);
    const facts = [
      formatShortWalkStart(walk.startsAt, now),
      distance !== undefined
        ? format(t.walk.distance, { distance: formatDistance(distance) })
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <ResultRow
        kind={WALK_STYLE}
        title={walk.title}
        struck={cancelled}
        subtitle={
          <ResultRowFacts>
            {`${facts} · `}
            {full ? (
              t.walk.full
            ) : (
              <Text variant="captionStrong" color="primary">
                {plural(t.walk.placesCount, left)}
              </Text>
            )}
            {states.length > 0 ? ` · ${states.join(' · ')}` : ''}
          </ResultRowFacts>
        }
        onPress={onPress ?? noop}
        onPressIn={onPress ? () => intent.walk(walk.id) : undefined}
        accessibilityLabel={summary}
      />
    );
  }

  if (selected) {
    // The walk touched on the map is the strong element of the panel: the fawn coat block, with
    // its states as the kicker. The whole block opens the walk.
    const kicker = [
      t.walk.selected,
      walk.isProfessional ? t.walk.professional : null,
      cancelled ? t.walk.cancelled : null,
      registration === 'pending' ? t.walk.pending : null,
      registration === 'registered' ? t.walk.registered : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <CoatBlock
        coat="fawn"
        kicker={kicker}
        title={walk.title}
        text={`${when} · ${duration}`}
        caption={where}
        sticker={
          <StickerBadge
            label={
              full
                ? t.walk.full
                : plural(t.walk.placesLeft, Math.max(walk.maxDogs - walk.acceptedDogsCount, 0))
            }
          />
        }
        button={onPress ? { label: t.map.openWalk, onPress } : undefined}
        onPress={onPress}
        onPressIn={onPress ? () => intent.walk(walk.id) : undefined}
        accessibilityLabel={onPress ? `${summary}, ${t.map.openWalk}` : summary}
      />
    );
  }

  return (
    <Card
      onPress={onPress}
      onPressIn={onPress ? () => intent.walk(walk.id) : undefined}
      accessibilityLabel={summary}
      style={cancelled ? { opacity: opacity.cancelled } : undefined}
    >
      {topBadges.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{topBadges}</View>
      ) : null}
      <Text
        variant="subheading"
        numberOfLines={titleLines}
        style={cancelled ? { textDecorationLine: 'line-through' } : undefined}
      >
        {walk.title}
      </Text>
      <Text color="textMuted">{`${when} · ${duration}`}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={whereLines}>
        {where}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Badge tone={full ? 'danger' : 'primary'} label={full ? t.walk.full : places} />
        {compact ? null : (
          <>
            <Badge label={sizesLabel(walk.allowedSizes)} />
            <Badge label={enumLabel('LeashRule', walk.leashRule)} />
            {walk.access === 'Approval' ? <Badge tone="info" label={t.walk.approval} /> : null}
            {walk.repeatsWeekly ? <Badge tone="info" icon="repeat" label={t.walk.weekly} /> : null}
          </>
        )}
      </View>
    </Card>
  );
}

import { View } from 'react-native';

import { useDog } from '@/api/dogs';
import type { DogSummary, FeedItem, WalkSearchResult } from '@/api/types';
import { birthdayCardAge } from '@/lib/age';
import { formatDuration, formatWalkStart } from '@/lib/dates';
import { formatDistance } from '@/lib/geo';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { Icon } from './Icon';
import { LegalCategoryBadge } from './LegalCategoryBadge';
import { PressableScale } from './PressableScale';
import { SouvenirCard } from './SouvenirCard';
import { Text } from './Text';

export interface FeedCardProps {
  item: FeedItem;
  now?: Date;
}

/**
 * One card of the feed, by `kind`: a souvenir (the same card as on a profile), a new walk, a dog that
 * just arrived, a dog's birthday. A kind this version does not know, or one whose field is missing,
 * shows nothing (the list leaves such cards out before they get here).
 */
export function FeedCard({ item, now }: FeedCardProps) {
  const router = useGuardedRouter();
  switch (item.kind) {
    case 'Souvenir':
      return item.souvenir ? (
        <SouvenirCard
          souvenir={item.souvenir}
          onOpen={() =>
            router.push({ pathname: '/souvenirs/[id]', params: { id: item.souvenir!.id } })
          }
        />
      ) : null;
    case 'NewWalk':
      return item.walk ? <NewWalkCard walk={item.walk} now={now} /> : null;
    case 'NewDog':
      return item.dog ? <NewDogCard dog={item.dog} areaLabel={item.areaLabel} /> : null;
    case 'DogBirthday':
      return item.dog ? <DogBirthdayCard dog={item.dog} occurredAt={item.occurredAt} /> : null;
    default:
      return null;
  }
}

/** The small line above the title of an automatic card. */
function Kicker({ label }: { label: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Icon name="paw" size={14} color="primary" />
      <Text variant="caption" color="primary" style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

/** « Nouvelle balade près de toi »: day, time, place, places left and « Voir la balade ». */
function NewWalkCard({ walk, now = new Date() }: { walk: WalkSearchResult; now?: Date }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const titleLines = useLineLimit(2);
  const whereLines = useLineLimit(1);
  const left = Math.max(0, walk.maxDogs - walk.acceptedDogsCount);
  const where =
    walk.distanceMeters != null
      ? `${format(t.walk.distance, { distance: formatDistance(walk.distanceMeters) })} · ${walk.locationLabel}`
      : walk.locationLabel;

  return (
    <Card>
      <Kicker label={t.feed.newWalk} />
      <Text variant="subheading" numberOfLines={titleLines}>
        {walk.title}
      </Text>
      <Text color="textMuted">{`${formatWalkStart(walk.startsAt, now)} · ${formatDuration(walk.durationMinutes)}`}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={whereLines}>
        {where}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Badge
          tone={left === 0 ? 'danger' : 'primary'}
          label={left === 0 ? t.walk.full : plural(t.feed.placesLeft, left)}
        />
      </View>
      <Button
        label={t.feed.openWalk}
        accessibilityLabel={format(t.feed.openWalkA11y, { title: walk.title })}
        variant="secondary"
        onPress={() => router.push({ pathname: '/walks/[id]', params: { id: walk.id } })}
      />
    </Card>
  );
}

/** « {Nom} vient d’arriver dans le coin »: its size, the commune and « Voir sa fiche ». */
function NewDogCard({ dog, areaLabel }: { dog: DogSummary; areaLabel: string | null }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const lines = useLineLimit(2);
  const details = [enumLabel('DogSize', dog.size), areaLabel].filter(Boolean).join(' · ');

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Avatar name={dog.name} photoUrl={dog.photoUrl} size={64} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="subheading" numberOfLines={lines}>
            {format(t.feed.newDog, { name: dog.name })}
          </Text>
          <Text color="textMuted" numberOfLines={lines}>
            {details}
          </Text>
          <LegalCategoryBadge category={dog.legalCategory} />
        </View>
      </View>
      <Button
        label={t.feed.openDog}
        accessibilityLabel={format(t.feed.openDogA11y, { name: dog.name })}
        variant="secondary"
        onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
      />
    </Card>
  );
}

/**
 * « {Nom} a {n} ans aujourd’hui », a soft highlighted card like the one of the dog's page. The card
 * carries no age: it comes from the birth date on the dog's page, read once the card shows, and
 * the card says « C’est l’anniversaire de {Nom} aujourd’hui » until then (or when it cannot be read).
 */
function DogBirthdayCard({ dog, occurredAt }: { dog: DogSummary; occurredAt: string }) {
  const { colors, radii, spacing } = useTheme();
  const router = useGuardedRouter();
  const lines = useLineLimit(2);
  const details = useDog(dog.id);
  const age = birthdayCardAge(details.data?.birthDate, occurredAt);
  const title =
    age === null
      ? format(t.feed.birthday, { name: dog.name })
      : format(t.feed.birthdayAge, { name: dog.name, age: plural(t.dog.ageYears, age) });

  return (
    <PressableScale
      size="large"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${format(t.feed.openDogA11y, { name: dog.name })}`}
      onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.lg,
        borderRadius: radii.lg,
        backgroundColor: colors.primarySoft,
      }}
    >
      <Avatar name={dog.name} photoUrl={dog.photoUrl} size={56} background="surface" />
      <View style={{ flex: 1 }}>
        <Text variant="subheading" color="primary" numberOfLines={lines}>
          {title}
        </Text>
      </View>
      <Icon name="gift" size={28} color="primary" />
    </PressableScale>
  );
}

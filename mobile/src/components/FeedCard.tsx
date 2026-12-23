import { View } from 'react-native';

import { useDog } from '@/api/dogs';
import { useIntentPrefetch } from '@/api/prefetch';
import { usePublicUser } from '@/api/profile';
import type { CareRequestSummary, DogSummary, FeedItem, WalkSearchResult } from '@/api/types';
import { useSession } from '@/auth';
import { birthdayCardAge } from '@/lib/age';
import { dogNames, formatCarePeriod, hasLegalCategoryDog } from '@/lib/care';
import { formatDuration, formatWalkStart } from '@/lib/dates';
import { formatDistance } from '@/lib/geo';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { CoatBlock } from './CoatBlock';
import { Icon } from './Icon';
import { LegalCategoryBadge } from './LegalCategoryBadge';
import { PressableScale } from './PressableScale';
import { firstName } from './SocialProof';
import { SouvenirCard } from './SouvenirCard';
import { StickerBadge } from './StickerBadge';
import { Text } from './Text';
import { WalkMapStrip } from './WalkMapStrip';

export interface FeedCardProps {
  item: FeedItem;
  now?: Date;
  /**
   * A new walk is drawn as the fawn coat block (charter 6.1), of which a screen has at most one
   * (charter 2, principle 3): the feed passes it for the first new walk only, and the next ones
   * are plain cards with the same content. Default: the coat block.
   */
  coatBlock?: boolean;
}

/**
 * One card of the feed, by `kind`: a souvenir (the same card as on a profile), a new walk, a dog that
 * just arrived, a dog's birthday, a care request nearby. A kind this version does not know, or one whose field is missing,
 * shows nothing (the list leaves such cards out before they get here).
 */
export function FeedCard({ item, now, coatBlock = true }: FeedCardProps) {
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
      return item.walk ? <NewWalkCard walk={item.walk} now={now} coatBlock={coatBlock} /> : null;
    case 'NewDog':
      return item.dog ? <NewDogCard dog={item.dog} areaLabel={item.areaLabel} /> : null;
    case 'DogBirthday':
      return item.dog ? <DogBirthdayCard dog={item.dog} occurredAt={item.occurredAt} /> : null;
    case 'CareRequest':
      return item.careRequest ? (
        <CareRequestCard request={item.careRequest} areaLabel={item.areaLabel} now={now} />
      ) : null;
    default:
      return null;
  }
}

/** The small line above the title of an automatic card. */
function Kicker({ label }: { label: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Icon name="paw" size="sm" color="primary" />
      <Text variant="captionStrong" color="primary">
        {label}
      </Text>
    </View>
  );
}

/**
 * « Nouvelle balade près de toi »: day and time, the map strip with its pin and, over its top right
 * corner, the places left as a sticker badge, the place then the distance, and « Voir la balade »
 * across the block (mock-up M-Fil). As the fawn coat block the whole block opens the
 * walk (its button repeats that); as a plain card (`coatBlock` false) the whole card does, with no
 * button, since a card that only navigates has none (charter 4.6).
 */
function NewWalkCard({
  walk,
  now = new Date(),
  coatBlock,
}: {
  walk: WalkSearchResult;
  now?: Date;
  coatBlock: boolean;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(2);
  const whereLines = useLineLimit(1);
  const left = Math.max(0, walk.maxDogs - walk.acceptedDogsCount);
  const where =
    walk.distanceMeters != null
      ? `${walk.locationLabel} · ${format(t.walk.distance, { distance: formatDistance(walk.distanceMeters) })}`
      : walk.locationLabel;
  const when = `${formatWalkStart(walk.startsAt, now)} · ${formatDuration(walk.durationMinutes)}`;
  const placesLabel = left === 0 ? t.walk.full : plural(t.feed.placesLeft, left);
  const open = () => router.push({ pathname: '/walks/[id]', params: { id: walk.id } });
  const label = `${format(t.feed.openWalkA11y, { title: walk.title })}. ${when}. ${where}. ${placesLabel}`;

  if (coatBlock) {
    return (
      <CoatBlock
        coat="fawn"
        layout="feed"
        kicker={t.feed.newWalk}
        title={walk.title}
        text={when}
        strip={<WalkMapStrip location={walk.location} />}
        caption={where}
        sticker={<StickerBadge label={placesLabel} />}
        button={{ label: t.feed.openWalk, onPress: open }}
        onPress={open}
        onPressIn={() => intent.walk(walk.id)}
        accessibilityLabel={label}
      />
    );
  }

  return (
    <Card onPress={open} onPressIn={() => intent.walk(walk.id)} accessibilityLabel={label}>
      <Kicker label={t.feed.newWalk} />
      <Text variant="subheading" numberOfLines={titleLines}>
        {walk.title}
      </Text>
      <Text color="textMuted">{when}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={whereLines}>
        {where}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Badge tone={left === 0 ? 'danger' : 'primary'} label={placesLabel} />
      </View>
    </Card>
  );
}

/** « {Nom} vient d’arriver dans le coin »: its size, the commune and « Voir sa fiche ». */
function NewDogCard({ dog, areaLabel }: { dog: DogSummary; areaLabel: string | null }) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const intent = useIntentPrefetch();
  const lines = useLineLimit(2);
  const details = [enumLabel('DogSize', dog.size), areaLabel].filter(Boolean).join(' · ');

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Avatar name={dog.name} photo={dog} size="lg" kind="dog" />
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
        variant="tonal"
        size="sm"
        onPressIn={() => intent.dog(dog.id)}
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
  const intent = useIntentPrefetch();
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
      onPressIn={() => intent.dog(dog.id)}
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
      <Avatar name={dog.name} photo={dog} size="lg" kind="dog" background="surface" />
      <View style={{ flex: 1 }}>
        <Text variant="subheading" color="primary" numberOfLines={lines}>
          {title}
        </Text>
      </View>
      <Icon name="gift" size="lg" color="primary" />
    </PressableScale>
  );
}

/**
 * « {Prénom} cherche une garde » (or « une promenade »): the dogs with their badges and the
 * leash/muzzle reminder when one is of category 1 or 2, the dates, the commune only, « Vous avez fait
 * {n} balades ensemble » when the creator's profile says so, and « Proposer mon aide », which opens
 * the request. My own request opens the same way.
 */
function CareRequestCard({
  request,
  areaLabel,
  now = new Date(),
}: {
  request: CareRequestSummary;
  areaLabel: string | null;
  now?: Date;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const intent = useIntentPrefetch();
  const { user } = useSession();
  const lines = useLineLimit(2);
  const creator = request.createdBy;
  const mine = creator !== null && creator.id === user?.id;
  // The card carries no social proof: it comes from the creator's profile, read once.
  const profile = usePublicUser(creator?.id ?? '', creator !== null && !mine);
  const walksTogether = profile.data?.socialProof?.walksTogether ?? 0;
  const name = creator ? firstName(creator.displayName) : t.care.deletedUser;
  const title = format(
    request.kind === 'OneOffWalk' ? t.care.feedTitleWalk : t.care.feedTitleCare,
    { name },
  );
  const area = request.areaLabel ?? areaLabel;
  const open = () => router.push({ pathname: '/care-requests/[id]', params: { id: request.id } });

  return (
    <Card>
      <Kicker label={t.care.feedKicker} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {request.dogs[0] ? (
          <Avatar name={request.dogs[0].name} photo={request.dogs[0]} size="lg" kind="dog" />
        ) : null}
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="subheading" numberOfLines={lines}>
            {title}
          </Text>
          <Text color="textMuted" numberOfLines={lines}>
            {`${t.enums.CareKind[request.kind]} · ${dogNames(request.dogs)}`}
          </Text>
        </View>
      </View>
      <Text>{formatCarePeriod(request.startsAt, request.endsAt, now)}</Text>
      {area ? (
        <Text variant="caption" color="textMuted">
          {format(t.care.areaLabel, { area })}
        </Text>
      ) : null}
      {request.dogs.some((dog) => dog.legalCategory !== 'None') ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {request.dogs.map((dog) =>
            dog.legalCategory !== 'None' ? (
              <LegalCategoryBadge key={dog.id} category={dog.legalCategory} />
            ) : null,
          )}
        </View>
      ) : null}
      {hasLegalCategoryDog(request.dogs) ? (
        <Text variant="caption" color="warning">
          {t.dog.legalReminder}
        </Text>
      ) : null}
      {walksTogether > 0 ? (
        <Text variant="caption" color="primary">
          {plural(t.care.feedWalksTogether, walksTogether)}
        </Text>
      ) : null}
      <Button
        label={mine ? t.care.seeRequest : t.care.help}
        accessibilityLabel={`${mine ? t.care.seeRequest : t.care.help}, ${title}`}
        variant="tonal"
        size="sm"
        onPressIn={() => intent.careRequest(request.id)}
        onPress={open}
      />
    </Card>
  );
}

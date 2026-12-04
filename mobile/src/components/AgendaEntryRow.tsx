import { View } from 'react-native';

import { isCareOngoing } from '@/api/care';
import { useIntentPrefetch } from '@/api/prefetch';
import type { MyCareRole } from '@/api/enums';
import type { Care, CareRequest, DogSummary, WalkSummary } from '@/api/types';
import { careStatusLabel, careTitle, formatCarePeriod } from '@/lib/care';
import { formatDuration, formatWalkStart } from '@/lib/dates';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge, type BadgeTone } from './Badge';
import { ListRow } from './ListRow';
import { Text } from './Text';
import { myRegistrationState } from './WalkCard';

export type AgendaEntryRowProps = {
  onPress: () => void;
  now?: Date;
} & (
  | { walk: WalkSummary; care?: never; request?: never; role?: never }
  | { care: Care; walk?: never; request?: never; role: MyCareRole }
  | { request: CareRequest; walk?: never; care?: never; role: MyCareRole }
);

function careTone(care: Care, now: Date): BadgeTone {
  if (care.status === 'Cancelled') return 'danger';
  if (care.status === 'Completed') return 'neutral';
  return isCareOngoing(care, now) ? 'primary' : 'info';
}

/** What a request waits for, from where I stand: my own open request, an invitation, my application. */
function requestBadge(request: CareRequest, role: MyCareRole): { label: string; tone: BadgeTone } {
  if (request.status !== 'Open') {
    return { label: t.enums.CareRequestStatus[request.status], tone: 'neutral' };
  }
  if (role === 'Owner') return { label: t.care.openRequest, tone: 'warning' };
  return request.myApplication?.origin === 'Invited'
    ? { label: t.care.invitedCard, tone: 'warning' }
    : { label: t.care.applicationSent, tone: 'info' };
}

/**
 * One entry of the Agenda as a row of a day's `ListGroup` (charter 4.8, 5.3): a walk (paw icon), a
 * care or an open care request (the first dog's avatar), with its title, its period, the person
 * concerned and its state as a badge under them. The whole row opens the entry.
 */
export function AgendaEntryRow({
  walk,
  care,
  request,
  role,
  onPress,
  now = new Date(),
}: AgendaEntryRowProps) {
  const intent = useIntentPrefetch();

  if (walk) {
    const registration = myRegistrationState(walk.myRegistrations);
    const when = `${formatWalkStart(walk.startsAt, now)} · ${formatDuration(walk.durationMinutes)}`;
    const badges: { label: string; tone: BadgeTone }[] = [
      ...(walk.status === 'Cancelled'
        ? [{ label: t.walk.cancelled, tone: 'danger' as const }]
        : []),
      ...(registration === 'pending' ? [{ label: t.walk.pending, tone: 'info' as const }] : []),
      ...(registration === 'registered'
        ? [{ label: t.walk.registered, tone: 'primary' as const }]
        : []),
    ];
    return (
      <ListRow
        icon="paw"
        title={walk.title}
        subtitle={when}
        below={<EntryBelow lines={[walk.locationLabel]} badges={badges} />}
        accessibilityLabel={[
          walk.title,
          badges.map((badge) => badge.label).join(', '),
          when,
          walk.locationLabel,
        ]
          .filter(Boolean)
          .join(', ')}
        onPress={onPress}
        onPressIn={() => intent.walk(walk.id)}
      />
    );
  }

  const item = (care ?? request)!;
  const dogs: DogSummary[] = item.dogs;
  const firstDog = dogs[0];
  let who: string | null = null;
  let badge: { label: string; tone: BadgeTone };
  if (care) {
    if (role === 'Owner' && care.carer) {
      who = format(t.care.withCarer, { name: care.carer.displayName });
    } else if (role === 'Carer' && care.createdBy) {
      who = format(t.care.forOwner, { name: care.createdBy.displayName });
    }
    badge = { label: careStatusLabel(care, now), tone: careTone(care, now) };
  } else {
    if (role === 'Carer' && request!.createdBy) {
      who = format(t.care.forOwner, { name: request!.createdBy.displayName });
    }
    badge = requestBadge(request!, role!);
  }
  const title = careTitle(item);
  const period = formatCarePeriod(item.startsAt, item.endsAt, now);
  const badges = [
    badge,
    ...(request?.repeatWeekly ? [{ label: t.care.repeatsWeekly, tone: 'neutral' as const }] : []),
  ];

  return (
    <ListRow
      icon={firstDog ? undefined : 'paw'}
      avatar={
        firstDog ? <Avatar name={firstDog.name} photo={firstDog} size="md" kind="dog" /> : undefined
      }
      title={title}
      subtitle={period}
      below={<EntryBelow lines={who ? [who] : []} badges={badges} />}
      accessibilityLabel={[title, period, who, badge.label].filter(Boolean).join('. ')}
      onPress={onPress}
      onPressIn={() => (care ? intent.care(care.id) : intent.careRequest(request!.id))}
    />
  );
}

/** Under the title and period: the person concerned, then the badges of the state. */
function EntryBelow({
  lines,
  badges,
}: {
  lines: string[];
  badges: { label: string; tone: BadgeTone }[];
}) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs, paddingTop: spacing.xs }}>
      {lines.map((line) => (
        <Text key={line} variant="caption" color="textMuted">
          {line}
        </Text>
      ))}
      {badges.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {badges.map((badge) => (
            <Badge key={badge.label} label={badge.label} tone={badge.tone} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

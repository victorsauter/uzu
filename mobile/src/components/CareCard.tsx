import { View } from 'react-native';

import { isCareOngoing } from '@/api/care';
import { useIntentPrefetch } from '@/api/prefetch';
import type { MyCareRole } from '@/api/enums';
import type { Care, CareRequest, DogSummary } from '@/api/types';
import { careStatusLabel, careTitle, formatCarePeriod } from '@/lib/care';
import { format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge, type BadgeTone } from './Badge';
import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

export type CareCardProps = {
  onPress: () => void;
  now?: Date;
} & (
  | { care: Care; request?: never; role: MyCareRole }
  | { request: CareRequest; care?: never; role: MyCareRole }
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
 * One care, or one open request, in the Agenda: the kind and the dogs, when, with whom, and where it
 * stands (« À venir », « En cours », « Terminée », « Annulée »; « Demande en cours »…).
 */
export function CareCard({ care, request, role, onPress, now = new Date() }: CareCardProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(2);
  const item = care ?? request!;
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
    badge = requestBadge(request!, role);
  }
  const title = careTitle(item);
  const period = formatCarePeriod(item.startsAt, item.endsAt, now);

  return (
    <Card
      onPress={onPress}
      onPressIn={() => (care ? intent.care(care.id) : intent.careRequest(request!.id))}
      accessibilityLabel={[title, period, who, badge.label].filter(Boolean).join('. ')}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {firstDog ? <Avatar name={firstDog.name} photoUrl={firstDog.photoUrl} size={48} /> : null}
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="subheading" numberOfLines={titleLines}>
            {title}
          </Text>
          <Text color="textMuted">{period}</Text>
          {who ? (
            <Text variant="caption" color="textMuted">
              {who}
            </Text>
          ) : null}
        </View>
        <Icon name="chevron" size={16} color="textMuted" />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Badge label={badge.label} tone={badge.tone} />
        {request?.repeatWeekly ? (
          <Badge label={t.care.repeatsWeekly} tone="neutral" icon="repeat" />
        ) : null}
      </View>
    </Card>
  );
}

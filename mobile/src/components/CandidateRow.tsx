import { View } from 'react-native';

import { usePublicUser } from '@/api/profile';
import type { CareCandidate } from '@/api/types';
import { enumLabel, format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { ListRow } from './ListRow';
import { RatingSummary } from './RatingInput';
import { firstName } from './SocialProof';
import { TagList } from './TagList';
import { Text } from './Text';

export interface CandidateRowProps {
  candidate: CareCandidate;
  /** The request is still open: a pending application can be answered. */
  open: boolean;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onProposeWalk: () => void;
  onOpenProfile: () => void;
  /** « Discuter »: opens the care conversation with this candidate (set when it exists). */
  onOpenConversation?: () => void;
}

/**
 * One candidate of a request, for its creator (ranked by the API): the person, « {n} balades
 * ensemble », the average and count of their reviews when they have some, the highlights of their
 * carer profile (enclosed garden, housing, other animals), their message, « Discuter » (the care
 * conversation with them, for the creator), and the answer: « Confirmer avec {name} » (tonal)
 * and « Refuser » (plain) on one line, stacked with large text. Every button is at the card size
 * (36). Only an application (`Applied`) is answered by the creator: an invitation waits for its target. For a stranger (`suggestWalkFirst`), the quiet advice to meet on a walk first.
 */
export function CandidateRow({
  candidate,
  open,
  busy = false,
  onAccept,
  onDecline,
  onProposeWalk,
  onOpenProfile,
  onOpenConversation,
}: CandidateRowProps) {
  const { spacing } = useTheme();
  const stacked = useLargeText();
  const { application, carer, walksTogether, suggestWalkFirst, isFriend, reviews } = candidate;
  // The carer profile is not in the candidate: it comes from the public profile, read once.
  const profile = usePublicUser(carer.id).data?.carerProfile ?? null;
  const name = firstName(carer.displayName);
  const pending = application.status === 'Pending';

  const highlights: string[] = [];
  if (profile?.hasEnclosedGarden) highlights.push(t.care.garden);
  if (profile?.housing) highlights.push(enumLabel('Housing', profile.housing));
  if (profile?.otherAnimals) {
    highlights.push(format(t.care.otherAnimals, { animals: profile.otherAnimals }));
  }

  return (
    <Card variant="list" style={{ gap: 0 }}>
      <ListRow
        title={carer.displayName}
        subtitle={
          walksTogether > 0 ? plural(t.care.walksTogether, walksTogether) : t.care.walksTogetherNone
        }
        avatar={<Avatar name={carer.displayName} photo={carer} size="md" />}
        onPress={onOpenProfile}
      />
      <View style={{ gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {isFriend ? <Badge label={t.care.friend} tone="primary" /> : null}
          <Badge
            label={
              application.origin === 'Invited' && pending
                ? t.care.invitedWaiting
                : format(t.care.applicationStatus, {
                    origin: enumLabel('CareApplicationOrigin', application.origin),
                    status: enumLabel('CareApplicationStatus', application.status),
                  })
            }
            tone={application.status === 'Accepted' ? 'primary' : 'neutral'}
          />
        </View>
        {reviews ? <RatingSummary summary={reviews} /> : null}
        {highlights.length > 0 ? <TagList labels={highlights} kind="tag" /> : null}
        {application.message ? <Text>{application.message}</Text> : null}
        {onOpenConversation ? (
          <Button
            label={t.conversation.discuss}
            accessibilityLabel={format(t.conversation.discussA11y, { name: carer.displayName })}
            variant="tonal"
            size="sm"
            onPress={onOpenConversation}
          />
        ) : null}
        {suggestWalkFirst ? (
          <View style={{ gap: spacing.xs }}>
            <Text color="textMuted">{t.care.walkFirst}</Text>
            <Button label={t.care.proposeWalk} variant="tonal" size="sm" onPress={onProposeWalk} />
          </View>
        ) : null}
        {open && pending && application.origin === 'Applied' ? (
          <View
            testID="candidate-answer"
            style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.sm }}
          >
            {/* The longer label takes the room « Refuser » leaves. */}
            <View style={stacked ? undefined : { flex: 1 }}>
              <Button
                label={format(t.care.accept, { name })}
                variant="tonal"
                size="sm"
                loading={busy}
                disabled={busy}
                onPress={onAccept}
              />
            </View>
            <Button
              label={t.care.decline}
              accessibilityLabel={`${t.care.decline} ${carer.displayName}`}
              variant="plain"
              size="sm"
              disabled={busy}
              onPress={onDecline}
            />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

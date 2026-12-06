import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { RegistrationStatus } from '@/api/enums';
import type { Participant, UserSummary, WalkDetail } from '@/api/types';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { ListGroup } from './ListGroup';
import { Mascot } from './Mascot';
import { ParticipantRow, type ParticipantEntry } from './ParticipantRow';
import { SectionHeader } from './SectionHeader';
import { SlotsSummary } from './SlotsSummary';
import { Text } from './Text';

/**
 * One of my registrations on the walk, or one of my dogs' made by another of its owners (`mine` of
 * `useWalkRegistration`): what its row shows and whether I may cancel it.
 */
export interface OwnRegistration {
  id: string;
  status: RegistrationStatus;
  dog: ParticipantEntry['dog'];
  /** Who comes with the dog: me, or the other owner who registered it. */
  human: UserSummary;
  /** Open, `Pending` or `Accepted`, and mine or my dog's as an owner (spec §4.3, ADR 0050). */
  cancellable: boolean;
}

export interface ParticipantsCardProps {
  walk: Pick<WalkDetail, 'acceptedDogsCount' | 'maxDogs' | 'participants' | 'pendingRegistrations'>;
  /** The signed-in user: their rows say « Toi ». */
  currentUserId?: string;
  organizer: boolean;
  /** The walk takes changes (not cancelled, not started): the buttons are there only then. */
  open: boolean;
  onOpenDog: (dogId: string) => void;
  onOpenUser: (userId: string) => void;
  /** Asks to remove an accepted dog (the caller confirms). */
  onRemove: (participant: Participant) => void;
  onAccept: (registrationId: string) => void;
  onDecline: (registrationId: string) => void;
  /** Registration whose acceptance is on its way. */
  acceptingId?: string;
  /** Registration whose refusal or removal is on its way. */
  decliningId?: string;
  /**
   * My registrations (and my dogs'): an accepted one gets « Annuler l'inscription » in its row's
   * menu; one waiting or refused gets a row of its own, with its status.
   */
  mine?: readonly OwnRegistration[];
  /** Asks to cancel one of `mine` (the caller confirms). */
  onCancel?: (registrationId: string) => void;
  /** Registration whose cancellation is on its way. */
  cancellingId?: string;
  /** Drawn under the rows: the line of the happy mascot once I am in. */
  footer?: ReactNode;
}

/**
 * The participants of a walk (charter 6.2, mock-ups « Balade, inscrit »). The requests to validate
 * come first (organiser only). With a dog in, the sand block (radius 28, padding 16): « Participants »
 * and its figure « 3 / 8 », the slots of 34 spread over its width, then « 5 places restantes ». Under
 * it, 12 apart, one grouped card of member rows (the person first, `ParticipantRow`), then the
 * `footer`. Without a dog, the compact title and its figure, the dashed slots, and the curious mascot
 * (small, slanted by 12 degrees) beside one quiet sentence.
 */
export function ParticipantsCard({
  walk,
  currentUserId,
  organizer,
  open,
  onOpenDog,
  onOpenUser,
  onRemove,
  onAccept,
  onDecline,
  acceptingId,
  decliningId,
  mine = [],
  onCancel,
  cancellingId,
  footer,
}: ParticipantsCardProps) {
  const { colors, spacing, radii, detailMap } = useTheme();
  const requests = organizer ? walk.pendingRegistrations : [];
  const ownById = new Map(mine.map((registration) => [registration.id, registration]));
  const hasDogs = walk.participants.length > 0;
  const remaining = Math.max(0, walk.maxDogs - walk.acceptedDogsCount);

  const cancel = (registrationId: string) => {
    const own = ownById.get(registrationId);
    return own?.cancellable && onCancel ? () => onCancel(registrationId) : undefined;
  };
  const isMe = (userId: string) => userId === currentUserId;

  const acceptedRow = (participant: Participant) => {
    const me = isMe(participant.owner.id);
    return (
      <ParticipantRow
        key={participant.registrationId}
        participant={participant}
        isMine={me}
        onOpenDog={onOpenDog}
        onOpenOwner={onOpenUser}
        onRemove={organizer && open && !me ? () => onRemove(participant) : undefined}
        onCancel={cancel(participant.registrationId)}
        busy={
          decliningId === participant.registrationId || cancellingId === participant.registrationId
        }
      />
    );
  };
  // My registrations that are not in: waiting (unless they are already among the requests the
  // organiser sees) or refused. A cancelled one has no row: the dog is simply not there.
  const shownIds = new Set([
    ...walk.participants.map((participant) => participant.registrationId),
    ...requests.map((request) => request.registrationId),
  ]);
  const ownRows = mine
    .filter(
      (registration) =>
        (registration.status === 'Pending' || registration.status === 'Declined') &&
        !shownIds.has(registration.id),
    )
    .map((registration) => (
      <ParticipantRow
        key={registration.id}
        participant={{
          registrationId: registration.id,
          dog: registration.dog,
          owner: registration.human,
          status: registration.status,
        }}
        isMine={isMe(registration.human.id)}
        onOpenDog={onOpenDog}
        onOpenOwner={onOpenUser}
        onCancel={cancel(registration.id)}
        busy={cancellingId === registration.id}
      />
    ));
  // « Toi » first, as in the mock-ups (slots and rows), then the others.
  const mineFirst = [
    ...walk.participants.filter((p) => isMe(p.owner.id)),
    ...walk.participants.filter((p) => !isMe(p.owner.id)),
  ];
  const myCount = walk.participants.filter((p) => isMe(p.owner.id)).length;
  // My registrations that are not in go after my accepted rows.
  const rows = [
    ...mineFirst.slice(0, myCount).map(acceptedRow),
    ...ownRows,
    ...mineFirst.slice(myCount).map(acceptedRow),
  ];

  const slots = (
    <SlotsSummary
      testID="slots-summary"
      onSand={hasDogs}
      dogs={mineFirst.map((participant) => ({
        id: participant.registrationId,
        name: participant.dog.name,
        photo: participant.dog,
        mine: isMe(participant.owner.id),
      }))}
      capacity={walk.maxDogs}
    />
  );

  return (
    <View testID="participants">
      {requests.length > 0 ? (
        <View testID="pending-requests" style={{ marginBottom: spacing.xl }}>
          <SectionHeader title={plural(t.walk.pendingCount, requests.length)} compact first />
          <ListGroup onSheet>
            {requests.map((request) => (
              <ParticipantRow
                key={request.registrationId}
                participant={request}
                isMine={isMe(request.owner.id)}
                onOpenDog={onOpenDog}
                onOpenOwner={onOpenUser}
                onCancel={cancel(request.registrationId)}
                request={
                  open
                    ? {
                        onAccept: () => onAccept(request.registrationId),
                        onDecline: () => onDecline(request.registrationId),
                        accepting: acceptingId === request.registrationId,
                        declining: decliningId === request.registrationId,
                      }
                    : undefined
                }
              />
            ))}
          </ListGroup>
        </View>
      ) : null}

      <View style={{ gap: spacing.md }}>
        {hasDogs ? (
          // The sand block (mock-ups « Balade, inscrit »): title and figure, slots, places left.
          <View
            testID="participants-block"
            style={{
              borderRadius: radii.xl,
              padding: spacing.lg,
              backgroundColor: colors.participantsFill,
            }}
          >
            <SectionHeader
              title={t.walk.participants}
              figure={`${walk.acceptedDogsCount} / ${walk.maxDogs}`}
              figureColor="participantsCount"
              first
              compact
            />
            <View style={{ gap: spacing.sm }}>
              {slots}
              <Text variant="caption" color="participantsCaption" testID="participants-remaining">
                {remaining > 0 ? plural(t.walk.placesLeft, remaining) : t.walk.full}
              </Text>
            </View>
          </View>
        ) : (
          <View>
            <SectionHeader
              title={t.walk.participants}
              figure={`${walk.acceptedDogsCount} / ${walk.maxDogs}`}
              first
              compact
            />
            <View style={{ gap: spacing.md }}>
              {slots}
              {/* The small slanted mascot of the mock-ups (« Balade »), beside one quiet sentence. */}
              <View
                testID="participants-empty"
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
              >
                <View style={{ transform: [{ rotate: detailMap.mascotTilt }] }}>
                  <Mascot expression="curious" size="xs" />
                </View>
                <Text variant="detail" color="textMuted" style={{ flexShrink: 1 }}>
                  {t.walk.noParticipants}
                </Text>
              </View>
            </View>
          </View>
        )}
        {rows.length > 0 ? (
          <ListGroup testID="participant-rows" onSheet>
            {rows}
          </ListGroup>
        ) : null}
        {footer}
      </View>
    </View>
  );
}

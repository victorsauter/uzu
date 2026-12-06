import { View } from 'react-native';

import type { Participant, WalkDetail } from '@/api/types';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { ListGroup } from './ListGroup';
import { Mascot } from './Mascot';
import { ParticipantRow } from './ParticipantRow';
import { SectionHeader } from './SectionHeader';
import { SlotsSummary } from './SlotsSummary';
import { Text } from './Text';

export interface ParticipantsCardProps {
  walk: Pick<WalkDetail, 'acceptedDogsCount' | 'maxDogs' | 'participants' | 'pendingRegistrations'>;
  /** The signed-in user: their dog's row says « Toi ». */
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
}

/**
 * The participants of a walk (charter 6.2): the requests to validate (organiser only), then the
 * section « Participants » with its figure (« 3 / 8 », the compact titles of the walk page), the
 * slots summary and one `ListRow` per member in a `ListGroup`. Without a dog, the curious mascot
 * (small, slanted by 12 degrees) and one quiet sentence.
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
}: ParticipantsCardProps) {
  const { spacing, detailMap } = useTheme();
  const requests = organizer ? walk.pendingRegistrations : [];

  return (
    <View testID="participants">
      {requests.length > 0 ? (
        <View testID="pending-requests">
          <SectionHeader title={plural(t.walk.pendingCount, requests.length)} compact />
          <ListGroup>
            {requests.map((request) => (
              <ParticipantRow
                key={request.registrationId}
                participant={request}
                isMine={request.owner.id === currentUserId}
                onOpenDog={onOpenDog}
                onOpenOwner={onOpenUser}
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

      <SectionHeader
        title={t.walk.participants}
        figure={`${walk.acceptedDogsCount} / ${walk.maxDogs}`}
        first={requests.length === 0}
        compact
      />
      <View style={{ gap: spacing.md }}>
        <SlotsSummary
          testID="slots-summary"
          dogs={walk.participants.map((participant) => ({
            id: participant.registrationId,
            name: participant.dog.name,
            photo: participant.dog,
            mine: participant.owner.id === currentUserId,
          }))}
          capacity={walk.maxDogs}
        />
        {walk.participants.length === 0 ? (
          // The small slanted mascot of the mock-ups (« Balade »), beside one quiet sentence.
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
        ) : (
          <ListGroup>
            {walk.participants.map((participant) => {
              const mine = participant.owner.id === currentUserId;
              return (
                <ParticipantRow
                  key={participant.registrationId}
                  participant={participant}
                  isMine={mine}
                  onOpenDog={onOpenDog}
                  onOpenOwner={onOpenUser}
                  onRemove={organizer && open && !mine ? () => onRemove(participant) : undefined}
                  busy={decliningId === participant.registrationId}
                />
              );
            })}
          </ListGroup>
        )}
      </View>
    </View>
  );
}

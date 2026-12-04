import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { isCareOngoing, useCancelCare, useCare, useCareRequest } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import type { Care, UserSummary } from '@/api/types';
import { useSession } from '@/auth';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  CareJournal,
  ErrorState,
  Icon,
  LegalCategoryBadge,
  ListItem,
  SkeletonList,
  ReviewPrompt,
  Screen,
  Text,
  TextField,
  type BadgeTone,
} from '@/components';
import {
  careLimits,
  careStatusLabel,
  careTitle,
  formatCarePeriod,
  hasLegalCategoryDog,
  journalRights,
} from '@/lib/care';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

function statusTone(care: Care, now: Date): BadgeTone {
  if (care.status === 'Cancelled') return 'danger';
  if (care.status === 'Completed') return 'neutral';
  return isCareOngoing(care, now) ? 'primary' : 'info';
}

/**
 * A confirmed care: who looks after which dogs, when, where (never an address), and where it stands
 * (« À venir », « En cours », « Terminée », « Annulée »). Its carer, the request's creator and the
 * owners of its dogs may cancel it before its end, with an optional reason, after a confirmation
 * that says who is told.
 */
export default function CareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const care = useCare(id);
  const myDogs = useMyDogs();
  const cancel = useCancelCare(id);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (care.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="detail" count={1} testID="care-skeleton" />
      </Screen>
    );
  }
  if (care.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState error={care.error} onRetry={() => care.refetch()} />
      </Screen>
    );
  }

  const data = care.data;
  const now = new Date();
  const iAmCarer = data.carer !== null && data.carer.id === user?.id;
  const ownedIds = new Set(dogsICanRequestCareFor(myDogs.data ?? []).map((dog) => dog.id));
  const iAmOwner =
    (data.createdBy !== null && data.createdBy.id === user?.id) ||
    data.dogs.some((dog) => ownedIds.has(dog.id));
  const canCancel =
    (iAmCarer || iAmOwner) &&
    data.status === 'Scheduled' &&
    now.getTime() < new Date(data.endsAt).getTime();
  const journal = journalRights(data, user?.id, myDogs.data ?? []);
  // Who is told when I cancel: the carer when I own the dogs, the creator when I am the carer.
  const otherParty: UserSummary | null = iAmCarer ? data.createdBy : data.carer;

  function person(label: string, human: UserSummary) {
    return (
      <ListItem
        title={label}
        left={<Avatar name={human.displayName} photo={human} size="md" />}
        right={
          human.id === user?.id ? undefined : <Icon name="chevron" size="sm" color="textMuted" />
        }
        onPress={
          human.id === user?.id
            ? undefined
            : () => router.push({ pathname: '/users/[id]', params: { id: human.id } })
        }
      />
    );
  }

  function confirmCancel() {
    setActionError(null);
    Alert.alert(
      t.care.cancelCareTitle,
      otherParty
        ? format(t.care.cancelCareMessage, { name: otherParty.displayName })
        : t.care.cancelCareMessageOthers,
      [
        { text: t.care.keep, style: 'cancel' },
        {
          text: t.care.cancelCare,
          style: 'destructive',
          onPress: () =>
            cancel.mutate(reason, {
              onSuccess: () => setCancelling(false),
              onError: (error) => setActionError(errorMessage(error)),
            }),
        },
      ],
    );
  }

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: enumLabel('CareKind', data.kind) }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="title">{careTitle(data)}</Text>
        <Text>{formatCarePeriod(data.startsAt, data.endsAt, now)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Icon name="pin" size="sm" color="textMuted" />
          <Text color="textMuted">
            {data.kind === 'OneOffWalk' ? t.care.placeWalk : enumLabel('CarePlace', data.place)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          <Badge label={careStatusLabel(data, now)} tone={statusTone(data, now)} />
        </View>
      </Card>

      <CareReview care={data} otherParty={iAmCarer ? data.createdBy : data.carer} />

      {data.status === 'Cancelled' ? (
        <Banner
          tone="danger"
          message={[
            data.cancelledBy
              ? format(t.care.cancelledBy, { name: data.cancelledBy.displayName })
              : t.enums.CareStatus.Cancelled,
            data.cancelReason ? format(t.care.cancelReason, { reason: data.cancelReason }) : null,
          ]
            .filter(Boolean)
            .join('\n')}
        />
      ) : null}

      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        {iAmCarer ? (
          <ListItem title={t.care.carerMe} />
        ) : data.carer ? (
          person(format(t.care.carerLine, { name: data.carer.displayName }), data.carer)
        ) : (
          <ListItem title={format(t.care.carerLine, { name: t.care.deletedUser })} />
        )}
        {data.createdBy
          ? person(format(t.care.ownerLine, { name: data.createdBy.displayName }), data.createdBy)
          : null}
      </Card>

      <Text variant="heading">{t.care.dogsTitle}</Text>
      {hasLegalCategoryDog(data.dogs) ? (
        <Banner tone="warning" message={t.dog.legalReminder} />
      ) : null}
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        {data.dogs.map((dog) => (
          <ListItem
            key={dog.id}
            title={dog.name}
            subtitle={enumLabel('DogSize', dog.size)}
            left={<Avatar name={dog.name} photo={dog} size="md" kind="dog" />}
            below={
              dog.legalCategory !== 'None' ? (
                <LegalCategoryBadge category={dog.legalCategory} />
              ) : undefined
            }
            right={<Icon name="chevron" size="sm" color="textMuted" />}
            onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
          />
        ))}
      </Card>

      {data.place === 'OwnerHome' && data.status === 'Scheduled' ? (
        <Text variant="caption" color="textMuted">
          {t.care.addressLater}
        </Text>
      ) : null}

      <CareJournal care={data} canAdd={journal.canAdd} iAmCarer={journal.iAmCarer} preview />

      <Button
        label={t.care.seeRequest}
        variant="tonal"
        onPress={() =>
          router.push({ pathname: '/care-requests/[id]', params: { id: data.careRequestId } })
        }
      />

      {canCancel ? (
        cancelling ? (
          <View style={{ gap: spacing.md }}>
            <TextField
              label={t.care.cancelReasonLabel}
              optional
              value={reason}
              onChangeText={setReason}
              maxLength={careLimits.cancelReason}
              multiline
            />
            <Button
              label={t.care.cancelConfirm}
              variant="danger"
              loading={cancel.isPending}
              onPress={confirmCancel}
            />
            <Button label={t.care.keep} variant="tonal" onPress={() => setCancelling(false)} />
          </View>
        ) : (
          <Button
            label={t.care.cancelCare}
            variant="danger"
            onPress={() => {
              setActionError(null);
              setCancelling(true);
            }}
          />
        )
      ) : null}
      {actionError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {actionError}
        </Text>
      ) : null}
    </Screen>
  );
}

/**
 * The invitation to review the care, or my review (spec V2 §4.12), read from the care's request:
 * `reviewDeadline` and `myReview` live there. Nothing while the request is loading or cannot be read.
 */
function CareReview({ care, otherParty }: { care: Care; otherParty: UserSummary | null }) {
  const router = useGuardedRouter();
  const request = useCareRequest(care.careRequestId);
  if (!request.data) return null;
  return (
    <ReviewPrompt
      request={request.data}
      other={otherParty}
      onLeave={() =>
        router.push({ pathname: '/care-requests/[id]/review', params: { id: care.careRequestId } })
      }
    />
  );
}

import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, View } from 'react-native';

import {
  useAcceptCareApplication,
  useApplyToCareRequest,
  useCancelCareRequest,
  useCareCandidates,
  useCareRequest,
  useDeclineCareApplication,
  useStopCareSeries,
  useWithdrawCareApplication,
} from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { errorMessage } from '@/api/errors';
import { useReviewedPerson } from '@/api/reviews';
import type { CareApplication, CareCandidate, CareRequest } from '@/api/types';
import { useSession } from '@/auth';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  CandidateRow,
  Card,
  CareDisclaimer,
  ErrorState,
  Icon,
  LegalCategoryBadge,
  ListItem,
  SkeletonList,
  ReviewPrompt,
  Screen,
  Text,
  TextField,
  firstName,
} from '@/components';
import { careLimits, careTitle, dogNames, formatCarePeriod, hasLegalCategoryDog } from '@/lib/care';
import { useCareDisclaimer } from '@/lib/careDisclaimer';
import { useRefetchOnFocus } from '@/lib/hooks';
import { formatDate } from '@/lib/dates';
import { dogsICanRequestCareFor } from '@/lib/dogMembers';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { enumLabel, format, t } from '@/strings';
import { useTheme } from '@/theme';

/** Where the care happens, as the request says it: a walk starts from the owner's home. */
function placeText(request: Pick<CareRequest, 'kind' | 'place'>): string {
  if (request.kind === 'OneOffWalk') return t.care.placeWalk;
  return enumLabel('CarePlace', request.place);
}

function repeatText(request: CareRequest): string | null {
  if (!request.repeatWeekly) return null;
  if (request.seriesStopped) return t.care.seriesStopped;
  return request.repeatUntil
    ? format(t.care.repeatsWeeklyUntil, { date: formatDate(request.repeatUntil) })
    : t.care.repeatsWeekly;
}

/**
 * A care request. Its creator (and the other owners of its dogs) see the ranked candidates, accept
 * or decline an application, offer a walk first to a stranger, cancel the request or stop its
 * repetition. Anyone else sees the request (the commune only, never an address), proposes their
 * help with an optional message, withdraws their application, or answers the invitation they
 * received. The disclaimer comes before the first application, once per device.
 */
export default function CareRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const request = useCareRequest(id);
  const myDogs = useMyDogs();
  useRefetchOnFocus(request.refetch);

  if (request.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="detail" count={1} testID="care-request-skeleton" />
      </Screen>
    );
  }
  if (request.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState error={request.error} onRetry={() => request.refetch()} />
      </Screen>
    );
  }
  const data = request.data;
  const isCreator = data.createdBy !== null && data.createdBy.id === user?.id;
  const ownedIds = new Set(dogsICanRequestCareFor(myDogs.data ?? []).map((dog) => dog.id));
  const ownerSide = isCreator || data.dogs.some((dog) => ownedIds.has(dog.id));
  return (
    <CareRequestView
      request={data}
      ownerSide={ownerSide}
      isCreator={isCreator}
      refetchRequest={request.refetch}
    />
  );
}

function CareRequestView({
  request,
  ownerSide,
  isCreator,
  refetchRequest,
}: {
  request: CareRequest;
  ownerSide: boolean;
  isCreator: boolean;
  refetchRequest: () => Promise<unknown>;
}) {
  const { colors, spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const reviewedPerson = useReviewedPerson(request, user?.id);
  const [actionError, setActionError] = useState<string | null>(null);
  // Pulled by the person only: background refetches do not show the spinner.
  const [refreshing, setRefreshing] = useState(false);
  // Applications arrive while the creator stays here: read them again with the request.
  const candidates = useCareCandidates(request.id, ownerSide);
  const refetchCandidates = candidates.refetch;
  useRefetchOnFocus(
    useCallback(
      () => (ownerSide ? refetchCandidates() : undefined),
      [ownerSide, refetchCandidates],
    ),
  );
  const cancel = useCancelCareRequest(request.id);
  const stopSeries = useStopCareSeries(request.id);
  const onError = (error: unknown) => setActionError(errorMessage(error));
  const active = request.status === 'Open' || request.status === 'Confirmed';
  const repeat = repeatText(request);
  const canStopSeries =
    active &&
    request.repeatWeekly &&
    !request.seriesStopped &&
    (ownerSide || request.myApplication?.status === 'Accepted');

  function confirmCancel() {
    setActionError(null);
    Alert.alert(
      t.care.cancelRequestTitle,
      format(t.care.cancelRequestMessage, { names: dogNames(request.dogs) }),
      [
        { text: t.care.keep, style: 'cancel' },
        {
          text: t.care.cancelRequest,
          style: 'destructive',
          onPress: () => cancel.mutate(undefined, { onError }),
        },
      ],
    );
  }

  function confirmStopSeries() {
    setActionError(null);
    Alert.alert(t.care.stopSeriesTitle, t.care.stopSeriesMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.care.stopSeriesConfirm,
        style: 'destructive',
        onPress: () => stopSeries.mutate(undefined, { onError }),
      },
    ]);
  }

  return (
    <Screen
      testID="care-request"
      edges={['left', 'right', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            try {
              await Promise.all([refetchRequest(), ownerSide ? refetchCandidates() : null]);
            } finally {
              setRefreshing(false);
            }
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <Stack.Screen options={{ title: t.care.newTitle }} />
      <Card style={{ gap: spacing.sm }}>
        <Text variant="title">{careTitle(request)}</Text>
        <Text>{formatCarePeriod(request.startsAt, request.endsAt)}</Text>
        {repeat ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Icon name="repeat" size={16} color="textMuted" />
            <Text color="textMuted">{repeat}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Icon name="pin" size={16} color="textMuted" />
          <Text color="textMuted">
            {request.areaLabel
              ? `${placeText(request)} · ${format(t.care.areaLabel, { area: request.areaLabel })}`
              : placeText(request)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          <Badge
            label={enumLabel('CareRequestStatus', request.status)}
            tone={request.status === 'Open' ? 'warning' : 'neutral'}
          />
          {ownerSide && request.isPublished ? <Badge label={t.care.published} tone="info" /> : null}
        </View>
      </Card>

      <ReviewPrompt
        request={request}
        other={reviewedPerson}
        onLeave={() =>
          router.push({ pathname: '/care-requests/[id]/review', params: { id: request.id } })
        }
      />

      {isCreator ? (
        <Text color="textMuted">{t.care.byMe}</Text>
      ) : request.createdBy ? (
        <ListItem
          title={format(t.care.by, { name: request.createdBy.displayName })}
          left={
            <Avatar
              name={request.createdBy.displayName}
              photoUrl={request.createdBy.photoUrl}
              size={40}
            />
          }
          right={<Icon name="chevron" size={16} color="textMuted" />}
          onPress={() =>
            router.push({ pathname: '/users/[id]', params: { id: request.createdBy!.id } })
          }
        />
      ) : (
        <Text color="textMuted">{format(t.care.by, { name: t.care.deletedUser })}</Text>
      )}
      {ownerSide && request.target ? (
        <Text color="textMuted">
          {format(t.care.targetLine, { name: request.target.displayName })}
        </Text>
      ) : null}

      <Text variant="heading">{t.care.dogsTitle}</Text>
      {hasLegalCategoryDog(request.dogs) ? (
        <Banner tone="warning" message={t.dog.legalReminder} />
      ) : null}
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        {request.dogs.map((dog) => (
          <ListItem
            key={dog.id}
            title={dog.name}
            subtitle={enumLabel('DogSize', dog.size)}
            left={<Avatar name={dog.name} photoUrl={dog.photoUrl} size={40} />}
            below={
              dog.legalCategory !== 'None' ? (
                <LegalCategoryBadge category={dog.legalCategory} />
              ) : undefined
            }
            right={<Icon name="chevron" size={16} color="textMuted" />}
            onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
          />
        ))}
      </Card>

      {request.note ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">{t.care.noteTitle}</Text>
          <Card>
            <Text>{request.note}</Text>
          </Card>
        </View>
      ) : null}

      {request.currentCareId ? (
        <Button
          label={t.care.seeCare}
          onPress={() =>
            router.push({ pathname: '/cares/[id]', params: { id: request.currentCareId! } })
          }
        />
      ) : null}

      {ownerSide ? (
        <Candidates request={request} candidates={candidates} onError={onError} />
      ) : (
        <CarerActions request={request} onError={onError} clearError={() => setActionError(null)} />
      )}

      {canStopSeries || (ownerSide && active) ? (
        <View style={{ gap: spacing.md }}>
          {canStopSeries ? (
            <Button
              label={t.care.stopSeries}
              variant="secondary"
              loading={stopSeries.isPending}
              onPress={confirmStopSeries}
            />
          ) : null}
          {ownerSide && active ? (
            <Button
              label={t.care.cancelRequest}
              variant="danger"
              loading={cancel.isPending}
              onPress={confirmCancel}
            />
          ) : null}
        </View>
      ) : null}
      {!isCreator ? (
        <Button
          label={t.report.action}
          variant="secondary"
          onPress={() =>
            router.push(
              reportHref(
                'careRequest',
                request.id,
                request.createdBy?.displayName ?? t.care.deletedUser,
              ),
            )
          }
        />
      ) : null}
      {actionError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {actionError}
        </Text>
      ) : null}
    </Screen>
  );
}

/** Creator's view: the candidates, ranked by the API, and the answer to each application. */
function Candidates({
  request,
  candidates,
  onError,
}: {
  request: CareRequest;
  candidates: ReturnType<typeof useCareCandidates>;
  onError: (error: unknown) => void;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const accept = useAcceptCareApplication(request.id);
  const decline = useDeclineCareApplication(request.id);
  const busy = accept.isPending || decline.isPending;
  const open = request.status === 'Open';

  function confirmAccept(candidate: CareCandidate) {
    const name = firstName(candidate.carer.displayName);
    Alert.alert(format(t.care.acceptTitle, { name }), format(t.care.acceptMessage, { name }), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: format(t.care.accept, { name }),
        onPress: () => accept.mutate(candidate.application.id, { onError }),
      },
    ]);
  }

  function confirmDecline(candidate: CareCandidate) {
    const name = firstName(candidate.carer.displayName);
    Alert.alert(format(t.care.declineTitle, { name }), format(t.care.declineMessage, { name }), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.care.decline,
        style: 'destructive',
        onPress: () => decline.mutate(candidate.application.id, { onError }),
      },
    ]);
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.care.candidatesTitle}</Text>
      {candidates.isPending ? (
        <SkeletonList shape="listItem" count={2} testID="candidates-skeleton" />
      ) : candidates.isError ? (
        <ErrorState error={candidates.error} onRetry={() => candidates.refetch()} />
      ) : candidates.data.length === 0 ? (
        <Text color="textMuted">{t.care.candidatesEmpty}</Text>
      ) : (
        candidates.data.map((candidate) => (
          <CandidateRow
            key={candidate.application.id}
            candidate={candidate}
            open={open}
            busy={busy}
            onAccept={() => confirmAccept(candidate)}
            onDecline={() => confirmDecline(candidate)}
            onProposeWalk={() => router.push('/walks/new')}
            onOpenProfile={() =>
              router.push({ pathname: '/users/[id]', params: { id: candidate.carer.id } })
            }
            onOpenConversation={
              candidate.application.conversationId
                ? () =>
                    router.push({
                      pathname: '/conversations/[id]',
                      params: { id: candidate.application.conversationId! },
                    })
                : undefined
            }
          />
        ))
      )}
    </View>
  );
}

/**
 * Someone else's view: answer the invitation I received, propose my help, or withdraw my
 * application. The disclaimer comes first, once per device.
 */
function CarerActions({
  request,
  onError,
  clearError,
}: {
  request: CareRequest;
  onError: (error: unknown) => void;
  clearError: () => void;
}) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const disclaimer = useCareDisclaimer();
  const [message, setMessage] = useState('');
  const apply = useApplyToCareRequest(request.id);
  const accept = useAcceptCareApplication(request.id);
  const decline = useDeclineCareApplication(request.id);
  const withdraw = useWithdrawCareApplication(request.id);
  const mine: CareApplication | null = request.myApplication;
  const open = request.status === 'Open';
  const creatorName = request.createdBy ? firstName(request.createdBy.displayName) : '';
  const busy = apply.isPending || accept.isPending || decline.isPending || withdraw.isPending;

  const addressLater =
    request.place === 'OwnerHome' ? (
      <Text variant="caption" color="textMuted">
        {t.care.addressLater}
      </Text>
    ) : null;

  // The disclaimer stands before any answer that commits me: applying or accepting an invitation.
  const needsDisclaimer =
    open &&
    (mine === null ? request.isPublished : mine.status === 'Pending' && mine.origin === 'Invited');
  if (needsDisclaimer && disclaimer.accepted === false) {
    return <CareDisclaimer onAccept={disclaimer.accept} />;
  }

  // The care conversation with the creator, opened with my application or invitation.
  const conversationId = mine?.conversationId ?? null;
  const discuss = conversationId ? (
    <Button
      label={t.conversation.discuss}
      accessibilityLabel={format(t.conversation.discussA11y, {
        name: request.createdBy?.displayName ?? t.care.deletedUser,
      })}
      variant="secondary"
      onPress={() =>
        router.push({ pathname: '/conversations/[id]', params: { id: conversationId } })
      }
    />
  ) : null;

  if (mine) {
    const status = enumLabel('CareApplicationStatus', mine.status);
    if (open && mine.status === 'Pending' && mine.origin === 'Invited') {
      return (
        <View style={{ gap: spacing.md }}>
          <Text variant="subheading">{format(t.care.myInvitation, { name: creatorName })}</Text>
          {addressLater}
          {discuss}
          <Button
            label={t.care.acceptInvitation}
            loading={accept.isPending}
            disabled={busy}
            onPress={() => {
              clearError();
              Alert.alert(
                t.care.acceptInvitationTitle,
                format(t.care.acceptInvitationMessage, { name: creatorName }),
                [
                  { text: t.common.cancel, style: 'cancel' },
                  {
                    text: t.care.acceptInvitation,
                    onPress: () => accept.mutate(mine.id, { onError }),
                  },
                ],
              );
            }}
          />
          <Button
            label={t.care.declineInvitation}
            variant="secondary"
            loading={decline.isPending}
            disabled={busy}
            onPress={() => {
              clearError();
              Alert.alert(
                t.care.declineInvitationTitle,
                format(t.care.declineMessage, { name: creatorName }),
                [
                  { text: t.common.cancel, style: 'cancel' },
                  {
                    text: t.care.declineInvitation,
                    style: 'destructive',
                    onPress: () => decline.mutate(mine.id, { onError }),
                  },
                ],
              );
            }}
          />
        </View>
      );
    }
    return (
      <View style={{ gap: spacing.md }}>
        <Text variant="subheading">{format(t.care.myApplication, { status })}</Text>
        {mine.message ? <Text color="textMuted">{mine.message}</Text> : null}
        {discuss}
        {mine.status === 'Pending' && mine.origin === 'Applied' ? (
          <Button
            label={t.care.withdraw}
            variant="secondary"
            loading={withdraw.isPending}
            disabled={busy}
            onPress={() => {
              clearError();
              Alert.alert(t.care.withdrawTitle, t.care.withdrawMessage, [
                { text: t.common.cancel, style: 'cancel' },
                {
                  text: t.care.withdrawConfirm,
                  style: 'destructive',
                  onPress: () => withdraw.mutate(mine.id, { onError }),
                },
              ]);
            }}
          />
        ) : null}
      </View>
    );
  }

  if (!open || !request.isPublished) {
    return <Text color="textMuted">{t.care.notOpen}</Text>;
  }
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.care.help}</Text>
      {addressLater}
      <TextField
        label={t.care.helpMessage}
        hint={t.care.helpMessageHint}
        value={message}
        onChangeText={setMessage}
        maxLength={careLimits.applicationMessage}
        multiline
      />
      <Button
        label={t.care.help}
        loading={apply.isPending}
        disabled={busy || disclaimer.accepted === null}
        onPress={() => {
          clearError();
          apply.mutate(message, { onError });
        }}
      />
    </View>
  );
}
